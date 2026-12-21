import { ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { maxDevicesPerAccount, type DeviceHeartbeat, type DeviceRegister } from '@almina/contracts';
import { HttpError } from '../../errors.js';

/** The Android app switch. Read once at start; unset means the routes do not exist and nothing here runs. */
export const androidAppEnabled = (env: Record<string, string | undefined> = process.env) => env.ANDROID_APP_ENABLED === 'true';

const queryOptions = { maxTimeMS: 3000 };
const duplicate = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000;

/** Register or refresh a phone. The account always comes from the session, never from the request. A phone that moves to
 *  another account (a shared handset) simply changes owner: one install is one physical app. */
export async function registerDevice(db: Db, userId: string, input: DeviceRegister, now = new Date()) {
  const devices = db.collection('staff_devices'), owner = new ObjectId(userId);
  const write = () => devices.updateOne({ installId: input.installId }, {
    $set: { userId: owner, kind: 'android-fcm', token: input.token, appVersion: input.appVersion, androidVersion: input.androidVersion,
      model: input.model ?? null, permissions: input.permissions, lastSeenAt: now, updatedAt: now, disabled: false },
    $setOnInsert: { installId: input.installId, createdAt: now },
  }, { upsert: true, maxTimeMS: 3000 });
  try { await write(); } catch (error) { if (!duplicate(error)) throw error; await write(); } // two first registrations racing on the unique install id
  // The same token under another install is a stale record (a reinstall); it must never ring twice.
  await devices.deleteMany({ token: input.token, installId: { $ne: input.installId } }, { maxTimeMS: 3000 });
  // Keep the newest few per account.
  const extra = await devices.find({ userId: owner }, { ...queryOptions, projection: { _id: 1 }, sort: { lastSeenAt: -1 }, skip: maxDevicesPerAccount, limit: 50 }).toArray();
  if (extra.length) await devices.deleteMany({ _id: { $in: extra.map(device => device._id) } }, { maxTimeMS: 3000 });
  return { installId: input.installId, lastSeenAt: now.toISOString() };
}

/** Refresh health, and optionally replace the token. A disabled device is brought back only by a different token. */
export async function heartbeatDevice(db: Db, userId: string, installId: string, input: DeviceHeartbeat, now = new Date()) {
  const devices = db.collection('staff_devices'), owner = new ObjectId(userId);
  const current = await devices.findOne({ installId, userId: owner }, { ...queryOptions, projection: { token: 1 } });
  if (!current) throw new HttpError(404, 'NOT_FOUND'); // Also what another account's device looks like.
  const replaced = input.token !== undefined && input.token !== current.token;
  const set: Document = { appVersion: input.appVersion, androidVersion: input.androidVersion, permissions: input.permissions, lastSeenAt: now, updatedAt: now };
  if (replaced) { set.token = input.token; set.disabled = false; }
  const result = await devices.updateOne({ installId, userId: owner }, { $set: set }, { maxTimeMS: 3000 });
  if (!result.matchedCount) throw new HttpError(404, 'NOT_FOUND');
  if (replaced) await devices.deleteMany({ token: input.token, installId: { $ne: installId } }, { maxTimeMS: 3000 });
  return { installId, lastSeenAt: now.toISOString() };
}

/** Sign-out or "remove this device". Removing something already gone is not an error. */
export async function removeDevice(db: Db, userId: string, installId: string) {
  const result = await db.collection('staff_devices').deleteOne({ installId, userId: new ObjectId(userId) }, { maxTimeMS: 3000 });
  return { removed: result.deletedCount > 0 };
}

/** Health for administrators. No token is ever selected, so none can be returned. */
export async function listDevices(db: Db) {
  const rows = await db.collection('staff_devices').find({}, { ...queryOptions, sort: { lastSeenAt: -1 }, limit: 200,
    projection: { token: 0 } }).toArray();
  const ids = [...new Set(rows.map(row => String(row.userId)))].map(id => new ObjectId(id));
  const users = ids.length ? await db.collection('users').find({ _id: { $in: ids } }, { ...queryOptions, projection: { name: 1, username: 1 } }).toArray() : [];
  const names = new Map(users.map(user => [String(user._id), String(user.name ?? user.username ?? 'Staff')]));
  return { items: rows.map(row => ({
    installId: row.installId, userId: String(row.userId), userName: (names.get(String(row.userId)) ?? 'Former staff').slice(0, 100), kind: 'android-fcm' as const,
    appVersion: row.appVersion, androidVersion: row.androidVersion, model: row.model ?? null, permissions: row.permissions,
    lastSeenAt: new Date(row.lastSeenAt).toISOString(), createdAt: new Date(row.createdAt).toISOString(), disabled: row.disabled === true,
  })) };
}

/** Part of deactivating an account: its phones stop being alert targets at once. Runs in the deactivation's own transaction. */
export async function disableUserDevices(db: Db, userId: ObjectId, session?: ClientSession) {
  await db.collection('staff_devices').updateMany({ userId }, { $set: { disabled: true, updatedAt: new Date() } }, { ...(session ? { session } : {}), maxTimeMS: 3000 });
}
