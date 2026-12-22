import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId, type Document } from 'mongodb';
import type { Staff } from '@almina/contracts';
import { readTaxIssuers, saveTaxIssuers, vatReceipt, receiptToken, receiptTokenOrder } from '../apps/api/src/modules/orders/vat-receipts';
import { branchOrderFilter } from '../apps/api/src/modules/orders/routing';
import { orderFilter } from '../apps/api/src/modules/orders/repository';
import { placedOnly } from '../apps/api/src/modules/orders/visibility';
import { customerOrderFilter } from '../apps/api/src/modules/growth/ownership';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');

// Synthetic registrations only: never a real TRN in tests.
const north = { legalName: 'Synthetic North Pharmacy LLC', address: 'Unit 1, Synthetic Street, Ras Al Khaimah', trn: '100000000000001' };
const south = { legalName: 'Synthetic South Pharmacy LLC', address: 'Unit 2, Synthetic Street, Ras Al Khaimah', trn: '100000000000002' };
const fallback = { legalName: 'Synthetic Holding Pharmacy LLC', address: 'Unit 3, Synthetic Street, Ras Al Khaimah', trn: '100000000000003' };

/** Lines as `quoteTotals` stores them: discounts are inside lineTotalMinor; exclusive lines add VAT to it. */
function order(overrides: Document = {}): Document {
  const inclusive = overrides.vatMode !== 'exclusive';
  const lines = inclusive
    ? [{ productId: 'p1', name: 'Synthetic cream', quantity: 2, taxRateBps: 500, taxMinor: 190, lineTotalMinor: 4000 },
      { productId: 'p2', name: 'Synthetic zero-rated item', quantity: 1, taxRateBps: 0, taxMinor: 0, lineTotalMinor: 1250 }]
    : [{ productId: 'p1', name: 'Synthetic cream', quantity: 2, taxRateBps: 500, taxMinor: 200, lineTotalMinor: 4200 },
      { productId: 'p2', name: 'Synthetic zero-rated item', quantity: 1, taxRateBps: 0, taxMinor: 0, lineTotalMinor: 1250 }];
  const taxMinor = lines.reduce((sum, line) => sum + line.taxMinor, 0), linesTotal = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
  const { vatMode: _mode, ...rest } = overrides; void _mode;
  return { _id: new ObjectId(), schemaVersion: 2, orderId: 'OD' + Math.floor(Math.random() * 1e9), status: 'dispatched', billno: 'POS-1001', createdAt: new Date('2026-12-01T08:00:00Z'),
    customer: { name: 'Synthetic Shopper', email: 'receipt@example.invalid', payment: 'cash', address: 'Villa 9', city: 'Al Hamra', emirate: 'Ras Al Khaimah' }, customerEmailKey: 'receipt@example.invalid',
    totals: { vatMode: inclusive ? 'inclusive' : 'exclusive', lines, taxMinor, deliveryFeeMinor: 1000, discountMinor: 0, totalMinor: linesTotal + 1000 }, ...rest };
}

test('VAT receipts: issuer per branch, frozen snapshot, exact amounts and scoped access', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('receipts_' + randomUUID().replaceAll('-', ''));
  const previous = process.env.CUSTOMER_AUTH_SECRET;
  process.env.CUSTOMER_AUTH_SECRET = 'synthetic-customer-secret-at-least-32-characters';
  const northId = randomUUID(), southId = randomUUID(), admin = new ObjectId(), northStaff = new ObjectId(), southStaff = new ObjectId();
  try {
    await db.collection<Document & { _id: string }>('growth_settings').insertOne({ _id: 'order-routing', revision: 0, active: false, fallbackBranchId: null,
      branches: [{ id: northId, name: 'Synthetic North', enabled: true, areaIds: [] }, { id: southId, name: 'Synthetic South', enabled: true, areaIds: [] }] });
    await db.collection('users').insertMany([{ _id: admin, role: 'admin' }, { _id: northStaff, role: 'user', branchId: northId }, { _id: southStaff, role: 'user', branchId: southId }]);

    await t.test('issuer details are admin-validated, revisioned and limited to known branches', async () => {
      assert.deepEqual(await readTaxIssuers(db), { revision: 0, defaultIssuer: null, branches: [] });
      await assert.rejects(saveTaxIssuers(db, { revision: 0, defaultIssuer: null, branches: [{ ...north, trn: '12345', branchId: northId }] }, String(admin)), { code: 'INVALID_REQUEST' });
      await assert.rejects(saveTaxIssuers(db, { revision: 0, defaultIssuer: null, branches: [{ ...north, branchId: randomUUID() }] }, String(admin)), { code: 'INVALID_REQUEST' });
      await assert.rejects(saveTaxIssuers(db, { revision: 0, defaultIssuer: null, branches: [{ ...north, branchId: northId }, { ...south, branchId: northId }] }, String(admin)), { code: 'INVALID_REQUEST' });
      const saved = await saveTaxIssuers(db, { revision: 0, defaultIssuer: null, branches: [{ ...north, branchId: northId }] }, String(admin));
      assert.equal(saved.revision, 1);
      await assert.rejects(saveTaxIssuers(db, { revision: 0, defaultIssuer: fallback, branches: [] }, String(admin)), { code: 'IDEMPOTENCY_CONFLICT' });
    });

    await t.test('inclusive amounts are copied from the order and add up to what was charged', async () => {
      const row = order({ statusHistory: [{ status: 'dispatched', at: new Date('2026-12-02T10:00:00Z'), actorId: northStaff }] });
      await db.collection('orders').insertOne(row);
      const receipt = await vatReceipt(db, { _id: row._id });
      assert.equal(receipt.issuer.trn, north.trn); assert.equal(receipt.taxInvoiceNumber, 'POS-1001');
      assert.deepEqual(receipt.lines.map(line => [line.netMinor, line.taxMinor, line.grossMinor]), [[3810, 190, 4000], [1250, 0, 1250]]);
      assert.equal(receipt.taxMinor, 190); assert.equal(receipt.netMinor + receipt.taxMinor + receipt.deliveryFeeMinor, receipt.totalMinor);
      assert.equal(receipt.totalMinor, 6250); assert.equal(receipt.dispatchedAt, '2026-12-02T10:00:00.000Z');
      // A row without stored unit prices (older shape) still renders: the fields are left out, never derived.
      assert.equal(receipt.lines[0]!.unitPriceMinor, undefined); assert.equal(receipt.discountMinor, undefined); assert.equal(receipt.suppliedAt, undefined);
    });

    await t.test('unit price and discount are the stored ones, and reconcile with the charged total in both VAT modes', async () => {
      for (const vatMode of ['inclusive', 'exclusive'] as const) {
        const row = order({ vatMode, branchRouting: { branchId: northId } });
        Object.assign(row.totals.lines[0], { unitPriceMinor: 2250, discountMinor: 500 });
        Object.assign(row.totals.lines[1], { unitPriceMinor: 1250, discountMinor: 0 });
        await db.collection('orders').insertOne(row);
        const receipt = await vatReceipt(db, { _id: row._id });
        assert.equal(receipt.discountMinor, 500);
        for (const line of receipt.lines) assert.equal(line.unitPriceMinor! * line.quantity - line.discountMinor!, vatMode === 'inclusive' ? line.grossMinor : line.netMinor);
      }
    });

    await t.test('an order paid online before dispatch shows that earlier date of supply', async () => {
      const row = order({ branchRouting: { branchId: northId }, payment: { provider: 'stripe', state: 'paid', paidAt: new Date('2026-12-01T09:00:00Z') },
        statusHistory: [{ status: 'dispatched', at: new Date('2026-12-02T10:00:00Z') }] });
      await db.collection('orders').insertOne(row);
      const receipt = await vatReceipt(db, { _id: row._id });
      assert.equal(receipt.suppliedAt, '2026-12-01T09:00:00.000Z'); assert.equal(receipt.dispatchedAt, '2026-12-02T10:00:00.000Z');
    });

    await t.test('exclusive amounts: net is the charged price, VAT on top, same total', async () => {
      const row = order({ vatMode: 'exclusive', branchRouting: { branchId: northId } });
      await db.collection('orders').insertOne(row);
      const receipt = await vatReceipt(db, { _id: row._id });
      assert.equal(receipt.vatMode, 'exclusive');
      assert.deepEqual(receipt.lines.map(line => [line.netMinor, line.taxMinor, line.grossMinor]), [[4000, 200, 4200], [1250, 0, 1250]]);
      assert.equal(receipt.totalMinor, 6450);
    });

    await t.test('a branch without details never borrows another registration; the default fills in once set', async () => {
      const row = order({ statusHistory: [{ status: 'dispatched', at: new Date(), actorId: southStaff }] });
      await db.collection('orders').insertOne(row);
      await assert.rejects(vatReceipt(db, { _id: row._id }), { code: 'RECEIPT_DETAILS_MISSING' });
      assert.equal(await db.collection('vat_receipts').countDocuments({ _id: row._id }), 0);
      await saveTaxIssuers(db, { revision: 1, defaultIssuer: fallback, branches: [{ ...north, branchId: northId }] }, String(admin));
      assert.equal((await vatReceipt(db, { _id: row._id })).issuer.trn, fallback.trn);
    });

    await t.test('the dispatching staff member decides the branch, ahead of the routed branch', async () => {
      await saveTaxIssuers(db, { revision: 2, defaultIssuer: fallback, branches: [{ ...north, branchId: northId }, { ...south, branchId: southId }] }, String(admin));
      const row = order({ branchRouting: { branchId: northId }, statusHistory: [{ status: 'dispatched', at: new Date(), actorId: southStaff }] });
      await db.collection('orders').insertOne(row);
      assert.equal((await vatReceipt(db, { _id: row._id })).issuer.trn, south.trn);
    });

    await t.test('the issuer is frozen at first issue: later edits never change a receipt already given out', async () => {
      const row = order({ branchRouting: { branchId: northId } });
      await db.collection('orders').insertOne(row);
      assert.equal((await vatReceipt(db, { _id: row._id })).issuer.legalName, north.legalName);
      await saveTaxIssuers(db, { revision: 3, defaultIssuer: fallback, branches: [{ ...north, legalName: 'Synthetic Renamed LLC', branchId: northId }, { ...south, branchId: southId }] }, String(admin));
      assert.equal((await vatReceipt(db, { _id: row._id })).issuer.legalName, north.legalName);
    });

    await t.test('no receipt before dispatch, after cancellation or refund, or without a till bill', async () => {
      for (const changes of [{ status: 'pending' }, { status: 'packed' }, { status: 'cancelled' }, { status: 'refunded' }, { billno: '' }]) {
        const row = order({ branchRouting: { branchId: northId }, ...changes });
        await db.collection('orders').insertOne(row);
        await assert.rejects(vatReceipt(db, { _id: row._id }), { code: 'RECEIPT_NOT_READY' }, JSON.stringify(changes));
      }
    });

    await t.test('totals that do not add up are refused instead of printed', async () => {
      const row = order({ branchRouting: { branchId: northId } });
      row.totals.totalMinor += 1;
      await db.collection('orders').insertOne(row);
      await assert.rejects(vatReceipt(db, { _id: row._id }), { code: 'SERVICE_UNAVAILABLE' });
    });

    await t.test('wholesale receipts name the buyer and its TRN', async () => {
      const row = order({ branchRouting: { branchId: northId }, channel: 'wholesale', wholesale: { businessName: 'Synthetic Clinic LLC', taxRegistrationNumber: '100000000000009' } });
      await db.collection('orders').insertOne(row);
      const receipt = await vatReceipt(db, { _id: row._id });
      assert.equal(receipt.customer.businessName, 'Synthetic Clinic LLC'); assert.equal(receipt.customer.trn, '100000000000009');
    });

    await t.test('access: a shopper reads only their own orders; staff only their branch; unpaid card orders never', async () => {
      const row = order({ branchRouting: { branchId: northId }, orderId: 'OD777001' });
      await db.collection('orders').insertOne(row);
      assert.equal((await vatReceipt(db, placedOnly({ ...customerOrderFilter('RECEIPT@example.invalid'), orderId: 'OD777001' }))).orderId, 'OD777001');
      await assert.rejects(vatReceipt(db, placedOnly({ ...customerOrderFilter('someone-else@example.invalid'), orderId: 'OD777001' })), { code: 'NOT_FOUND' });
      const scoped = async (staff: Staff) => placedOnly({ ...await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff)), _id: row._id });
      const staff = (id: ObjectId, branchId: string): Staff => ({ id: String(id), role: 'user', branchId, cities: [] } as unknown as Staff);
      assert.equal((await vatReceipt(db, await scoped(staff(northStaff, northId)))).orderId, 'OD777001');
      await assert.rejects(vatReceipt(db, await scoped(staff(southStaff, southId))), { code: 'NOT_FOUND' });
      const unpaid = order({ branchRouting: { branchId: northId }, payment: { provider: 'stripe', state: 'pending' } });
      await db.collection('orders').insertOne(unpaid);
      await assert.rejects(vatReceipt(db, placedOnly({ _id: unpaid._id })), { code: 'NOT_FOUND' });
    });

    await t.test('a removed branch never blocks saving the others; its stale row is dropped', async () => {
      const current = await readTaxIssuers(db);
      await db.collection<Document & { _id: string }>('growth_settings').updateOne({ _id: 'order-routing' }, { $pull: { branches: { id: southId } } } as never);
      const saved = await saveTaxIssuers(db, current, String(admin));
      assert.deepEqual(saved.branches.map(branch => branch.branchId), [northId]);
      await db.collection<Document & { _id: string }>('growth_settings').updateOne({ _id: 'order-routing' }, { $push: { branches: { id: southId, name: 'Synthetic South', enabled: true, areaIds: [] } } } as never);
    });

    await t.test('guest links are keyed to one order and cannot be altered', async () => {
      const id = new ObjectId(), token = receiptToken(String(id))!;
      assert.match(token, /^[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/);
      assert.equal(String(receiptTokenOrder(token)), String(id));
      const other = String(new ObjectId());
      assert.equal(receiptTokenOrder(other + token.slice(24)), null);
      assert.equal(receiptTokenOrder(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')), null);
      process.env.CUSTOMER_AUTH_SECRET = 'a-different-synthetic-secret-of-32-characters';
      assert.equal(receiptTokenOrder(token), null);
    });
  } finally {
    if (previous === undefined) delete process.env.CUSTOMER_AUTH_SECRET; else process.env.CUSTOMER_AUTH_SECRET = previous;
    await db.dropDatabase(); await client.close();
  }
});
