import { prepareStaffAlertStorage } from './modules/notifications/center.js';
import { staffAlertWorker } from './modules/notifications/alert-worker.js';
import { createOutboxWake } from './modules/notifications/wake.js';
import { merchantSyncWorker } from './modules/catalog/merchant.js';
import {stripeReconciler,prepareStripeStorage} from './modules/payments/stripe.js';
import { searchEmbeddingWorker } from './modules/search/embedding-worker.js';
import {readSearchEnvironment} from './modules/search/config.js';
import {marketingWorker} from './modules/marketing/worker.js';
import { marketingAutomationWorker } from './modules/marketing/automations.js';
import { prepareEmailStorage } from './modules/notifications/storage.js';
import { orderOutbox } from './modules/notifications/outbox.js';
import { sendOrderEmail } from './modules/notifications/email.js';
import { createServer } from 'node:http';
import { readApiEnvironment } from '@almina/config/env';
import { createLogger } from '@almina/config/logger';
import { createErrorReporter } from '@almina/config/error-report';
import { createApp } from './app.js';
import { createDatabase } from './database.js';
import { HttpError } from './errors.js';
import { retentionWorker } from './modules/growth/retention.js';
import { reviewRequestWorker } from './modules/growth/review-requests.js';

async function main() {
  const env = readApiEnvironment(process.env);
  readSearchEnvironment(process.env);
  const logger = createLogger({ service: 'api', environment: env.APP_ENV, level: env.LOG_LEVEL });
  // Off until the public PostHog project key is set on this service too.
  const errorReports = createErrorReporter({ key: process.env.POSTHOG_PROJECT_KEY, host: process.env.POSTHOG_HOST, service: 'api', environment: env.APP_ENV });
  // Only observes: the process still stops exactly as it did before.
  process.on('uncaughtExceptionMonitor', error => { void errorReports.error(error, { code: 'UNCAUGHT' }); });
  const database = createDatabase(env.database);
  if (process.env.EMAIL_PROVIDER === 'resend') await prepareEmailStorage(await database.getDb());
  const wake = createOutboxWake(() => database.getDb(), { log: () => logger.log('warn', 'request_failed') });
  const orderEmails = process.env.EMAIL_PROVIDER === 'resend' ? orderOutbox(() => database.getDb(), {
    wake,
    send: async (order, signal, job) => sendOrderEmail(await database.getDb(), order, signal, job),
    onFailure: () => logger.log('error', 'request_failed'),
  }) : undefined;
  const campaigns=process.env.MARKETING_EMAIL_ENABLED==='true'?marketingWorker(()=>database.getDb()):undefined;
  const automations=process.env.MARKETING_EMAIL_ENABLED==='true'?marketingAutomationWorker(()=>database.getDb()):undefined;
  const searchWorker = searchEmbeddingWorker(() => database.getDb());
  // DATABASE_MODE=disabled runs the API without storage (foundation smoke, isolated previews); there is nothing to prepare.
  if (database.mode === 'enabled') await prepareStaffAlertStorage(await database.getDb());
  const alerts=staffAlertWorker(()=>database.getDb(),()=>logger.log('warn','request_failed'),{ wake });
  const merchantWorker = merchantSyncWorker(() => database.getDb());
  let stopping = false;
  const allowedOrigins = typeof env.WEB_ORIGIN === 'string' ? [env.WEB_ORIGIN] : env.WEB_ORIGIN;
  const reminderOrigin = process.env.GROWTH_WEB_ORIGIN || allowedOrigins[0];
  const reminders = process.env.GROWTH_EMAIL_ENABLED === 'true' && reminderOrigin && allowedOrigins.includes(reminderOrigin)
    ? retentionWorker(async () => database.getDb(), { origin: reminderOrigin, onFailure: () => logger.log('error', 'reminder_failed') }) : undefined;
  const reviewRequests = process.env.GROWTH_EMAIL_ENABLED === 'true' && process.env.EMAIL_PROVIDER === 'resend' && reminderOrigin && allowedOrigins.includes(reminderOrigin)
    ? reviewRequestWorker(async () => database.getDb(), { origin: reminderOrigin, onFailure: () => logger.log('error', 'reminder_failed') }) : undefined;
  const app = createApp({ errorReports, database, logger, webApiSecret: process.env.WEB_API_SHARED_SECRET, webOrigin: env.WEB_ORIGIN, development: env.APP_ENV === 'development',
    trustProxy: env.API_TRUST_PROXY, draining: () => stopping, commerceTelemetryEnabled: env.COMMERCE_TELEMETRY_ENABLED,
    getDb: async () => {
      try { return await database.getDb(); }
      catch { throw new HttpError(503, 'SERVICE_UNAVAILABLE'); }
    },
  });
  const server = createServer(app);
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 50;
  server.setTimeout(15000, socket => socket.destroy());
  server.on('error', () => {
    logger.log('error', 'request_failed');
    void database.close().catch(() => logger.log('error', 'shutdown_failed')).finally(() => { process.exitCode = 1; });
  });
  if(app.locals.stripePayments.enabled) await prepareStripeStorage(await database.getDb(), true);
  const stripeWorker=stripeReconciler(app.locals.stripePayments,()=>logger.log('warn','request_failed'));
  server.listen(env.PORT, env.API_HOST, () => logger.log('info', 'api_started'));

  const stop = () => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => { server.closeAllConnections(); process.exit(1); }, 10000);
    deadline.unref();
    server.close(() => {
      void (async () => { await alerts.stop(); await wake.shutdown(); await merchantWorker?.stop(); await stripeWorker?.stop(); await searchWorker?.stop(); await campaigns?.stop(); await automations?.stop(); await reminders?.stop(); await reviewRequests?.stop(); await orderEmails?.stop(); await database.close(); })().then(() => logger.log('info', 'api_stopped'))
        .catch(() => { logger.log('error', 'shutdown_failed'); process.exitCode = 1; })
        .finally(() => clearTimeout(deadline));
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

void main().catch(() => {
  // Never print config errors, URI, native driver errors or credential-bearing stacks.
  process.stderr.write('{"level":"error","service":"api","event":"configuration_invalid"}\n');
  process.exitCode = 1;
});
