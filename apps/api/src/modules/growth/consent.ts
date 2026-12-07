import { createHash } from 'node:crypto';
import { ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { z } from 'zod';
import { customerTermsVersion, marketingConsentVersion, whatsappAddress, type ConsentSource, type ConsentSubject } from '@almina/contracts';
import { HttpError } from '../../errors.js';

/** Append-only evidence of every consent decision: what was agreed or withdrawn, through which screen, under which wording
 *  version, and for WhatsApp the number it applies to. The booleans on `customers` stay the fast read path; this proves them. */
export type ConsentEntry = { customerId: ObjectId; subject: ConsentSubject; granted: boolean; source: ConsentSource; version: string; at: Date; address?: string };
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

const preferencesSchema = z.object({ marketingEmail: z.boolean(), marketingWhatsapp: z.boolean() }).strict();
const signupWindowMs = 24 * 3600000;
const emailHash = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

/** Saves both opt-ins. Only changed channels are re-stamped and logged. The first choice within a day of account creation is
 *  logged as `signup`, because that is the welcome form; later changes come from account settings. WhatsApp consent is bound
 *  to the account's mobile at the moment it is given. */
export async function saveCustomerPreferences(db: Db, id: string, raw: unknown, now = new Date()) {
  const input = preferencesSchema.safeParse(raw);
  if (!input.success) throw new HttpError(400, 'INVALID_REQUEST');
  const customerId = new ObjectId(id), customers = db.collection('customers');
  const current = await customers.findOne({ _id: customerId, disabled: { $ne: true } }, { projection: { email: 1, mobile: 1, createdAt: 1, consentUpdatedAt: 1, marketingEmail: 1, marketingWhatsapp: 1 }, maxTimeMS: 3000 });
  if (!current) throw new HttpError(401, 'UNAUTHORIZED');
  const address = typeof current.mobile === 'string' ? whatsappAddress(current.mobile) : null;
  if (input.data.marketingWhatsapp && !address) throw new HttpError(400, 'INVALID_REQUEST');
  const source: ConsentSource = !current.consentUpdatedAt && current.createdAt instanceof Date && now.getTime() - current.createdAt.getTime() < signupWindowMs ? 'signup' : 'account';
  const set: Document = { ...input.data, consentUpdatedAt: now, consentVersion: marketingConsentVersion };
  const entries: ConsentEntry[] = [];
  if (input.data.marketingEmail !== (current.marketingEmail === true)) {
    set.marketingEmailUpdatedAt = now;
    entries.push({ customerId, subject: 'email', granted: input.data.marketingEmail, source, version: marketingConsentVersion, at: now });
  }
  if (input.data.marketingWhatsapp !== (current.marketingWhatsapp === true)) {
    set.marketingWhatsappUpdatedAt = now;
    entries.push({ customerId, subject: 'whatsapp', granted: input.data.marketingWhatsapp, source, version: marketingConsentVersion, at: now, ...(address ? { address } : {}) });
  }
  if (input.data.marketingWhatsapp) set.marketingWhatsappMobile = address;
  await customers.updateOne({ _id: customerId }, { $set: set });
  await recordConsent(db, entries);
  // An explicit new opt-in lifts the shopper's own earlier unsubscribe, never a bounce or a spam complaint.
  if (entries.some(entry => entry.subject === 'email' && entry.granted) && typeof current.email === 'string')
    await db.collection<Document & { _id: string }>('email_suppressions').deleteOne({ _id: emailHash(current.email), unsubscribedAt: { $exists: true }, hardBounce: { $ne: true }, complaint: { $ne: true } });
  return input.data;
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
  if (!accounts.length) return;
  await db.collection('customers').updateMany({ _id: { $in: accounts.map(row => row._id) } }, { $set: { marketingWhatsapp: false, marketingWhatsappUpdatedAt: now, consentUpdatedAt: now } }, options);
  await recordConsent(db, accounts.map(row => ({ customerId: row._id, subject: 'whatsapp', granted: false, source: 'whatsapp-reply', version: marketingConsentVersion, at: now, address })), session);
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
  return rows.map(row => ({ name: typeof row.name === 'string' ? row.name : '', mobile: String(row.marketingWhatsappMobile), consentAt: row.marketingWhatsappUpdatedAt instanceof Date ? row.marketingWhatsappUpdatedAt : null }));
}
