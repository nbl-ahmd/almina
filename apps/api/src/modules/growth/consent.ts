import { createHash } from 'node:crypto';
import { ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { z } from 'zod';
import { customerTermsVersion, marketingConsentVersion, whatsappAddress, type ConsentSource, type ConsentSubject } from '@almina/contracts';
import { HttpError } from '../../errors.js';

/** Append-only evidence of every consent decision: what was agreed or withdrawn, through which screen, under which wording
 *  version, and for WhatsApp the number it applies to. The booleans on `customers` stay the fast read path; this proves them. */
/** `customerId` for an account; a guest who opted in at checkout is identified by `emailHash` (email) or `address` (WhatsApp)
 *  and the `orderId` that carried the choice. */
export type ConsentEntry = { customerId?: ObjectId; emailHash?: string; orderId?: string; subject: ConsentSubject; granted: boolean; source: ConsentSource; version: string; at: Date; address?: string };
export async function recordConsent(db: Db, entries: ConsentEntry[], session?: ClientSession) {
  if (entries.length) await db.collection('customer_consents').insertMany(entries, session ? { session } : {});
}

/** The sign-in screen shows "By continuing, you agree to the Terms and Privacy Notice" beside every continue button.
 *  Stamp the current version on first sign-in and whenever the stored version is older. */
export async function stampTermsAcceptance(db: Db, customerId: ObjectId, now = new Date()) {
  const result = await db.collection('customers').updateOne({ _id: customerId, termsVersion: { $ne: customerTermsVersion } },
    { $set: { termsVersion: customerTermsVersion, termsAcceptedAt: now } });
  if (result.modifiedCount) await recordConsent(db, [{ customerId, subject: 'terms', granted: true, source: 'signin', version: customerTermsVersion, at: now }]);
}

const preferencesSchema = z.object({ marketingEmail: z.boolean().optional(), marketingWhatsapp: z.boolean().optional() }).strict()
  .refine(value => value.marketingEmail !== undefined || value.marketingWhatsapp !== undefined);
const signupWindowMs = 24 * 3600000;
const emailHash = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

/** Saves the opt-ins it is given; a channel left out is not touched, neither granted, withdrawn nor bound to another number. Only changed channels are re-stamped and logged. The first choice within a day of account creation is
 *  logged as `signup`, because that is the welcome form; later changes come from account settings. WhatsApp consent is bound
 *  to the account's mobile at the moment it is given. */
export async function saveCustomerPreferences(db: Db, id: string, raw: unknown, now = new Date()) {
  const input = preferencesSchema.safeParse(raw);
  if (!input.success) throw new HttpError(400, 'INVALID_REQUEST');
  const customerId = new ObjectId(id), customers = db.collection('customers');
  const current = await customers.findOne({ _id: customerId, disabled: { $ne: true } }, { projection: { email: 1, mobile: 1, whatsapp: 1, createdAt: 1, consentUpdatedAt: 1, marketingEmail: 1, marketingWhatsapp: 1 }, maxTimeMS: 3000 });
  if (!current) throw new HttpError(401, 'UNAUTHORIZED');
  const number = typeof current.whatsapp === 'string' ? current.whatsapp : current.mobile;
  const address = typeof number === 'string' ? whatsappAddress(number) : null;
  if (input.data.marketingWhatsapp && !address) throw new HttpError(400, 'INVALID_REQUEST');
  const source: ConsentSource = !current.consentUpdatedAt && current.createdAt instanceof Date && now.getTime() - current.createdAt.getTime() < signupWindowMs ? 'signup' : 'account';
  const set: Document = { ...input.data, consentUpdatedAt: now, consentVersion: marketingConsentVersion };
  const entries: ConsentEntry[] = [];
  if (input.data.marketingEmail !== undefined && input.data.marketingEmail !== (current.marketingEmail === true)) {
    set.marketingEmailUpdatedAt = now;
    entries.push({ customerId, subject: 'email', granted: input.data.marketingEmail, source, version: marketingConsentVersion, at: now });
  }
  if (input.data.marketingWhatsapp !== undefined && input.data.marketingWhatsapp !== (current.marketingWhatsapp === true)) {
    set.marketingWhatsappUpdatedAt = now;
    entries.push({ customerId, subject: 'whatsapp', granted: input.data.marketingWhatsapp, source, version: marketingConsentVersion, at: now, ...(address ? { address } : {}) });
  }
  if (input.data.marketingWhatsapp) set.marketingWhatsappMobile = address;
  await customers.updateOne({ _id: customerId }, { $set: set });
  await recordConsent(db, entries);
  // Withdrawing email in settings also takes the address off the guest "Contacts" list (checkout or imported opt-ins),
  // so one "no" covers every list holding that address.
  if (input.data.marketingEmail === false && typeof current.email === 'string')
    await db.collection<Document & { _id: string }>('marketing_contacts').updateOne({ _id: emailHash(current.email), active: true }, { $set: { active: false, unsubscribedAt: now } });
  // An explicit new opt-in lifts the shopper's own earlier unsubscribe, never a bounce or a spam complaint.
  if (entries.some(entry => entry.subject === 'email' && entry.granted) && typeof current.email === 'string')
    await db.collection<Document & { _id: string }>('email_suppressions').deleteOne({ _id: emailHash(current.email), unsubscribedAt: { $exists: true }, hardBounce: { $ne: true }, complaint: { $ne: true } });
  return { marketingEmail: input.data.marketingEmail ?? current.marketingEmail === true, marketingWhatsapp: input.data.marketingWhatsapp ?? current.marketingWhatsapp === true };
}

/** Opt-ins ticked when an order is placed. Grants only, applied after the order commits and outside its transaction, so a
 *  failure here never affects the order. Every grant is tied to a real order, so nobody can subscribe an address through a
 *  bare request. A signed-in shopper's account is updated (WhatsApp binds to the number on the order); a guest's email joins
 *  the consented contacts list and their number joins `whatsapp_contacts`. Re-opting in lifts only their own unsubscribe. */
export async function applyCheckoutConsent(db: Db, input: { orderId: string; customerId?: string | undefined; name: string; email: string; mobile: string; consent: { email: boolean; whatsapp: boolean } }, now = new Date()) {
  const address = input.consent.whatsapp ? whatsappAddress(input.mobile) : null;
  const wantsEmail = input.consent.email, wantsWhatsapp = !!address;
  if (!wantsEmail && !wantsWhatsapp) return;
  const base = { source: 'checkout' as const, version: marketingConsentVersion, at: now, orderId: input.orderId };
  const entries: ConsentEntry[] = [];
  let liftEmail: string | undefined;
  if (input.customerId && ObjectId.isValid(input.customerId)) {
    const customerId = new ObjectId(input.customerId), customers = db.collection('customers');
    const current = await customers.findOne({ _id: customerId, disabled: { $ne: true } }, { projection: { email: 1, marketingEmail: 1, marketingWhatsapp: 1, marketingWhatsappMobile: 1 }, maxTimeMS: 3000 });
    if (!current) return;
    const set: Document = {};
    if (wantsEmail && current.marketingEmail !== true) { Object.assign(set, { marketingEmail: true, marketingEmailUpdatedAt: now }); entries.push({ ...base, customerId, subject: 'email', granted: true }); liftEmail = typeof current.email === 'string' ? current.email : undefined; }
    if (wantsWhatsapp && !(current.marketingWhatsapp === true && current.marketingWhatsappMobile === address)) { Object.assign(set, { marketingWhatsapp: true, marketingWhatsappMobile: address, marketingWhatsappUpdatedAt: now }); entries.push({ ...base, customerId, subject: 'whatsapp', granted: true, address: address! }); }
    if (Object.keys(set).length) await customers.updateOne({ _id: customerId }, { $set: { ...set, consentUpdatedAt: now, consentVersion: marketingConsentVersion } });
  } else {
    if (wantsEmail) {
      const email = input.email.trim().toLowerCase(), id = emailHash(email);
      const contacts = db.collection<Document & { _id: string }>('marketing_contacts');
      const existing = await contacts.findOne({ _id: id }, { projection: { active: 1 }, maxTimeMS: 3000 });
      if (existing?.active !== true) {
        await contacts.updateOne({ _id: id }, { $set: { email, name: input.name.slice(0, 120), list: 'checkout', consentSource: `Ticked the email offers box when placing order ${input.orderId}`, consentAt: now.toISOString(), active: true, actor: 'checkout', updatedAt: now }, $setOnInsert: { createdAt: now }, $unset: { unsubscribedAt: '' } }, { upsert: true });
        entries.push({ ...base, emailHash: id, subject: 'email', granted: true }); liftEmail = email;
      }
    }
    if (wantsWhatsapp) {
      const contacts = db.collection<Document & { _id: string }>('whatsapp_contacts');
      const existing = await contacts.findOne({ _id: address! }, { projection: { active: 1 }, maxTimeMS: 3000 });
      if (existing?.active !== true || await whatsappWithdrawn(db, address!)) {
        await contacts.updateOne({ _id: address! }, { $set: { name: input.name.slice(0, 120), active: true, consentAt: now, source: 'checkout', orderId: input.orderId, version: marketingConsentVersion }, $setOnInsert: { createdAt: now } }, { upsert: true });
        entries.push({ ...base, subject: 'whatsapp', granted: true, address: address! });
      }
    }
  }
  await recordConsent(db, entries);
  if (liftEmail) await db.collection<Document & { _id: string }>('email_suppressions').deleteOne({ _id: emailHash(liftEmail), unsubscribedAt: { $exists: true }, hardBounce: { $ne: true }, complaint: { $ne: true } });
}

/** WhatsApp consent belongs to a number. When the account's mobile changes, the new number has agreed to nothing. */
export async function revokeWhatsappOnMobileChange(db: Db, customerId: ObjectId, mobile: string, now = new Date()) {
  const address = whatsappAddress(mobile);
  const changed = await db.collection('customers').findOneAndUpdate(
    { _id: customerId, marketingWhatsapp: true, ...(address ? { marketingWhatsappMobile: { $ne: address } } : {}) },
    { $set: { marketingWhatsapp: false, marketingWhatsappUpdatedAt: now, consentUpdatedAt: now }, $unset: { marketingWhatsappMobile: '' } },
    { projection: { marketingWhatsappMobile: 1 } });
  if (changed) await recordConsent(db, [{ customerId, subject: 'whatsapp', granted: false, source: 'mobile-changed', version: marketingConsentVersion, at: now,
    ...(typeof changed.marketingWhatsappMobile === 'string' ? { address: changed.marketingWhatsappMobile } : {}) }]);
}

/** A "stop promotions" reply on WhatsApp withdraws consent on every account bound to that number. */
export async function withdrawWhatsappByAddress(db: Db, from: string, session?: ClientSession, now = new Date()) {
  const address = whatsappAddress(from);
  if (!address) return;
  const options = session ? { session } : {};
  const accounts = await db.collection('customers').find({ marketingWhatsapp: true, marketingWhatsappMobile: address }, { projection: { _id: 1 }, ...options }).toArray();
  const guest = await db.collection<Document & { _id: string }>('whatsapp_contacts').updateOne({ _id: address, active: true }, { $set: { active: false, withdrawnAt: now } }, options);
  if (!accounts.length && !guest.modifiedCount) return;
  if (accounts.length) await db.collection('customers').updateMany({ _id: { $in: accounts.map(row => row._id) } }, { $set: { marketingWhatsapp: false, marketingWhatsappUpdatedAt: now, consentUpdatedAt: now } }, options);
  const entry = { subject: 'whatsapp' as const, granted: false, source: 'whatsapp-reply' as const, version: marketingConsentVersion, at: now, address };
  await recordConsent(db, [...accounts.map(row => ({ ...entry, customerId: row._id as ObjectId })), ...(guest.modifiedCount ? [entry] : [])], session);
}

/** True when the latest WhatsApp decision recorded for this number is a withdrawal (settings, stop reply or number change).
 *  The promotions sender checks this at send time, so an old CSV or a typed number cannot reach someone who said no. */
export async function whatsappWithdrawn(db: Db, recipient: string) {
  const address = whatsappAddress(recipient);
  if (!address) return false;
  const latest = await db.collection('customer_consents').find({ subject: 'whatsapp', address }, { projection: { granted: 1 }, maxTimeMS: 3000 }).sort({ at: -1, _id: -1 }).limit(1).next();
  return latest?.granted === false;
}

/** Opted-in WhatsApp numbers for the promotions sender. Only the consented number is returned, never the current mobile. */
export async function whatsappAudience(db: Db) {
  const rows = await db.collection('customers').find({ marketingWhatsapp: true, marketingWhatsappMobile: { $type: 'string' }, disabled: { $ne: true } },
    { projection: { _id: 0, name: 1, marketingWhatsappMobile: 1, marketingWhatsappUpdatedAt: 1 }, maxTimeMS: 5000 }).sort({ marketingWhatsappUpdatedAt: -1 }).limit(5000).toArray();
  const guests = await db.collection<Document & { _id: string }>('whatsapp_contacts').find({ active: true }, { projection: { name: 1, consentAt: 1 }, maxTimeMS: 5000 }).sort({ consentAt: -1 }).limit(5000).toArray();
  // One row per number: an account's consent wins over a guest record for the same number.
  const seen = new Set<string>(), out: { name: string; mobile: string; consentAt: Date | null; source: 'account' | 'checkout' }[] = [];
  for (const row of rows) { const mobile = String(row.marketingWhatsappMobile); if (seen.has(mobile)) continue; seen.add(mobile); out.push({ name: typeof row.name === 'string' ? row.name : '', mobile, consentAt: row.marketingWhatsappUpdatedAt instanceof Date ? row.marketingWhatsappUpdatedAt : null, source: 'account' }); }
  for (const row of guests) { if (seen.has(row._id)) continue; seen.add(row._id); out.push({ name: typeof row.name === 'string' ? row.name : '', mobile: row._id, consentAt: row.consentAt instanceof Date ? row.consentAt : null, source: 'checkout' }); }
  // The send-time rule applies here too: a number whose latest recorded decision is a withdrawal is never exported.
  if (!out.length) return out;
  const latest = await db.collection('customer_consents').aggregate<{ _id: string; granted: boolean }>([
    { $match: { subject: 'whatsapp', address: { $in: out.map(row => row.mobile) } } }, { $sort: { at: -1, _id: -1 } },
    { $group: { _id: '$address', granted: { $first: '$granted' } } }], { maxTimeMS: 5000 }).toArray();
  const withdrawn = new Set(latest.filter(row => row.granted === false).map(row => row._id));
  return out.filter(row => !withdrawn.has(row.mobile));
}
