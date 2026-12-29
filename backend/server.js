const path = require('path');
const { loadRetainedEnvironment, retainedRuntimeConfiguration } = require('./commerce/dist/service.cjs');
let runtime;
try {
  loadRetainedEnvironment(process.env.ALMINA_RUNTIME_ENV_FILE || path.join(__dirname, '.env.local'));
  runtime = retainedRuntimeConfiguration(process.env);
} catch { console.error('Retained runtime configuration invalid'); process.exit(1); }
const domain = require('./commerce/dist/service.cjs');
// Logs one `net_usage` line per busy window naming the peers that received the most bytes and the busiest database commands,
// so a Render bandwidth spike can be attributed.
const commandMeter = process.env.NET_USAGE_LOG !== 'false' ? domain.createCommandMeter() : undefined;
if (commandMeter) require('./diagnostics/network-usage.cjs').createNetworkMeter({ database: () => commandMeter.drain() });
// The API process makes every order and notification write, so the driver's own command events wake the workers instantly.
const localWrites = domain.createLocalWriteSignal();
const database = domain.createPersistentDatabase(runtime, undefined, { localWrites, commandMeter });
const { createLegacyApp } = require('./app');
const { secureRealtime } = require('./security/realtime.cjs');
const { development, origins, trustProxy } = runtime;
// Tells PostHog what failed and where in our code, never who was affected. Off without the public project key.
const errorReports = domain.createErrorReporter({ key: process.env.POSTHOG_PROJECT_KEY, host: process.env.POSTHOG_HOST, service: 'api', environment: process.env.APP_ENV || 'unknown' });
// Only observes: the process still stops exactly as it did before.
process.on('uncaughtExceptionMonitor', error => { void errorReports.error(error, { code: 'UNCAUGHT' }); });
const app = createLegacyApp({ errorReports, getCommerceDb: () => database.getDb(), origins, development, trustProxy: trustProxy.length ? trustProxy : false, webhookSecret: process.env.WHATSAPP_APP_SECRET, webApiSecret: process.env.WEB_API_SHARED_SECRET, commerceTelemetryEnabled: runtime.commerceTelemetryEnabled });
const server = require('http').createServer(app);
const io = require('socket.io')(server, { cors: { origin: origins, credentials: true, methods: ['GET', 'POST'] },
  allowRequest: (req, callback) => callback(null, origins.includes(req.headers.origin)) });
app.locals.localWrites = localWrites;
app.locals.io = secureRealtime(io, app.locals.auth, origins, development);
let stripeWorker, worker, staffEmailWorker, pushWorker, fcmWorker, metaWorker, reminderWorker, reviewWorker, campaignWorker, automationWorker, searchWorker, merchantWorker, alertWorker, wake;
let shutdown;
database.connect().then(async () => {
  if (app.locals.draining) return database.close();
  if (!await domain.retainedReadiness(() => database.getDb(), false)) throw new Error('Database unavailable');
  // Says whether the database agreed to compress traffic; never blocks or fails startup.
  domain.databaseCompression(database.getDb(), database.requestedCompression())
    .then(report => console.info(JSON.stringify({ time: new Date().toISOString(), level: 'info', service: 'api', event: 'database_compression', ...report })))
    .catch(() => undefined);
  if (app.locals.draining) return database.close();
  await domain.prepareStaffAlertStorage(database.getDb());
  // One change stream wakes the order workers, so they do not poll an idle database every second or five seconds.
  wake = domain.createOutboxWake(() => database.getDb(), { log: message => console.warn(message), local: localWrites });
  alertWorker=domain.staffAlertWorker(()=>database.getDb(),()=>console.error(JSON.stringify({level:'error',service:'api',event:'staff_alert_failed'})),{ wake, local: localWrites });
  pushWorker = await require('./integrations/push.cjs').startStaffPush(async () => database.getDb(), process.env, { wake });
  fcmWorker = await require('./integrations/fcm.cjs').startFcmPush(async () => database.getDb(), process.env, { wake }); // Android app alerts; never throws, off by default
  metaWorker = await require('./integrations/meta-capi.cjs').startMetaCapi(async () => database.getDb(), process.env, { wake }); // server-side Meta purchases; never throws, off by default
  if (app.locals.draining) { await alertWorker?.stop(); await pushWorker?.stop(); await fcmWorker?.stop(); await metaWorker?.stop(); await wake?.shutdown(); return database.close(); }
  if (process.env.EMAIL_PROVIDER === 'resend') await domain.prepareEmailStorage(database.getDb());
  worker = require('./commerce/outbox.cjs').startOrderOutbox(async () => database.getDb(), { wake });
  // Safety net: the shop inbox hears about every new order even if push, WhatsApp or the console are down.
  if (domain.staffEmailConfigured()) staffEmailWorker = await domain.staffOrderEmailOutbox(async () => database.getDb(), { wake, adminOrigin: process.env.ADMIN_ORIGIN || process.env.GROWTH_WEB_ORIGIN, storefrontOrigin: process.env.GROWTH_WEB_ORIGIN,
    smtpFactory: options => require('./integrations/smtp.cjs').createSmtpTransport(options), onFailure: () => console.error(JSON.stringify({ level: 'error', service: 'api', event: 'staff_order_email_failed' })) });
  else console.warn(JSON.stringify({ level: 'warn', service: 'api', event: 'staff_order_email_disabled' }));
  const reminderOrigin = process.env.GROWTH_WEB_ORIGIN || origins[0];
  if (process.env.GROWTH_EMAIL_ENABLED === 'true' && origins.includes(reminderOrigin)) reminderWorker = domain.retentionWorker(async () => database.getDb(), {local: localWrites, origin: reminderOrigin, onFailure: () => console.error('Requested reminder processing failed')});
  // The day after dispatch, one Google review request per retail order. Off until an administrator turns it on in Admin → Branches.
  if (process.env.GROWTH_EMAIL_ENABLED === 'true' && process.env.EMAIL_PROVIDER === 'resend' && origins.includes(reminderOrigin)) reviewWorker = domain.reviewRequestWorker(async () => database.getDb(), { local: localWrites, origin: reminderOrigin, onFailure: () => console.error(JSON.stringify({ level: 'error', service: 'api', event: 'review_request_failed' })) });
  if (process.env.MARKETING_EMAIL_ENABLED === 'true') campaignWorker = domain.marketingWorker(async () => database.getDb(), { local: localWrites });
  if (process.env.MARKETING_EMAIL_ENABLED === 'true') automationWorker = domain.marketingAutomationWorker(async () => database.getDb(), { onFailure: () => console.error(JSON.stringify({ level: 'error', service: 'api', event: 'marketing_automation_failed' })) });
  await domain.prepareStripeStorage(database.getDb(), app.locals.stripePayments.enabled);
  stripeWorker = domain.stripeReconciler(app.locals.stripePayments, () => console.error('Stripe test reconciliation failed'), { local: localWrites });
  searchWorker = domain.searchEmbeddingWorker(() => database.getDb(), process.env, { local: localWrites });
  merchantWorker = domain.merchantSyncWorker(() => database.getDb(), process.env, { local: localWrites });
  // The first shoppers after a release used to wait for connections to open, and some got an error or an empty search.
  await domain.warmStorefront(database.getDb())
    .then(report => console.info(JSON.stringify({ time: new Date().toISOString(), level: 'info', service: 'api', event: 'storefront_warmed', ...report })))
    .catch(() => undefined);
  if (app.locals.draining) return;
  server.listen(runtime.port, development ? '127.0.0.1' : undefined, () => console.log('Express API listening'));
}).catch(async () => {
  if (!app.locals.draining) { console.error('API initialization failed'); process.exitCode = 1; }
  await alertWorker?.stop(); await reviewWorker?.stop(); await merchantWorker?.stop(); await stripeWorker?.stop(); await searchWorker?.stop(); await pushWorker?.stop(); await fcmWorker?.stop(); await metaWorker?.stop(); await wake?.shutdown(); await database.close();
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 5000;
server.maxHeadersCount = 50;
server.setTimeout(domain.SERVER_SOCKET_TIMEOUT_MS, socket => socket.destroy());

function stop() {
  if (shutdown) return shutdown;
  shutdown = require('./commerce/dist/service.cjs').drainRetainedService({
    markDraining: () => { app.locals.draining = true; },
    closeHttp: () => new Promise(resolve => {
      io.disconnectSockets(true);
      io.close(() => resolve());
      server.closeIdleConnections();
    }),
    stopWorkers: async () => { await Promise.all([staffEmailWorker?.stop(), alertWorker?.stop(),merchantWorker?.stop(), stripeWorker?.stop(), worker?.stop(), pushWorker?.stop(), fcmWorker?.stop(), metaWorker?.stop(), wake?.shutdown(), reminderWorker?.stop(), reviewWorker?.stop(), campaignWorker?.stop(), automationWorker?.stop(), searchWorker?.stop()]); },
    closeDatabase: async () => { await database.close(); },
    forceConnections: () => { io.disconnectSockets(true); server.closeAllConnections(); },
  }).catch(() => { console.error('Retained shutdown deadline failed'); process.exit(1); });
  return shutdown;
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
