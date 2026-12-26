import {createStripePayments,stripeOptions,type StripePayments} from './modules/payments/stripe.js';
import { recordGrowthActivity } from './modules/growth/activity.js';
import { installEmailRoutes } from './modules/notifications/email-routes.js';
import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { commerceEventSchema, emptyQuerySchema, statusSchema, successSchema } from '@almina/contracts';
import type { Logger } from '@almina/config/logger';
import type { DatabaseProbe, GetDb } from './database.js';
import { HttpError } from './errors.js';
import { verifyBrowserMutation } from './modules/auth/cookies.js';
import { errorHandler } from './http/errors.js';
import type { ErrorReporter } from '@almina/config/error-report';
import { createCallerQuota } from './http/caller-quota.js';
import { apiRoutes } from './http/routes.js';
import { validate, noBody } from './http/validation.js';
import type { LocationOptions } from './modules/location/reverse.js';
import { createOperationalMetrics, installOperationalMetrics, type OperationalMetrics } from './modules/operations/metrics.js';

export function createApp(options: {
  database: DatabaseProbe; logger: Logger; getDb?: GetDb; webOrigin?: string;
  development?: boolean; trustProxy?: string[]; rateLimit?: number; webApiSecret?: string | undefined; webServerRateLimit?: number; draining?: () => boolean; requestDeadlineMs?: number;
  webOrigins?: readonly string[]; metrics?: OperationalMetrics; observeRequests?: boolean;
  commerceTelemetryEnabled?: boolean;
  stripePayments?: StripePayments;
  location?: LocationOptions;
  onOrderCreated?: (order: { id: string; orderId: string }) => void;
  errorReports?: ErrorReporter;
}) {
  const app = express();
  const metrics = options.metrics ?? createOperationalMetrics('api', Date.now, options.commerceTelemetryEnabled === true);
  if (options.observeRequests !== false) installOperationalMetrics(app, metrics);
  const origins = options.webOrigins ?? (options.webOrigin ? [options.webOrigin] : []);
  const paymentDb=options.getDb??(()=>Promise.reject(new HttpError(503,'SERVICE_UNAVAILABLE')));
  const payments=options.stripePayments??(()=>{
    try{return createStripePayments(paymentDb,stripeOptions(process.env),options.onOrderCreated);}
    catch{options.logger.log('error','configuration_invalid');return createStripePayments(paymentDb);}
  })();
  app.locals.stripePayments=payments;
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.set('trust proxy', options.trustProxy?.length ? options.trustProxy : false);
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.set({ 'X-Request-ID': requestId, 'Cache-Control': 'no-store' });
    const start = performance.now();
    const deadline = setTimeout(() => {
      if (!res.headersSent) errorHandler(options.logger, metrics, options.errorReports)(new HttpError(504, 'REQUEST_TIMEOUT'), req, res, next);
      else if (!res.writableEnded) res.destroy();
    }, options.requestDeadlineMs ?? 10000);
    deadline.unref();
    res.on('close', () => clearTimeout(deadline));
    res.on('finish', () => {
      clearTimeout(deadline);
      options.logger.log('info', 'http_request', {
        requestId, method: req.method,
        route: typeof req.route?.path === 'string' ? req.route.path : '/unmatched',
        status: res.statusCode, durationMs: Math.round((performance.now() - start) * 100) / 100,
      });
    });
    next();
  });
  app.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: {
    defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"],
  } }, strictTransportSecurity: options.development ? false : { maxAge: 31536000, includeSubDomains: false },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' } }));
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()'); next();
  });
  // External uptime ping: no authentication, database or provider work.
  app.get('/api/ping', (_req, res) => res.set('Cache-Control', 'no-store').type('text/plain').send('pong'));
  // Health routes do not depend on browser CORS or public-API quota.
  const routes = ['/health/live', '/health/ready', '/api/v1/status'];
  for (const route of routes) app.get(route, async (req, res) => {
    noBody(req); validate(emptyQuerySchema, req.query);
    const ready = req.path === '/health/live' || (!options.draining?.() && await options.database.checkReadiness());
    if (!ready) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
    if (!res.writableEnded) res.json(successSchema(statusSchema).parse({
      data: { service: 'almina-api', contractVersion: '1',
        database: options.database.mode === 'disabled' ? 'disabled' : req.path === '/health/live' ? 'not_checked' : 'ready' },
      requestId: res.locals.requestId,
    }));
  });
  // Restrict exact origins; absent Origin permits server-to-server callers. CORS is not authentication.
  app.use('/api/v1', (req, res, next) => {
    res.vary('Origin');
    if (req.headers.origin) {
      if (!origins.includes(req.headers.origin)) { next(new HttpError(403, 'FORBIDDEN')); return; }
      res.set({ 'Access-Control-Allow-Origin': req.headers.origin,
        'Access-Control-Allow-Credentials': 'true', 'Access-Control-Expose-Headers': 'X-Request-ID, RateLimit, Retry-After' });
    }
    next();
  });
  const quota = createCallerQuota({ secret: options.webApiSecret, logger: options.logger, serverLimit: options.webServerRateLimit });
  // The shopper's address as vouched for by the storefront server; absent for direct callers. Used only for the server-side Meta purchase.
  app.use('/api/v1', (req, res, next) => { const address = quota.visitorAddress(req); if (address) { res.locals.visitorIp = address; const agent = quota.visitorAgent(req); if (agent) res.locals.visitorAgent = agent; } next(); });
  const limited = (name: 'api' | 'search', limit: number) => rateLimit({ windowMs: 60000, standardHeaders: 'draft-8', legacyHeaders: false,
    ...quota(name, limit, (_req, _res, next) => next(new HttpError(429, 'RATE_LIMITED'))) });
  app.use('/api/v1', limited('api', options.rateLimit ?? 120));
  app.use('/api/v1', (req, res, next) => {
    if (options.draining?.()) { next(new HttpError(503, 'SERVICE_UNAVAILABLE')); return; }
    if (req.method === 'OPTIONS') {
      const method = req.headers['access-control-request-method'];
      const headers = String(req.headers['access-control-request-headers'] ?? '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean);
      if (!req.headers.origin || !['GET', 'HEAD', 'POST'].includes(String(method))
        || headers.some(value => !['content-type', 'x-csrf-protection','x-search-consent'].includes(value))) {
        next(new HttpError(403, 'FORBIDDEN')); return;
      }
      res.set({ 'Access-Control-Allow-Methods': 'GET, HEAD, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Protection, X-Search-Consent',
        'Access-Control-Max-Age': '600' }).status(204).end();
      return;
    }
    if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') {
      next(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE')); return;
    }
    if ((Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding']) && !req.is('application/json')
      && !(req.method === 'POST' && /^\/email\/unsubscribe\/[A-Za-z0-9_-]{43}$/.test(req.path) && req.is('application/x-www-form-urlencoded'))) {
      next(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE')); return;
    }
    next();
  });
  // Raw bytes must be verified before any JSON parser in either HTTP stack.
  app.post('/api/v1/payments/stripe/webhook',express.raw({type:'application/json',limit:'128kb',inflate:false}),async(req,res)=>{
    if(!Buffer.isBuffer(req.body)||req.url.includes('?')||typeof req.headers['stripe-signature']!=='string'||req.headers['stripe-signature'].length>2000)throw new HttpError(400,'INVALID_REQUEST');
    await payments.webhook(req.body,req.headers['stripe-signature']);res.status(200).json({received:true});
  });
  app.use('/api/v1/commerce-events', (_req, _res, next) => {
    next(options.commerceTelemetryEnabled === true ? undefined : new HttpError(404, 'NOT_FOUND'));
  }, express.json({ limit: '192b', strict: true, inflate: false }));
  app.post('/api/v1/commerce-events', async (req, res) => {
    verifyBrowserMutation(req, origins, () => new HttpError(403, 'FORBIDDEN'));
    if (req.headers['sec-gpc'] === '1' || req.headers.dnt === '1') throw new HttpError(403, 'FORBIDDEN');
    validate(emptyQuerySchema, req.query);
    const value = validate(commerceEventSchema, req.body);
    if (!metrics.recordCommerceEvent(value.event)) throw new HttpError(429, 'RATE_LIMITED');
    if (options.getDb && options.database.mode !== 'disabled') await recordGrowthActivity(await options.getDb(),value.event,value.campaign);
    res.status(204).end();
  });
  installEmailRoutes(app, options.getDb ?? (() => Promise.reject(new HttpError(503, 'SERVICE_UNAVAILABLE'))));
  app.use('/api/v1/admin/growth/page',express.json({limit:'64kb',strict:true,inflate:false}));
  app.use('/api/v1/admin/marketing',express.json({limit:'500kb',strict:true,inflate:false}));
  app.use(express.json({ limit: '16kb', strict: true, inflate: false }));
  app.all(routes, (_req, res, next) => {
    res.set('Allow', 'GET, HEAD'); next(new HttpError(405, 'METHOD_NOT_ALLOWED'));
  });
  const getDb: GetDb = options.getDb ?? (() => Promise.reject(new HttpError(503, 'SERVICE_UNAVAILABLE')));
  app.use('/api/v1', apiRoutes(getDb, origins, options.development, measurement => {
    options.logger.log(measurement.success ? 'info' : 'warn', 'catalog_query', {
      operation: measurement.operation, durationMs: Math.round(measurement.durationMs * 100) / 100,
      status: measurement.success ? 200 : 500,
    });
  }, metrics, order => {
    try { options.onOrderCreated?.(order); }
    catch { options.logger.log('warn', 'request_failed'); } // Committed commerce never depends on realtime.
  }, options.location, measurement=>options.logger.log(measurement.unavailable?'warn':'info','search_query',measurement), payments, limited('search', 100)));
  app.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND')));
  app.use(errorHandler(options.logger, metrics, options.errorReports));
  return app;
}
