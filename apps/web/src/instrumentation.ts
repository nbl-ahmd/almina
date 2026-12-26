import type { Instrumentation } from 'next';
import { createErrorReporter } from '@almina/config/error-report';

let reports: ReturnType<typeof createErrorReporter> | undefined;

/** Every fault while a page, action or route handler runs on the server. The route is its file pattern (`/products/[slug]`), never the
 *  address the visitor opened, and nothing about the visitor is read from the request. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  reports ??= createErrorReporter({ key: process.env.POSTHOG_PROJECT_KEY, host: process.env.POSTHOG_HOST, service: 'web', environment: process.env.APP_ENV ?? 'unknown' });
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : undefined;
  await reports.error(error, { route: context.routePath, method: request.method, digest, status: 500 });
};
