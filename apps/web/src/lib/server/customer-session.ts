import 'server-only';
import { cookies } from 'next/headers';
import { getWebEnvironment } from './env';

/** Whether a customer session cookie came with this request. It only picks the first paint (sign-in or a loading shape);
 *  who the shopper is, and what they may read, is always decided by the API. */
export async function hasCustomerSessionCookie() {
  return (await cookies()).has(getWebEnvironment().APP_ENV === 'development' ? 'almina_customer' : '__Host-almina_customer');
}
