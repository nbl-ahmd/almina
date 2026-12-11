import { HttpError } from '../../errors.js';

/** The business owners, named by account identifier in OWNER_STAFF_IDS (comma separated). Identifiers, not usernames: an account
 *  created later under some username cannot become an owner. Unset (or holding no valid identifier) means no owner level exists
 *  and every administrator keeps today's access. Set only on the API, by whoever runs the service. */
export function ownerIds(env: Record<string, string | undefined> = process.env): ReadonlySet<string> {
  return new Set((env.OWNER_STAFF_IDS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(value => /^[a-f0-9]{24}$/.test(value)).slice(0, 10));
}
export const ownersConfigured = (env?: Record<string, string | undefined>) => ownerIds(env).size > 0;
export const isOwner = (staffId: string, env?: Record<string, string | undefined>) => ownerIds(env).has(staffId.toLowerCase());
/** Once owners exist, managing staff accounts is theirs alone. Before that nothing changes. */
export function assertOwnerWhenConfigured(staffId: string, env?: Record<string, string | undefined>) {
  if (ownersConfigured(env) && !isOwner(staffId, env)) throw new HttpError(403, 'FORBIDDEN');
}
