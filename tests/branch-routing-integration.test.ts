import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { rakDeliveryAreas, type Staff } from '@almina/contracts';
import { createCommerceService, quoteHash } from '../apps/api/src/modules/orders/commerce';
import { saveOrderRouting, previewOrderRouting } from '../apps/api/src/modules/orders/routing-admin';
import { readOrderRouting, routingRecipients } from '../apps/api/src/modules/orders/routing';
import { retainedOrderList, retainedOrderDetail, retainedOrderCounts } from '../apps/api/src/modules/orders/compatibility-reads';
import { saveZone, saveZoneSettings, deliverySettings, reassignDelivery, coverageAt } from '../apps/api/src/modules/delivery/service';
import { readDeliveryPolicy, saveDeliveryPolicy } from '../apps/api/src/modules/growth/delivery';
import { recordOrderAlert } from '../apps/api/src/modules/notifications/center';
import { migrateCommerce } from '../scripts/migrations/commerce';
import { backfillBranchRouting, rollbackBranchRouting } from '../scripts/migrations/branch-routing';
const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');
function owner2(order: Record<string, unknown> | null) { return (order?.branchRouting as { branchId?: string | null } | undefined)?.branchId ?? null; }
test('every new order is stamped with one owner and a reason; visibility, reassignment and the outside-zone opt-in follow the stamp', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_branchroute_' + randomUUID().replaceAll('-', ''));
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()], adminId = String(new ObjectId());
  const admin: Staff = { id: adminId, username: 'synthetic', name: 'Synthetic', role: 'admin', cities: [] };
  const staff = (branchId: string): Staff => ({ id: String(new ObjectId()), username: 'branch-' + branchId.slice(0, 4), name: 'Branch', role: 'user', cities: [], accountType: 'branch', branchId } as Staff);
  const [staffA, staffB, staffC] = [staff(a), staff(b), staff(c)] as [Staff, Staff, Staff];
  const [areaA, areaB] = rakDeliveryAreas as unknown as { id: string; name: string }[];
  const category = new ObjectId(), productId = String(new ObjectId()), service = createCommerceService(async () => db);
  const near = { latitude: 25.7895, longitude: 55.9432 }, far = { latitude: 25.55, longitude: 55.55 };
  const customer = (city: string, coordinates?: { latitude: number; longitude: number }) => ({ name: 'Synthetic', mobile: '0501234567', email: 'synthetic@example.invalid', city, emirate: 'Ras al-Khaimah', address: 'Synthetic address', payment: 'cash', ...(coordinates ? { coordinates } : {}) });
  const place = async (value: ReturnType<typeof customer>) => {
    const intent = { customer: value, items: [{ productId, quantity: 1 }], idempotencyKey: randomUUID() }, quote = await service.quote({ customer: intent.customer, items: intent.items });
    const placed = await service.checkout({ ...intent, acceptedQuoteHash: quoteHash(quote) });
    return { placed, intent, quote, order: (await db.collection('orders').findOne({ _id: new ObjectId(placed.id) }))! };
  };
  try {
    await db.collection('users').insertMany([{ _id: new ObjectId(adminId), role: 'admin', subscription: {} }, ...[[staffA, a], [staffB, b], [staffC, c]].map(([user, branchId]) => ({ _id: new ObjectId((user as Staff).id), role: 'user', accountType: 'branch', branchId, cities: [], subscription: {} }))]);
    await db.collection('categories').insertOne({ _id: category, name: 'Synthetic' }); await db.collection('stores').insertOne({ status: 'open' });
    await db.collection('products').insertOne({ _id: new ObjectId(productId), product_id: productId, name: 'Synthetic product', category, price: 20, stock: 50, vat: false });
    await migrateCommerce(db);
    const branches = [
      { id: a, name: 'Alpha', areaIds: [areaA!.id], location: near, priority: 10 },
      { id: b, name: 'Bravo', areaIds: [areaB!.id], location: far, priority: 20 },
      { id: c, name: 'Central', areaIds: [], location: { latitude: 25.6, longitude: 55.6 }, priority: 30 },
    ];
    // Legacy mode (the shipped default): nothing is stamped and nothing about existing behaviour changes.
    const legacy = await place(customer(areaA!.name));
    assert.equal(legacy.order.branchRouting, undefined);
    await saveOrderRouting(db, { revision: 0, mode: 'legacy', branches, fallbackBranchId: c }, adminId);
    assert.equal((await place(customer(areaA!.name))).order.branchRouting, undefined);

    await assert.rejects(saveOrderRouting(db, { revision: 1, mode: 'area', branches, fallbackBranchId: c }, staffA.id), { code: 'FORBIDDEN' });
    await assert.rejects(previewOrderRouting(db, { city: areaA!.name }, staffA.id), { code: 'FORBIDDEN' });
    await assert.rejects(saveOrderRouting(db, { revision: 1, mode: 'nearest', branches, fallbackBranchId: randomUUID() }, adminId), { code: 'INVALID_REQUEST' });
    await saveOrderRouting(db, { revision: 1, mode: 'area', branches, fallbackBranchId: c }, adminId);
    assert.equal((await readOrderRouting(db)).mode, 'area');

    // Area mode: area -> owner, unknown -> default; reason and policy revision are recorded.
    const inA = await place(customer(areaA!.name, far)), inB = await place(customer(areaB!.name)), nowhere = await place(customer('Nonexistent locality'));
    assert.deepEqual([inA.order.branchRouting.branchId, inA.order.branchRouting.rule], [a, 'area']);
    assert.deepEqual([inB.order.branchRouting.branchId, inB.order.branchRouting.rule], [b, 'area']);
    assert.deepEqual([nowhere.order.branchRouting.branchId, nowhere.order.branchRouting.rule], [c, 'default']);
    assert.equal(inA.order.branchRouting.policyRevision, 2); assert.ok(inA.order.branchRouting.reason.length > 5);
    // Idempotent replay returns the same order and keeps the stamp, even after the policy changes.
    await saveOrderRouting(db, { ...(await readOrderRouting(db)), branches: branches.map(branch => branch.id === a ? { ...branch, areaIds: [] } : branch.id === b ? { ...branch, areaIds: [areaA!.id] } : branch) }, adminId);
    const replay = await service.checkout({ ...inA.intent, acceptedQuoteHash: quoteHash(inA.quote) });
    assert.equal(replay.id, inA.placed.id);
    assert.equal((await db.collection('orders').countDocuments({ 'customer.city': areaA!.name })), 3);
    assert.equal((await db.collection('orders').findOne({ _id: inA.order._id }))!.branchRouting.branchId, a, 'editing the policy never re-routes existing orders');
    await saveOrderRouting(db, { ...(await readOrderRouting(db)), branches }, adminId);

    // Visibility follows the stamp; administrators see everything.
    const ids = (rows: { _id?: unknown }[]) => rows.map(row => String(row._id));
    assert.ok(ids(await retainedOrderList(db, {}, staffA)).includes(String(inA.order._id)));
    assert.ok(!ids(await retainedOrderList(db, {}, staffB)).includes(String(inA.order._id)));
    assert.ok(ids(await retainedOrderList(db, {}, staffC)).includes(String(nowhere.order._id)));
    assert.ok(ids(await retainedOrderList(db, {}, admin)).includes(String(inA.order._id)));
    await assert.rejects(retainedOrderDetail(db, String(inA.order._id), {}, staffB), { code: 'NOT_FOUND' });
    const detail = await retainedOrderDetail(db, String(inA.order._id), {}, admin) as { routing: { branchName: string; rule: string; reason: string } };
    assert.deepEqual([detail.routing.branchName, detail.routing.rule], ['Alpha', 'area']);
    const receivers = await db.collection('users').find(await routingRecipients(db, inA.order)).toArray();
    assert.deepEqual(receivers.map(user => String(user._id)).sort(), [adminId, staffA.id].sort());
    // The branch that does not own it cannot move it along either.
    const commerce = createCommerceService(async () => db);
    await assert.rejects(commerce.transition(String(inA.order._id), { status: 'confirmed', handledBy: 'Test Person' }, staffB), { code: 'NOT_FOUND' });
    await commerce.transition(String(inA.order._id), { status: 'confirmed', handledBy: 'Test Person' }, staffA);

    // The address tester uses the same decision and changes nothing.
    const before = await db.collection('orders').countDocuments();
    const preview = await previewOrderRouting(db, { city: areaB!.name }, adminId);
    assert.deepEqual([preview.branchId, preview.rule, preview.branchName], [b, 'area', 'Bravo']);
    assert.equal(await db.collection('orders').countDocuments(), before);

    // Manual reassignment: compare-and-set on the current owner, open orders only, reason required, audited, staff-only alert.
    const reason = 'Branch Alpha is closed for the afternoon';
    await assert.rejects(reassignDelivery(db, String(inB.order._id), { branchId: a, expectedBranchId: b, reason }, staffA.id), { code: 'FORBIDDEN' });
    await assert.rejects(reassignDelivery(db, String(inB.order._id), { branchId: a, expectedBranchId: c, reason }, adminId), { code: 'IDEMPOTENCY_CONFLICT' });
    await assert.rejects(reassignDelivery(db, String(inB.order._id), { branchId: a, expectedBranchId: b, reason: 'no' }, adminId), { code: 'INVALID_REQUEST' });
    await assert.rejects(reassignDelivery(db, String(inB.order._id), { branchId: randomUUID(), expectedBranchId: b, reason }, adminId), { code: 'INVALID_TRANSITION' });
    await reassignDelivery(db, String(inB.order._id), { branchId: a, expectedBranchId: b, reason }, adminId);
    await reassignDelivery(db, String(inB.order._id), { branchId: a, expectedBranchId: a, reason }, adminId); // a retry that already took effect changes nothing
    const moved = (await db.collection('orders').findOne({ _id: inB.order._id }))!;
    assert.deepEqual([moved.branchRouting.branchId, moved.branchRouting.rule, moved.branchRouting.revision], [a, 'manual', 1]);
    assert.equal(moved.assignmentHistory.length, 1);
    assert.equal(await db.collection('order_routing_audit').countDocuments({ orderId: inB.order._id, action: 'reassign' }), 1);
    assert.equal((await db.collection('order_outbox').findOne({ orderId: inB.order._id, _id: { $regex: '^branch-reassign:' } as never }))!.state, 'not_required');
    assert.ok(ids(await retainedOrderList(db, {}, staffA)).includes(String(inB.order._id)));
    assert.ok(!ids(await retainedOrderList(db, {}, staffB)).includes(String(inB.order._id)));
    const race = await Promise.allSettled([a, c].map(target => reassignDelivery(db, String(inB.order._id), { branchId: target === a ? c : b, expectedBranchId: a, reason }, adminId)));
    assert.equal(race.filter(row => row.status === 'fulfilled').length, 1, 'concurrent reassignments cannot both win');
    // A branch with no receiving login cannot be chosen.
    await db.collection('orders').updateOne({ _id: inB.order._id }, { $set: { 'branchRouting.branchId': a } }); // the race above may have left it with any owner
    await db.collection('users').updateOne({ _id: new ObjectId(staffB.id) }, { $set: { disabled: true } });
    const owner = (await db.collection('orders').findOne({ _id: inB.order._id }))!.branchRouting.branchId as string;
    await assert.rejects(reassignDelivery(db, String(inB.order._id), { branchId: b, expectedBranchId: owner, reason }, adminId), { code: 'INVALID_TRANSITION' });
    // ...and an area whose branch has no login falls to the default branch instead of becoming unowned.
    assert.equal((await place(customer(areaB!.name))).order.branchRouting.branchId, c);
    await db.collection('users').updateOne({ _id: new ObjectId(staffB.id) }, { $unset: { disabled: '' } });

    // An order that predates stamping has no owner on record: reassigning it expects `null`, then it is stamped manual.
    const legacyBody: Record<string, unknown> = { ...(await db.collection('orders').findOne({ _id: inB.order._id }))! };
    for (const key of ['_id', 'branchRouting', 'deliveryAssignment']) delete legacyBody[key];
    const legacyId = (await db.collection('orders').insertOne({ ...legacyBody, orderId: `legacy-${randomUUID()}`, assignmentHistory: [] })).insertedId;
    await assert.rejects(reassignDelivery(db, String(legacyId), { branchId: c, expectedBranchId: a, reason }, adminId), { code: 'IDEMPOTENCY_CONFLICT' });
    await reassignDelivery(db, String(legacyId), { branchId: c, expectedBranchId: null, reason }, adminId);
    assert.deepEqual([(await db.collection('orders').findOne({ _id: legacyId }))!.branchRouting.branchId, (await db.collection('orders').findOne({ _id: legacyId }))!.branchRouting.rule], [c, 'manual']);
    // Alerts follow the stamp, not the polygon assignment.
    await recordOrderAlert(db, (await db.collection('orders').findOne({ _id: inB.order._id }))!);
    assert.equal((await db.collection('staff_alerts').findOne({ entityId: String(inB.order._id), kind: 'order', resolved: false }))?.branchId, owner2(await db.collection('orders').findOne({ _id: inB.order._id })));

    // Nearest mode uses the pin; without one it falls back to the area rule.
    await saveOrderRouting(db, { ...(await readOrderRouting(db)), mode: 'nearest' }, adminId);
    const closest = await place(customer('Nonexistent locality', far));
    assert.deepEqual([closest.order.branchRouting.branchId, closest.order.branchRouting.rule], [b, 'nearest']);
    assert.ok(Number.isFinite(closest.order.branchRouting.distanceM));
    const noPin = await place(customer(areaA!.name));
    assert.deepEqual([noPin.order.branchRouting.branchId, noPin.order.branchRouting.rule], [a, 'area']);

    // Geo rules off: every active branch sees every order; one default owner; push goes to every branch.
    await saveOrderRouting(db, { ...(await readOrderRouting(db)), mode: 'all' }, adminId);
    const shared = await place(customer(areaA!.name, near));
    assert.deepEqual([shared.order.branchRouting.branchId, shared.order.branchRouting.rule], [c, 'all']);
    for (const user of [staffA, staffB, staffC]) assert.ok(ids(await retainedOrderList(db, {}, user)).includes(String(shared.order._id)));
    assert.ok(ids(await retainedOrderList(db, {}, staffB)).includes(String(inA.order._id)), 'switching to all shows branches existing orders too');
    assert.equal((await db.collection('users').find(await routingRecipients(db, shared.order)).toArray()).length, 4);
    // A paused branch loses the shared view but keeps its own orders.
    const paused = (await readOrderRouting(db)).branches.map(branch => branch.id === b ? { ...branch, enabled: false } : branch);
    await saveOrderRouting(db, { ...(await readOrderRouting(db)), branches: paused }, adminId);
    assert.ok(!ids(await retainedOrderList(db, {}, staffB)).includes(String(shared.order._id)));
    // With every login disabled the order still exists, is owned by nobody, and administrators receive it.
    await db.collection('users').updateMany({ role: 'user' }, { $set: { disabled: true } });
    const orphan = await place(customer(areaA!.name));
    assert.deepEqual([orphan.order.branchRouting.branchId, orphan.order.branchRouting.rule], [null, 'admin']);
    assert.ok(ids(await retainedOrderList(db, {}, admin)).includes(String(orphan.order._id)));
    assert.deepEqual((await db.collection('users').find(await routingRecipients(db, orphan.order)).toArray()).map(row => String(row._id)), [adminId]);
    await db.collection('users').updateMany({ role: 'user' }, { $unset: { disabled: '' } });

    // Free delivery circle: one centre and radius. Inside it the fee is zero (and the total shrinks by exactly that fee);
    // outside it, with no pin, or switched off, the normal fee applies. The quote at checkout and the stored order agree.
    const items = [{ productId, quantity: 1 }], dubai = (pin?: { latitude: number; longitude: number }) => ({ ...customer(areaB!.name, pin), emirate: 'Dubai' });
    const baseline = await service.quote({ customer: dubai(near), items });
    assert.ok(baseline.deliveryFeeMinor > 0, 'the test policy charges delivery');
    let circle = await deliverySettings(db);
    await saveZoneSettings(db, { active: false, revision: circle.revision, acceptOutside: false, freeRadius: { enabled: true, latitude: near.latitude, longitude: near.longitude, radiusKm: 5, label: 'City centre', emirate: 'Dubai' } }, adminId);
    const freeIn = await service.quote({ customer: dubai(near), items });
    assert.deepEqual([freeIn.deliveryFeeMinor, freeIn.totalMinor], [0, baseline.totalMinor - baseline.deliveryFeeMinor]);
    assert.equal((await service.quote({ customer: dubai(far), items })).deliveryFeeMinor, baseline.deliveryFeeMinor);
    assert.equal((await service.quote({ customer: dubai(), items })).deliveryFeeMinor, baseline.deliveryFeeMinor);
    assert.deepEqual(freeIn.deliveryWaiver?.rule, 'radius');
    const waived = (await place(dubai(near))).order.totals;
    assert.deepEqual([waived.deliveryFeeMinor, waived.deliveryWaiver?.rule], [0, 'radius'], 'the order keeps why delivery was free');
    // The pin comes from the browser: a pin inside the circle does not earn the offer for another emirate.
    assert.equal((await service.quote({ customer: { ...dubai(near), emirate: 'Sharjah' }, items })).deliveryFeeMinor, 2100);
    // Saving the other settings without mentioning the circle keeps it; turning it off restores the fee.
    circle = await deliverySettings(db);
    await saveZoneSettings(db, { active: false, revision: circle.revision, acceptOutside: false }, adminId);
    assert.equal((await service.quote({ customer: dubai(near), items })).deliveryFeeMinor, 0);
    circle = await deliverySettings(db);
    await saveZoneSettings(db, { active: false, revision: circle.revision, acceptOutside: false, freeRadius: { ...circle.freeRadius, enabled: false } }, adminId);
    assert.equal((await service.quote({ customer: dubai(near), items })).deliveryFeeMinor, baseline.deliveryFeeMinor);

    // Fee by place: a named Ras al-Khaimah area can carry its own fee; other places keep the emirate fee, and the free circle still wins.
    const policy = await readDeliveryPolicy(db), emirateFee = policy.delivery.find(rule => rule.emirate === 'Ras al-Khaimah')!.feeMinor;
    await saveDeliveryPolicy(db, { expectedVersion: policy.version, policy: { ...policy, areaFees: [{ areaId: areaA!.id, feeMinor: emirateFee + 777 }] } }, adminId);
    const rak = (city: string, pin?: { latitude: number; longitude: number }) => customer(city, pin);
    const priced = await place(rak(areaA!.name));
    assert.deepEqual([priced.order.totals.deliveryFeeMinor, priced.order.totals.deliveryRate], [emirateFee + 777, { source: 'area', areaId: areaA!.id }]);
    assert.equal((await service.quote({ customer: rak(areaB!.name), items })).deliveryFeeMinor, emirateFee);
    circle = await deliverySettings(db);
    await saveZoneSettings(db, { active: false, revision: circle.revision, acceptOutside: false, freeRadius: { enabled: true, latitude: near.latitude, longitude: near.longitude, radiusKm: 5, label: 'Centre', emirate: 'Ras al-Khaimah' } }, adminId);
    assert.equal((await service.quote({ customer: rak(areaA!.name, near), items })).deliveryFeeMinor, 0, 'inside the free range the place fee is waived');
    assert.equal((await service.quote({ customer: rak(areaA!.name, far), items })).deliveryFeeMinor, emirateFee + 777, 'outside the range in the same emirate the place fee applies');
    circle = await deliverySettings(db);
    await saveZoneSettings(db, { active: false, revision: circle.revision, acceptOutside: false, freeRadius: { ...circle.freeRadius, enabled: false } }, adminId);
    // Order search and queue counts never widen a staff member's scope.
    const orderNumber = String(priced.order.orderId), mobile = '0501234567';
    assert.deepEqual((await retainedOrderList(db, { q: orderNumber }, admin)).map(row => row.orderId), [orderNumber]);
    assert.ok((await retainedOrderList(db, { q: mobile }, admin)).length > 1);
    assert.deepEqual((await retainedOrderList(db, { q: 'zz' + orderNumber }, admin)), []);
    await assert.rejects(retainedOrderList(db, { branch: a }, staffA), { code: 'FORBIDDEN' });
    for (const row of await retainedOrderList(db, { branch: a }, admin)) assert.ok(row.routing.branchId === a || row.deliveryAssignment?.branchId === a);
    const adminCounts = await retainedOrderCounts(db, {}, admin), branchCounts = await retainedOrderCounts(db, {}, staffA);
    assert.ok(adminCounts.pending >= branchCounts.pending && adminCounts.pending > 0 && branchCounts.review === 0);
    await assert.rejects(retainedOrderCounts(db, { status: 'pending' }, admin), { code: 'INVALID_REQUEST' });

    // Outside-polygon acceptance is an explicit opt-in; default behaviour (rejection) is unchanged.
    const zone = { id: randomUUID(), revision: 0, name: 'Synthetic coverage', active: true, color: '#2563eb', priority: 100, branches: [{ branchId: a, priority: 10 }], deliveryFeeMinor: 500, minimumOrderMinor: 0, estimatedMinutes: 45, geometry: { type: 'Polygon' as const, coordinates: [[[55.9, 25.7], [56.0, 25.7], [56.0, 25.9], [55.9, 25.9], [55.9, 25.7]]] } };
    await saveOrderRouting(db, { ...(await readOrderRouting(db)), mode: 'area', branches: (await readOrderRouting(db)).branches.map(branch => ({ ...branch, enabled: true })) }, adminId);
    await saveZone(db, zone, adminId);
    let settings = await deliverySettings(db); await saveZoneSettings(db, { active: true, revision: settings.revision, acceptOutside: false }, adminId);
    await assert.rejects(service.quote({ customer: customer(areaB!.name, far), items: [{ productId, quantity: 1 }] }), { code: 'ADDRESS_NOT_SERVICEABLE' });
    const inside = await place(customer(areaB!.name, near));
    assert.deepEqual([inside.order.branchRouting.rule, inside.order.branchRouting.branchId, inside.order.deliveryAssignment.branchId], ['zone', a, a], 'zone owner and stamp never disagree');
    settings = await deliverySettings(db); await saveZoneSettings(db, { active: true, revision: settings.revision, acceptOutside: true }, adminId);
    assert.deepEqual(await coverageAt(db, far), { status: 'unchecked' });
    const outside = await place(customer(areaB!.name, far)), noPinOutside = await place(customer(areaB!.name));
    assert.equal(outside.order.deliveryAssignment, undefined);
    assert.deepEqual([outside.order.branchRouting.rule, outside.order.branchRouting.branchId], ['area', b]);
    assert.equal(noPinOutside.order.branchRouting.branchId, b);
    assert.equal(outside.order.totals.deliveryFeeMinor, (await place(customer(areaB!.name, far))).order.totals.deliveryFeeMinor, 'outside orders use the storewide fee');

    // Backfill: only polygon orders without a stamp, idempotent, and rollback removes only its own writes.
    await db.collection('orders').updateOne({ _id: inside.order._id }, { $unset: { branchRouting: '' } });
    const first = await backfillBranchRouting(db), second = await backfillBranchRouting(db);
    assert.deepEqual([first.changed, second.changed], [1, 0]);
    assert.equal((await db.collection('orders').findOne({ _id: inside.order._id }))!.branchRouting.branchId, a);
    assert.equal((await rollbackBranchRouting(db)).removed, 1);
    assert.equal((await db.collection('orders').findOne({ _id: inside.order._id }))!.branchRouting, undefined);
    assert.ok((await db.collection('orders').findOne({ _id: outside.order._id }))!.branchRouting, 'stamps made at checkout survive rollback');
  } finally { await db.dropDatabase(); await client.close(); }
});
