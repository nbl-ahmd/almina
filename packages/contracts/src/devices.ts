import { z } from 'zod';

/** Staff phones that run the Android shell. Tokens go in, and never come back out. */
const installId = z.uuid().regex(/^[a-f0-9-]{36}$/);
const version = z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}(?:[-+][A-Za-z0-9.]{1,20})?$/);
const androidVersion = z.string().regex(/^[0-9A-Za-z.]{1,12}$/);
/** An FCM registration token: long, url-safe, with one colon. Shape-checked, never interpreted. */
const token = z.string().min(20).max(4096).regex(/^[A-Za-z0-9_:.-]+$/);
const model = z.string().trim().min(1).max(60).regex(/^[\p{L}\p{N} ._+()/-]+$/u);
export const devicePermissionsSchema = z.object({
  notifications: z.boolean(), fullScreen: z.boolean(), batteryExempt: z.boolean(), channelSound: z.boolean(),
}).strict();
export const deviceRegisterSchema = z.object({
  installId, token, appVersion: version, androidVersion, model: model.optional(), permissions: devicePermissionsSchema,
}).strict();
export const deviceHeartbeatSchema = z.object({
  appVersion: version, androidVersion, token: token.optional(), permissions: devicePermissionsSchema,
}).strict();
export const deviceParamsSchema = z.object({ installId }).strict();
export const deviceSavedSchema = z.object({ installId, lastSeenAt: z.iso.datetime() }).strict();
export const deviceRemovedSchema = z.object({ removed: z.boolean() }).strict();
export const deviceListSchema = z.object({
  items: z.array(z.object({
    installId, userId: z.string().regex(/^[a-f0-9]{24}$/), userName: z.string().max(100), kind: z.literal('android-fcm'),
    appVersion: z.string().max(40), androidVersion: z.string().max(12), model: z.string().max(60).nullable(),
    permissions: devicePermissionsSchema, lastSeenAt: z.iso.datetime(), createdAt: z.iso.datetime(), disabled: z.boolean(),
  }).strict()).max(200),
}).strict();
export const maxDevicesPerAccount = 15;
export type DeviceRegister = z.infer<typeof deviceRegisterSchema>;
export type DeviceHeartbeat = z.infer<typeof deviceHeartbeatSchema>;
export type DeviceList = z.infer<typeof deviceListSchema>;
