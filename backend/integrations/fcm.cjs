const { fcmOrderOutbox, fcmEnabled, readFcmCredentials, createFcmSender } = require('../commerce/dist/service.cjs');
// Android app alerts. Off unless FCM_ENABLED is exactly "true". Missing or unusable credentials mean no sender and one log line;
// this never throws into start-up, and a failure here cannot reach Web Push, order creation or any other worker.
async function startFcmPush(getDb, env = process.env, options = {}) {
  if (!fcmEnabled(env)) return undefined;
  const credentials = readFcmCredentials(env);
  if (!credentials) { console.error(JSON.stringify({ level: 'error', service: 'api', event: 'fcm_credentials_unusable' })); return undefined; }
  try {
    return await fcmOrderOutbox(getDb, { send: createFcmSender(credentials),
      onFailure: () => console.error(JSON.stringify({ level: 'error', service: 'api', event: 'fcm_delivery_failed' })), ...options });
  } catch { console.error(JSON.stringify({ level: 'error', service: 'api', event: 'fcm_worker_not_started' })); return undefined; }
}
module.exports = { startFcmPush };
