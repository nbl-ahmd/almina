import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { orderRoutingSchema, routeOrder, freeRadiusSchema, insideFreeRadius, sameEmirate, distanceMeters, rakDeliveryAreas, zoneSettingsSchema, type OrderRouting } from '@almina/contracts';
import { accessPolicy } from '../apps/web/src/lib/admin/policy';
import { lookupPolicy } from '../apps/api/src/modules/auth/retained-policy';
const [areaA, areaB, areaC] = rakDeliveryAreas as unknown as { id: string }[];
const near = { latitude: 25.7895, longitude: 55.9432 }, far = { latitude: 25.55, longitude: 55.55 };
function fixture(mode: OrderRouting['mode'], overrides: Partial<Record<'a' | 'b' | 'c', Record<string, unknown>>> = {}) {
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  const policy = orderRoutingSchema.parse({ mode, revision: 7, fallbackBranchId: c, branches: [
    { id: a, name: 'Alpha', areaIds: [areaA!.id], location: near, priority: 10, ...overrides.a },
    { id: b, name: 'Bravo', areaIds: [areaB!.id], location: far, priority: 20, ...overrides.b },
    { id: c, name: 'Central', areaIds: [], location: { latitude: 25.6, longitude: 55.6 }, priority: 30, ...overrides.c },
  ] });
  return { a, b, c, policy, all: new Set([a, b, c]) };
}
test('mode and active are one setting and old documents keep their meaning', () => {
  const id = randomUUID();
  const legacy = orderRoutingSchema.parse({});
  assert.deepEqual([legacy.mode, legacy.active], ['legacy', false]);
  const old = orderRoutingSchema.parse({ active: true, fallbackBranchId: id, branches: [{ id, name: 'Old', areaIds: [] }] });
  assert.deepEqual([old.mode, old.active], ['area', true]);
  const branches = [{ id, name: 'Old', areaIds: [] }];
  for (const [mode, active] of [['area', true], ['nearest', true], ['all', false], ['legacy', false]] as const) assert.equal(orderRoutingSchema.parse({ mode, fallbackBranchId: id, branches }).active, active);
  // Once a mode is present it is the setting: a stale `active` copied along with it cannot undo it.
  assert.equal(orderRoutingSchema.parse({ mode: 'all', active: true, fallbackBranchId: id, branches }).active, false);
  assert.equal(orderRoutingSchema.parse({ mode: 'area', active: false, fallbackBranchId: id, branches }).mode, 'area');
  assert.equal(orderRoutingSchema.safeParse({ mode: 'nearest', branches: [{ id, name: 'Old', areaIds: [] }] }).success, false, 'nearest needs a default branch');
  assert.equal(orderRoutingSchema.safeParse({ mode: 'sideways' }).success, false);
  assert.equal(orderRoutingSchema.safeParse({ branches: [{ id, name: 'Old', areaIds: [], priority: -1 }] }).success, false);
});
test('area mode sends the area to its branch, everything else down the fallback chain', () => {
  const { a, b, c, policy, all } = fixture('area');
  const route = (areaId: string | null, eligible = all) => routeOrder({ policy, eligible, areaId });
  assert.deepEqual([route(areaA!.id).branchId, route(areaA!.id).rule], [a, 'area']);
  assert.deepEqual([route(areaB!.id).branchId, route(areaB!.id).rule], [b, 'area']);
  assert.deepEqual([route(areaC!.id).branchId, route(areaC!.id).rule], [c, 'default']);
  assert.deepEqual([route(null).branchId, route(null).rule], [c, 'default']);
  // the owning branch has no receiving login: default; default also unavailable: best priority; nobody: administrators
  assert.deepEqual([route(areaA!.id, new Set([b, c])).branchId, route(areaA!.id, new Set([b, c])).rule], [c, 'default']);
  assert.deepEqual([route(areaA!.id, new Set([b])).branchId, route(areaA!.id, new Set([b])).rule], [b, 'priority']);
  const none = route(areaA!.id, new Set());
  assert.deepEqual([none.branchId, none.rule], [null, 'admin']);
  assert.equal(route(areaA!.id).policyRevision, 7);
});
test('paused branches never receive orders', () => {
  const { c, policy, all } = fixture('area', { a: { enabled: false } });
  assert.equal(routeOrder({ policy, eligible: all, areaId: areaA!.id }).branchId, c);
  const stamp = routeOrder({ policy: { ...policy, branches: policy.branches.map(branch => ({ ...branch, enabled: false })) }, eligible: all, areaId: areaA!.id });
  assert.deepEqual([stamp.branchId, stamp.rule], [null, 'admin']);
});
test('nearest mode picks the closest ready branch, breaks ties by priority then id, and degrades without a pin', () => {
  const { a, b, c, policy, all } = fixture('nearest');
  const at = (point: typeof near | undefined, eligible = all, areaId: string | null = null) => routeOrder({ policy, eligible, areaId, point });
  assert.deepEqual([at(near).branchId, at(near).rule], [a, 'nearest']);
  assert.ok((at(near).distanceM ?? -1) >= 0);
  assert.equal(at(far).branchId, b);
  assert.equal(at(near, new Set([b, c])).branchId, c, 'closest *ready* branch');
  const twin = fixture('nearest', { a: { location: near, priority: 50 }, b: { location: near, priority: 5 } });
  assert.equal(routeOrder({ policy: twin.policy, eligible: twin.all, areaId: null, point: near }).branchId, twin.b);
  const same = fixture('nearest', { a: { location: near, priority: 5 }, b: { location: near, priority: 5 } });
  assert.equal(routeOrder({ policy: same.policy, eligible: same.all, areaId: null, point: near }).branchId, [same.a, same.b].sort()[0]);
  assert.deepEqual([at(undefined, all, areaB!.id).branchId, at(undefined, all, areaB!.id).rule], [b, 'area']);
  assert.deepEqual([at(undefined).branchId, at(undefined).rule], [c, 'default']);
  assert.ok(at(undefined).trace.includes('nearest:no-pin'));
});
test('all mode keeps one owner (the default branch) while every branch can see the order', () => {
  const { c, a, policy, all } = fixture('all');
  const stamp = routeOrder({ policy, eligible: all, areaId: areaA!.id, point: far });
  assert.deepEqual([stamp.branchId, stamp.rule, stamp.mode], [c, 'all', 'all']);
  assert.equal(routeOrder({ policy, eligible: new Set([a]), areaId: null }).branchId, a);
  assert.equal(routeOrder({ policy, eligible: new Set(), areaId: null }).branchId, null);
});
test('legacy mode never claims an owner, and the decision is deterministic', () => {
  const { policy, all } = fixture('legacy');
  const stamp = routeOrder({ policy, eligible: all, areaId: areaA!.id });
  assert.deepEqual([stamp.branchId, stamp.rule], [null, 'admin']);
  const f = fixture('nearest');
  const first = routeOrder({ policy: f.policy, eligible: f.all, areaId: areaA!.id, point: near });
  assert.deepEqual(routeOrder({ policy: f.policy, eligible: f.all, areaId: areaA!.id, point: near }), first);
});
test('routing never leaves an order without an owner or administrators, for any mode and any availability', () => {
  for (const mode of ['legacy', 'area', 'nearest', 'all'] as const) {
    const { policy, a, b, c } = fixture(mode);
    for (const eligible of [[], [a], [b], [c], [a, b], [a, c], [b, c], [a, b, c]]) for (const areaId of [areaA!.id, areaB!.id, areaC!.id, null]) for (const point of [near, far, undefined]) {
      const stamp = routeOrder({ policy, eligible: new Set(eligible), areaId, point });
      assert.ok(stamp.branchId === null ? stamp.rule === 'admin' : (eligible as string[]).includes(stamp.branchId), `${mode} ${stamp.rule}`);
      if (mode !== 'legacy' && eligible.length) assert.notEqual(stamp.branchId, null);
      assert.ok(stamp.reason.length > 5 && stamp.trace.length > 0);
    }
  }
});
test('zone settings accept outside-polygon orders only when the owner opted in; old documents stay strict', () => {
  assert.equal(zoneSettingsSchema.parse({ active: true, revision: 1 }).acceptOutside, false);
  assert.equal(zoneSettingsSchema.parse({ active: true, revision: 1, acceptOutside: true }).acceptOutside, true);
  assert.equal(zoneSettingsSchema.safeParse({ active: true, revision: 1, acceptOutside: 'yes' }).success, false);
});
test('the address tester is administrator-only at both gateways', () => {
  assert.equal(accessPolicy('POST', 'auth/order-routing/preview'), 'admin');
  assert.equal(lookupPolicy('POST', '/api/auth/order-routing/preview')?.policy, 'admin');
  assert.equal(accessPolicy('PUT', `orders/${'a'.repeat(24)}/branch` as string), 'admin');
});

test('the free-delivery circle is inclusive at its edge, needs a pin, and validates its bounds', () => {
  const circle = freeRadiusSchema.parse({ enabled: true, ...near, radiusKm: 5, label: '' });
  assert.equal(circle.emirate, 'Ras al-Khaimah');
  assert.equal(sameEmirate('ras al-khaimah emirate', circle.emirate), true);
  assert.equal(sameEmirate('Dubai', circle.emirate), false);
  assert.equal(sameEmirate(undefined, circle.emirate), false);
  const metresNorth = (m: number) => ({ latitude: near.latitude + m / 111195, longitude: near.longitude });
  assert.equal(insideFreeRadius(circle, near, distanceMeters), true);
  assert.equal(insideFreeRadius(circle, metresNorth(4900), distanceMeters), true);
  assert.equal(insideFreeRadius(circle, metresNorth(5100), distanceMeters), false);
  assert.equal(insideFreeRadius(circle, undefined, distanceMeters), false, 'no pin never qualifies');
  assert.equal(insideFreeRadius({ ...circle, enabled: false }, near, distanceMeters), false);
  assert.equal(freeRadiusSchema.safeParse({ ...circle, radiusKm: 0 }).success, false);
  assert.equal(freeRadiusSchema.safeParse({ ...circle, radiusKm: 500 }).success, false);
  assert.equal(zoneSettingsSchema.parse({ active: false, revision: 0 }).freeRadius.enabled, false, 'older documents default to off');
});
