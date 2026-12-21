const { metaPurchaseWorker, metaCapiEnabled, readMetaCapi, createMetaSender } = require('../commerce/dist/service.cjs');
// Server-side Meta purchases. Off unless META_CAPI_ENABLED is exactly "true". Missing or unusable settings mean no sender and one log line;
// this never throws into start-up, and a failure here cannot reach checkout, e-mail, push or any other worker.
async function startMetaCapi(getDb, env = process.env, options = {}) {
  if (!metaCapiEnabled(env)) return undefined;
  const config = readMetaCapi(env);
  if (!config) { console.error(JSON.stringify({ level: 'error', service: 'api', event: 'meta_capi_settings_unusable' })); return undefined; }
  try {
    return await metaPurchaseWorker(getDb, { send: createMetaSender(config), origin: config.origin,
      onFailure: () => console.error(JSON.stringify({ level: 'error', service: 'api', event: 'meta_capi_delivery_failed' })), ...options });
  } catch { console.error(JSON.stringify({ level: 'error', service: 'api', event: 'meta_capi_worker_not_started' })); return undefined; }
}
module.exports = { startMetaCapi };
