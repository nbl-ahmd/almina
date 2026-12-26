import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { customerTermsVersion, marketingConsentVersion } from '@almina/contracts';
import { requestEmailCode, verifyEmailCode, saveCustomerProfile, saveCustomerPreferences, customerIdentity } from '../apps/api/src/modules/growth/customers';
import { withdrawWhatsappByAddress, whatsappAudience, applyCheckoutConsent } from '../apps/api/src/modules/growth/consent';
import { sendWhatsapp } from '../apps/api/src/modules/notifications/whatsapp-outbound';
import { unsubscribeMarketing } from '../apps/api/src/modules/marketing/repository';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

test('shopper consent: terms stamp, opt-in ledger, number binding and re-opt-in', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('consent_' + randomUUID().replaceAll('-', ''));
  const previous = process.env.CUSTOMER_AUTH_SECRET;
  process.env.CUSTOMER_AUTH_SECRET = 'synthetic-customer-secret-at-least-32-characters';
  async function signIn(email: string) {
    let code = '';
    const challenge = await requestEmailCode(db, { email }, async (_email, value) => { code = value; });
    // The request body the web sends today: no consent fields, so an older web build keeps working.
    return verifyEmailCode(db, { ...challenge, code });
  }
  try {
    await db.collection('customers').createIndex({ emailHash: 1 }, { unique: true });
    let login!: Awaited<ReturnType<typeof signIn>>;
    let customerId!: ObjectId;

    await t.test('first sign-in stamps the current terms once, with both opt-ins off', async () => {
      login = await signIn('consent@example.invalid'); customerId = new ObjectId(login.customer.id);
      const row = await db.collection('customers').findOne({ _id: customerId });
      assert.equal(row!.termsVersion, customerTermsVersion); assert.ok(row!.termsAcceptedAt instanceof Date);
      assert.equal(row!.marketingEmail, false); assert.equal(row!.marketingWhatsapp, false);
      await signIn('consent@example.invalid');
      assert.equal(await db.collection('customer_consents').countDocuments({ customerId, subject: 'terms' }), 1);
    });

    await t.test('an account holding an older terms version is re-stamped on its next sign-in', async () => {
      await db.collection('customers').updateOne({ _id: customerId }, { $set: { termsVersion: 'terms-old' } });
      await signIn('consent@example.invalid');
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.termsVersion, customerTermsVersion);
      assert.equal(await db.collection('customer_consents').countDocuments({ customerId, subject: 'terms' }), 2);
    });

    await t.test('WhatsApp consent needs a mobile, and binds to it at sign-up', async () => {
      await assert.rejects(saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: true }), { code: 'INVALID_REQUEST' });
      await saveCustomerProfile(db, login.customer.id, { name: 'Synthetic Shopper', mobile: '050 123 4567'.replaceAll(' ', '') });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
      const row = await db.collection('customers').findOne({ _id: customerId });
      assert.equal(row!.marketingWhatsappMobile, '971501234567'); assert.equal(row!.consentVersion, marketingConsentVersion);
      const ledger = await db.collection('customer_consents').find({ customerId, subject: { $in: ['email', 'whatsapp'] } }).toArray();
      assert.deepEqual(ledger.map(entry => [entry.subject, entry.granted, entry.source]).sort(), [['email', true, 'signup'], ['whatsapp', true, 'signup']]);
      assert.equal(ledger.find(entry => entry.subject === 'whatsapp')!.address, '971501234567');
      assert.deepEqual((await whatsappAudience(db)).map(row => row.mobile), ['971501234567']);
      const identity = await customerIdentity(db, login.token);
      assert.equal(identity.marketingEmail, true); assert.equal(identity.marketingWhatsapp, true);
    });

    await t.test('saving the same choices writes no new ledger entries; later changes are account changes', async () => {
      const before = await db.collection('customer_consents').countDocuments({ customerId });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
      assert.equal(await db.collection('customer_consents').countDocuments({ customerId }), before);
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: true });
      const latest = await db.collection('customer_consents').find({ customerId }).sort({ _id: -1 }).limit(1).next();
      assert.deepEqual([latest!.subject, latest!.granted, latest!.source], ['email', false, 'account']);
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
    });

    await t.test('the same number in another format keeps WhatsApp consent; a new number revokes it', async () => {
      await saveCustomerProfile(db, login.customer.id, { name: 'Synthetic Shopper', mobile: '+971501234567' });
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.marketingWhatsapp, true);
      await saveCustomerProfile(db, login.customer.id, { name: 'Synthetic Shopper', mobile: '0559876543' });
      const row = await db.collection('customers').findOne({ _id: customerId });
      assert.equal(row!.marketingWhatsapp, false); assert.equal(row!.marketingWhatsappMobile, undefined);
      assert.equal(row!.marketingEmail, true, 'email consent does not follow the mobile');
      const latest = await db.collection('customer_consents').find({ customerId }).sort({ _id: -1 }).limit(1).next();
      assert.deepEqual([latest!.subject, latest!.granted, latest!.source, latest!.address], ['whatsapp', false, 'mobile-changed', '971501234567']);
      assert.deepEqual(await whatsappAudience(db), []);
    });

    await t.test('a separate WhatsApp number is what consent binds to, and can be cleared again', async () => {
      const profile = { name: 'Synthetic Shopper', mobile: '0559876543' };
      assert.deepEqual(await saveCustomerProfile(db, login.customer.id, { ...profile, whatsapp: '+91 98765 43210' }), { name: 'Synthetic Shopper', mobile: '+971559876543', whatsapp: '+919876543210' });
      assert.equal((await customerIdentity(db, login.token)).whatsapp, '+919876543210');
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.marketingWhatsappMobile, '919876543210');
      // Changing only the phone leaves consent on the WhatsApp number.
      await saveCustomerProfile(db, login.customer.id, { ...profile, mobile: '0551112222', whatsapp: '+919876543210' });
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.marketingWhatsapp, true);
      // Back to "same as phone": the field is removed and the new WhatsApp number has agreed to nothing.
      await saveCustomerProfile(db, login.customer.id, profile);
      const row = await db.collection('customers').findOne({ _id: customerId });
      assert.equal('whatsapp' in row!, false); assert.equal(row!.marketingWhatsapp, false);
      assert.equal('whatsapp' in await customerIdentity(db, login.token), false);
    });

    await t.test('saving one channel leaves the other, and the number it was agreed for, alone', async () => {
      const read = () => db.collection('customers').findOne({ _id: customerId });
      await db.collection('customers').updateOne({ _id: customerId }, { $set: { marketingEmail: false, marketingWhatsapp: true, marketingWhatsappMobile: '971501110000' } });
      const before = await db.collection('customer_consents').countDocuments({ customerId });
      assert.deepEqual(await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true }), { marketingEmail: true, marketingWhatsapp: true });
      const row = await read();
      assert.equal(row!.marketingEmail, true); assert.equal(row!.marketingWhatsappMobile, '971501110000');
      assert.equal(await db.collection('customer_consents').countDocuments({ customerId }), before + 1);
      const contacts = db.collection<{ _id: string; active: boolean }>('marketing_contacts'), id = String(row!.emailHash);
      await contacts.updateOne({ _id: id }, { $set: { active: true } }, { upsert: true });
      await saveCustomerPreferences(db, login.customer.id, { marketingWhatsapp: false });
      assert.equal((await contacts.findOne({ _id: id }))!.active, true); assert.equal((await read())!.marketingEmail, true);
      await contacts.deleteOne({ _id: id });
      await assert.rejects(saveCustomerPreferences(db, login.customer.id, {}), { code: 'INVALID_REQUEST' });
    });

    await t.test('a WhatsApp stop reply withdraws consent for that number only', async () => {
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
      await withdrawWhatsappByAddress(db, '971500000000');
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.marketingWhatsapp, true);
      await withdrawWhatsappByAddress(db, '971559876543');
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.marketingWhatsapp, false);
      const latest = await db.collection('customer_consents').find({ customerId }).sort({ _id: -1 }).limit(1).next();
      assert.equal(latest!.source, 'whatsapp-reply');
    });

    await t.test('a number whose latest WhatsApp decision is a withdrawal cannot get a promotion, whatever list it came from', async () => {
      let sends = 0; const send = async () => { sends++; return { providerId: 'synthetic-provider' }; };
      const actor = String(new ObjectId()), template = (recipient: string) => ({ recipient, template: 'approved', link: 'https://example.com/synthetic.jpeg' });
      // 971559876543 withdrew by stop reply above; 971501234567 lost consent when the mobile changed.
      for (const recipient of ['+971559876543', '971501234567'])
        await assert.rejects(sendWhatsapp(db, template(recipient), 'template', actor, randomUUID(), send), { status: 403 });
      assert.equal(sends, 0);
      // Choosing WhatsApp again in settings makes the latest decision a grant, so sends resume.
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
      await sendWhatsapp(db, template('+971559876543'), 'template', actor, randomUUID(), send);
      assert.equal(sends, 1);
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: false });
      await assert.rejects(sendWhatsapp(db, template('0559876543'), 'template', actor, randomUUID(), send), { status: 403 });
    });

    await t.test('checkout opt-ins: a guest joins the lists, a signed-in shopper updates the account, withdrawals win', async () => {
      await applyCheckoutConsent(db, { orderId: 'OD1', name: 'Guest Shopper', email: ' Guest@Example.invalid ', mobile: '0521112222', consent: { email: true, whatsapp: true } });
      assert.equal((await db.collection('marketing_contacts').findOne({ email: 'guest@example.invalid' }))!.active, true);
      let audience = await whatsappAudience(db);
      assert.deepEqual(audience.filter(row => row.source === 'checkout').map(row => row.mobile), ['971521112222']);
      // A stop reply withdraws the guest number too, and it leaves the export.
      await withdrawWhatsappByAddress(db, '971521112222');
      assert.equal((await db.collection<{ _id: string; active: boolean }>('whatsapp_contacts').findOne({ _id: '971521112222' }))!.active, false);
      audience = await whatsappAudience(db);
      assert.equal(audience.some(row => row.mobile === '971521112222'), false);
      // Ticking again at the next order is a fresh, recorded grant.
      await applyCheckoutConsent(db, { orderId: 'OD2', name: 'Guest Shopper', email: 'guest@example.invalid', mobile: '+971521112222', consent: { email: false, whatsapp: true } });
      assert.equal((await whatsappAudience(db)).some(row => row.mobile === '971521112222'), true);
      // Signed in: the account is updated and WhatsApp binds to the number on the order.
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: false });
      await applyCheckoutConsent(db, { orderId: 'OD3', customerId: login.customer.id, name: 'Synthetic Shopper', email: 'consent@example.invalid', mobile: '0531234567', consent: { email: false, whatsapp: true } });
      const row = await db.collection('customers').findOne({ _id: customerId });
      assert.equal(row!.marketingWhatsapp, true); assert.equal(row!.marketingWhatsappMobile, '971531234567'); assert.equal(row!.marketingEmail, false);
      const latest = await db.collection('customer_consents').find({ customerId }).sort({ _id: -1 }).limit(1).next();
      assert.deepEqual([latest!.subject, latest!.source, latest!.orderId], ['whatsapp', 'checkout', 'OD3']);
      // The account's address also sits on the guest Contacts list (an earlier checkout opt-in); turning email off removes it there too.
      await applyCheckoutConsent(db, { orderId: 'OD4', name: 'Synthetic Shopper', email: 'consent@example.invalid', mobile: '0531234567', consent: { email: true, whatsapp: false } });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: true });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: false });
      assert.equal((await db.collection('marketing_contacts').findOne({ email: 'consent@example.invalid' }))!.active, false);
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: false });
      assert.equal((await whatsappAudience(db)).some(row => row.mobile === '971531234567'), false);
    });

    await t.test('re-opting in lifts the shopper’s own unsubscribe but never a bounce or complaint', async () => {
      const emailHash = hash('consent@example.invalid'), token = 'u'.repeat(43);
      await db.collection<{ _id: string }>('marketing_unsubscribes').insertOne({ _id: hash(token), emailHash } as never);
      await unsubscribeMarketing(db, token);
      assert.equal((await db.collection('customers').findOne({ _id: customerId }))!.marketingEmail, false);
      const latest = await db.collection('customer_consents').find({ customerId }).sort({ _id: -1 }).limit(1).next();
      assert.deepEqual([latest!.subject, latest!.granted, latest!.source], ['email', false, 'email-unsubscribe']);
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: false });
      assert.equal(await db.collection<{ _id: string }>('email_suppressions').countDocuments({ _id: emailHash }), 0);

      await db.collection<{ _id: string }>('email_suppressions').updateOne({ _id: emailHash }, { $set: { hardBounce: true, unsubscribedAt: new Date() } }, { upsert: true });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: false });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: false });
      assert.equal(await db.collection<{ _id: string }>('email_suppressions').countDocuments({ _id: emailHash }), 1, 'a bounce stays suppressed');
      await db.collection<{ _id: string }>('email_suppressions').updateOne({ _id: emailHash }, { $set: { hardBounce: false, complaint: true } });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: false });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: false });
      assert.equal(await db.collection<{ _id: string }>('email_suppressions').countDocuments({ _id: emailHash }), 1, 'a complaint stays suppressed');
      // An older complaint row (no complaint flag) that later gets an unsubscribe never becomes liftable.
      await db.collection<{ _id: string }>('email_suppressions').replaceOne({ _id: emailHash }, { marketingBlocked: true, updatedAt: new Date() });
      await unsubscribeMarketing(db, token);
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: false, marketingWhatsapp: false });
      await saveCustomerPreferences(db, login.customer.id, { marketingEmail: true, marketingWhatsapp: false });
      assert.equal(await db.collection<{ _id: string }>('email_suppressions').countDocuments({ _id: emailHash }), 1, 'an old complaint stays suppressed');
    });
  } finally {
    if (previous === undefined) delete process.env.CUSTOMER_AUTH_SECRET; else process.env.CUSTOMER_AUTH_SECRET = previous;
    await db.dropDatabase(); await client.close();
  }
});
