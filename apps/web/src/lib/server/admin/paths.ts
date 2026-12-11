import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { shortAdminPath } from '../../admin/paths';
import { isAdminHost, usesShortPaths } from '../../security/admin-origin';
import { getWebEnvironment } from '../env';

/** How admin and shop addresses are written for the host this request came to. */
export async function adminAddresses() {
  const env = getWebEnvironment(), host = (await headers()).get('host');
  return { short: usesShortPaths(host, env), shopBase: isAdminHost(host, env) ? env.WEB_ORIGIN : '' };
}

/** `redirect` for admin pages: pass the "/admin" address. */
export async function adminRedirect(path: string): Promise<never> {
  redirect((await adminAddresses()).short ? shortAdminPath(path) : path);
}
