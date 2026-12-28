import type { ErrorRequestHandler } from 'express';
import { MongoError } from 'mongodb';
import type { ApiError } from '@almina/contracts';
import type { Logger } from '@almina/config/logger';
import type { ErrorReporter } from '@almina/config/error-report';
import { HttpError, errorMessages } from '../errors.js';
import type { OperationalMetrics } from '../modules/operations/metrics.js';

/** The database was too slow, out of reach or had no connection free. The request was fine and can be tried again, so it is a 503. */
export function databaseBusy(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) return false;
  return ['MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoWaitQueueTimeoutError', 'MongoServerSelectionError', 'MongoPoolClearedError', 'MongoPoolClearedOnNetworkError', 'MongoOperationTimeoutError'].includes(String(error.name))
    || error.name === 'MongoServerError' && 'code' in error && error.code === 50;
}

/** Refusals worth charting: they are why a shopper could not finish. */
const checkoutPath = /^\/api\/v1\/(checkout|payments\/stripe|growth\/coupon-preview)(\/|$)/;

export function errorHandler(logger: Logger, metrics?: OperationalMetrics, reports?: ErrorReporter): ErrorRequestHandler {
  return (error: unknown, req, res, _next) => {
    void _next; // Express identifies error middleware by its four-argument arity.
    if (error instanceof MongoError) metrics?.databaseError();
    if (res.writableEnded) return;
    if (res.headersSent) {
      void reports?.error(error, { route: req.path, method: req.method, status: 500 });
      logger.log('error', 'request_failed', { requestId: res.locals.requestId as string, status: 500 });
      res.destroy(); return;
    }
    let failure = error instanceof HttpError ? error : new HttpError(500, 'INTERNAL_ERROR');
    if (error instanceof MongoError) failure = new HttpError(503, 'SERVICE_UNAVAILABLE');
    if (typeof error === 'object' && error !== null && 'type' in error) {
      if (error.type === 'entity.too.large') failure = new HttpError(413, 'PAYLOAD_TOO_LARGE');
      else if (['encoding.unsupported', 'charset.unsupported'].includes(String(error.type))) failure = new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE');
      else if (['entity.parse.failed', 'request.aborted', 'request.size.invalid'].includes(String(error.type))) failure = new HttpError(400, 'INVALID_REQUEST');
    }
    const body: ApiError = { error: { code: failure.code, message: errorMessages[failure.code] }, requestId: res.locals.requestId as string };
    // For a server failure, also say what kind of error it was (its class and code only, never its message or data).
    // For a refusal, its own public code: without it five refused checkouts in a row could not be explained.
    const kind = failure.status >= 500 ? error instanceof Error ? { errorName: error.name, errorCode: String((error as { code?: unknown }).code ?? '').slice(0, 40) } : {} : { errorCode: failure.code };
    if (failure.status >= 500) void reports?.error(error, { route: req.path, method: req.method, status: failure.status });
    else if (checkoutPath.test(req.path)) void reports?.refusal({ route: req.path, method: req.method, status: failure.status, code: failure.code });
    logger.log(failure.status >= 500 ? 'error' : 'warn', 'request_failed', { requestId: body.requestId, status: failure.status, ...kind });
    if (failure.status === 503) res.set('Retry-After', '5');
    res.status(failure.status).json(body);
  };
}
