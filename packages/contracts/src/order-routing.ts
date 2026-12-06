import { deliveryPointSchema } from './delivery-zones';
import { z } from 'zod';
import { rakDeliveryAreas } from './rak-delivery-areas';
export { rakDeliveryAreas } from './rak-delivery-areas';
// Deliberately bounded, identical in JavaScript and MongoDB's legacy-read expression.
export const areaReplacements = [[' ', ''], ['-', ''], ['_', ''], ['’', ''], ["'", ''], ['.', ''], ['ـ', '']] as const;
export function areaKey(value: string) {
  let key = value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '').replace(/[A-Z]/g, letter => letter.toLowerCase());
  for (const [from, to] of areaReplacements) key = key.replaceAll(from, to);
  return key;
}
export const rakEmirateKeys = ['Ras al-Khaimah', 'Ras Al Khaimah', 'RAK', 'رأس الخيمة', 'راس الخيمة'].map(areaKey);
export function resolveDeliveryArea(customer: { city?: unknown; emirate?: unknown }) {
  if (typeof customer.city !== 'string' || typeof customer.emirate !== 'string' || !rakEmirateKeys.includes(areaKey(customer.emirate))) return null;
  const key = areaKey(customer.city);
  const matches = rakDeliveryAreas.filter(area => [area.name, ...area.aliases].some(alias => areaKey(alias) === key));
  // Ambiguous names are never guessed. The fallback queue handles them.
  return matches.length === 1 ? matches[0]!.id : null;
}
export const routingBranchSchema = z.object({ id: z.uuid(), name: z.string().trim().min(2).max(100),
  enabled: z.boolean().optional(), kind: z.enum(['branch','warehouse']).optional(), address: z.string().trim().max(1000).optional(), phone: z.string().trim().max(30).optional(), email: z.union([z.email(),z.literal('')]).optional(), hours: z.string().trim().max(500).optional(), location: deliveryPointSchema.nullable().optional(),
  areaIds: z.array(z.string().refine(value => rakDeliveryAreas.some(area => area.id === value))).max(300),
  // Lower numbers are preferred when several branches qualify equally (nearest ties, fallback chain). Missing means 100.
  priority: z.number().int().min(0).max(1000).optional(),
}).strict();
/** legacy = the pre-existing behaviour (named areas only when `active`); area/nearest = stamp a decision on every order; all = geo rules off. */
export const routingModeSchema = z.enum(['legacy', 'area', 'nearest', 'all']);
export type RoutingMode = z.infer<typeof routingModeSchema>;
export const defaultBranchPriority = 100;
/** A document or request with only `active` (every pre-existing one) keeps its meaning. When `mode` is present it is the setting
 *  and `active` is derived from it, so a client that spreads an old copy of the policy cannot silently undo a mode change. */
function effectiveMode(value: { active?: boolean | undefined; mode?: RoutingMode | undefined }): RoutingMode {
  return value.mode ?? (value.active ? 'area' : 'legacy');
}
export const orderRoutingSchema = z.object({ revision: z.number().int().nonnegative().default(0), active: z.boolean().optional(), mode: routingModeSchema.optional(),
  branches: z.array(routingBranchSchema).max(20).default([]), fallbackBranchId: z.uuid().nullable().default(null),
}).strict().superRefine((value, context) => {
  const ids = value.branches.map(branch => branch.id), names = value.branches.map(branch => areaKey(branch.name));
  const areas = value.branches.flatMap(branch => branch.areaIds);
  if (new Set(ids).size !== ids.length || new Set(names).size !== names.length || new Set(areas).size !== areas.length)
    context.addIssue({ code: 'custom', message: 'Each branch and delivery area must be unique.' });
  const mode = effectiveMode(value), active = mode === 'area' || mode === 'nearest';
  if ((active || value.fallbackBranchId) && !ids.includes(value.fallbackBranchId ?? ''))
    context.addIssue({ code: 'custom', message: 'Choose an existing fallback branch.' });
}).transform(value => {
  // `active` and `mode` are one setting. A document without `mode` (every pre-existing one) keeps its meaning.
  const mode = effectiveMode(value);
  return { ...value, mode, active: mode === 'area' || mode === 'nearest' };
});
export type OrderRouting = z.infer<typeof orderRoutingSchema>;
export function routingDecision(areaId: string | null, policy: OrderRouting) {
  const explicit = policy.branches.find(branch => branch.enabled !== false && branch.areaIds.includes(areaId ?? ''));
  const branch = policy.active ? explicit ?? policy.branches.find(branch => branch.id === policy.fallbackBranchId && branch.enabled !== false) : undefined;
  return { areaId, areaLabel: rakDeliveryAreas.find(area => area.id === areaId)?.name ?? 'Unrecognized delivery area',
    branchId: branch?.id ?? null, branchName: branch?.name ?? 'Administrator inbox', needsReview: areaId === null };
}

export type RoutingRule = 'zone' | 'area' | 'nearest' | 'all' | 'default' | 'priority' | 'admin' | 'manual';
export type RoutingStamp = { version: 1; branchId: string | null; rule: RoutingRule; reason: string; mode: RoutingMode; policyRevision: number; areaId: string | null; distanceM?: number; trace: string[] };
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const radians = (value: number) => value * Math.PI / 180, dlat = radians(b.latitude - a.latitude), dlon = radians(b.longitude - a.longitude);
  const x = Math.sin(dlat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)));
}
export const branchPriority = (branch: { priority?: number | undefined }) => branch.priority ?? defaultBranchPriority;
const byPriority = (a: OrderRouting['branches'][number], b: OrderRouting['branches'][number]) => branchPriority(a) - branchPriority(b) || a.id.localeCompare(b.id);
/**
 * The one place that decides which branch owns a new order. Pure and deterministic: the same policy, eligible set,
 * area and pin always give the same branch, so checkout, the admin address tester and the documentation agree.
 * `eligible` is every branch id that is enabled with an active receiving login; the caller reads it from the database.
 * Chain: rule match (area / nearest) -> default branch -> best remaining branch by priority then id -> administrators.
 */
export function routeOrder(input: { policy: OrderRouting; eligible: ReadonlySet<string>; areaId: string | null; point?: { latitude: number; longitude: number } | null | undefined }): RoutingStamp {
  const { policy, areaId } = input, mode = policy.mode, trace: string[] = [];
  const ready = policy.branches.filter(branch => branch.enabled !== false && input.eligible.has(branch.id)).sort(byPriority);
  const base = { version: 1 as const, mode, policyRevision: policy.revision, areaId };
  const done = (branch: OrderRouting['branches'][number] | undefined, rule: RoutingRule, reason: string, extra: { distanceM?: number } = {}): RoutingStamp => ({ ...base, branchId: branch?.id ?? null, rule, reason, ...extra, trace: [...trace, `${rule}:${branch?.id ?? 'none'}`] });
  if (mode === 'legacy') return done(undefined, 'admin', 'Branch routing is off; administrators receive new orders.');
  const fallback = policy.branches.find(branch => branch.id === policy.fallbackBranchId);
  const defaultReady = ready.find(branch => branch.id === policy.fallbackBranchId);
  if (mode === 'all') {
    const owner = defaultReady ?? ready[0];
    return done(owner, owner ? 'all' : 'admin', owner ? 'Geo rules are off: every branch can see this order. The default branch owns it.' : 'Geo rules are off but no branch is ready; administrators receive it.');
  }
  if (mode === 'nearest') {
    if (input.point) {
      const ranked = ready.flatMap(branch => branch.location ? [{ branch, distance: distanceMeters(input.point!, branch.location) }] : [])
        .sort((a, b) => a.distance - b.distance || byPriority(a.branch, b.branch));
      if (ranked[0]) return done(ranked[0].branch, 'nearest', `Nearest ready branch, about ${(ranked[0].distance / 1000).toFixed(1)} km away.`, { distanceM: Math.round(ranked[0].distance) });
      trace.push('nearest:no-located-branch');
    } else trace.push('nearest:no-pin');
  }
  const named = areaId ? policy.branches.find(branch => branch.areaIds.includes(areaId)) : undefined;
  if (areaId && named) {
    const owner = ready.find(branch => branch.id === named.id);
    if (owner) return done(owner, 'area', `Delivery area ${rakDeliveryAreas.find(area => area.id === areaId)?.name ?? areaId} is assigned to this branch.`);
    trace.push(`area:${named.id}-not-ready`);
  } else trace.push(areaId ? 'area:unassigned' : 'area:unrecognized');
  if (defaultReady) return done(defaultReady, 'default', `No rule matched, so the default branch ${defaultReady.name} receives it.`);
  trace.push(fallback ? 'default:not-ready' : 'default:none');
  if (ready[0]) return done(ready[0], 'priority', `The default branch is unavailable, so the highest-priority ready branch ${ready[0].name} receives it.`);
  return done(undefined, 'admin', 'No branch is ready to receive orders; administrators receive it.');
}
