import 'server-only';
import { cache } from 'react';
import { serverIdentity } from '@almina/config/web-identity';
import { catalogContentTags, windowedReadPolicy } from '../catalog/cache-policy';
import { liveCardPayments } from '../payments';
import { fetchRead } from './api-read';
import { getWebEnvironment } from './env';

/** What the product page may say about paying, or null while checkout is closed. Shared between visitors and reused for the usual content
 *  window, unlike `stripeCheckoutMode`, which checkout itself asks every time. If the answer cannot be read, cards are not mentioned. */
export const getPaymentMethods = cache(async (): Promise<{ card: boolean } | null> => {
  const env = getWebEnvironment();
  if (!env.CHECKOUT_ENABLED) return null;
  if (env.STRIPE_TEST_ENABLED) return { card: true };
  if (env.APP_ENV !== 'production') return { card: false };
  try {
    const policy = windowedReadPolicy(catalogContentTags.growth);
    const response = await fetchRead(new URL('/api/v1/payments/stripe/availability', env.API_ORIGIN), { ...policy, headers: { ...policy.headers, ...serverIdentity() }, redirect: 'error' }, 3000);
    return { card: response.ok && liveCardPayments(await response.json()) };
  } catch { return { card: false }; }
});
