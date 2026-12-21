import type { Request, Router } from 'express';
import type { Db } from 'mongodb';
import { deviceHeartbeatSchema, deviceListSchema, deviceParamsSchema, deviceRegisterSchema, deviceRemovedSchema, deviceSavedSchema, emptyQuerySchema, successSchema, type Staff } from '@almina/contracts';
import type { z } from 'zod';
import { HttpError } from '../../errors.js';
import { noBody, validate } from '../../http/validation.js';
import { verifyBrowserMutation } from '../auth/cookies.js';
import { customerMutationQuota } from '../growth/limits.js';
import { androidAppEnabled, heartbeatDevice, listDevices, registerDevice, removeDevice } from './repository.js';

/** Staff phone registry. With ANDROID_APP_ENABLED unset none of these routes exist (the router answers 404 as for any unknown path). */
export function installDeviceRoutes(router: Router, getDb: () => Promise<Db>, origins: string[],
  identity: (req: Request, admin?: boolean) => Promise<Staff>, env: Record<string, string | undefined> = process.env) {
  if (!androidAppEnabled(env)) return;
  const reply = <T,>(res: Parameters<Parameters<Router['get']>[1]>[1], schema: z.ZodType<T>, data: unknown) => {
    res.set('Cache-Control', 'private, no-store');
    const body = successSchema(schema).parse({ data, requestId: res.locals.requestId });
    if (!res.writableEnded) res.json(body);
  };
  async function write(req: Request) {
    const user = await identity(req); // Any signed-in staff account, store logins included: they are who the alarm is for.
    verifyBrowserMutation(req, origins);
    await customerMutationQuota(await getDb(), 'devices:' + user.id);
    return user;
  }
  router.get('/admin/devices', async (req, res) => {
    noBody(req); validate(emptyQuerySchema, req.query);
    await identity(req, true);
    reply(res, deviceListSchema, await listDevices(await getDb()));
  });
  router.post('/admin/devices', async (req, res) => {
    if (Object.keys(req.query).length) throw new HttpError(400, 'INVALID_REQUEST');
    const user = await write(req);
    reply(res, deviceSavedSchema, await registerDevice(await getDb(), user.id, validate(deviceRegisterSchema, req.body)));
  });
  router.put('/admin/devices/:installId', async (req, res) => {
    if (Object.keys(req.query).length) throw new HttpError(400, 'INVALID_REQUEST');
    const user = await write(req), { installId } = validate(deviceParamsSchema, req.params);
    reply(res, deviceSavedSchema, await heartbeatDevice(await getDb(), user.id, installId, validate(deviceHeartbeatSchema, req.body)));
  });
  router.delete('/admin/devices/:installId', async (req, res) => {
    noBody(req); if (Object.keys(req.query).length) throw new HttpError(400, 'INVALID_REQUEST');
    const user = await write(req), { installId } = validate(deviceParamsSchema, req.params);
    reply(res, deviceRemovedSchema, await removeDevice(await getDb(), user.id, installId));
  });
}
