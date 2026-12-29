import { resolveProxyTrust } from '@almina/config/proxy';
import { isIP } from 'node:net';
import { z } from 'zod';
const source = z.object({
  APP_ENV: z.enum(['development', 'staging', 'production']),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  AUTH_ALLOWED_ORIGINS: z.string().min(1).max(4096),
  AUTH_TRUST_PROXY: z.string().max(4096).default(''),
  MONGODB_URI: z.string().min(1).max(16384).regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  COMMERCE_TELEMETRY_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
});
function invalid(): never { throw new Error('Retained runtime configuration invalid'); }
// Explicit source only: importing this module never loads a file, starts a server or connects MongoDB.
export function retainedRuntimeConfiguration(raw: Readonly<Record<string, string | undefined>>) {
  const parsed = source.safeParse(raw);
  if (!parsed.success) return invalid();
  const value = parsed.data;
  const development = value.APP_ENV === 'development';
  if (!development && value.NODE_ENV !== 'production') return invalid();
  const origins = value.AUTH_ALLOWED_ORIGINS.split(',').filter(Boolean);
  const trustProxy = value.AUTH_TRUST_PROXY.split(',').filter(Boolean);
  if (!origins.length || origins.length > 10 || new Set(origins).size !== origins.length || origins.some(origin => {
    try {
      const url = new URL(origin);
      return url.origin !== origin || (url.protocol !== 'https:' && !(development && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)));
    } catch { return true; }
  })) return invalid();
  if (trustProxy.length > 10 || new Set(trustProxy).size !== trustProxy.length || trustProxy.some(ip => !isIP(ip))) return invalid();
  return { development, origins, trustProxy: resolveProxyTrust(trustProxy, raw.RENDER === 'true', development), port: value.PORT, mongoUri: value.MONGODB_URI, commerceTelemetryEnabled: value.COMMERCE_TELEMETRY_ENABLED,
    // Opening a connection can take seconds, and the wait for one includes it: keep enough open for one page's reads,
    // and allow time for more. The driver opens two at a time, so a burst cannot wait for new ones.
    // zlib (built into the driver) compresses what is sent to and read from Atlas; outbound bytes are billed by the host.
    mongoOptions: { compressors: ['zlib' as const], monitorCommands: true, serverMonitoringMode: 'poll' as const, heartbeatFrequencyMS: 120000, serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000, maxPoolSize: 20, minPoolSize: 10, maxIdleTimeMS: 600000, waitQueueTimeoutMS: 6000, socketTimeoutMS: 15000 } };
}
export function loadRetainedEnvironment(path: string, load: (path: string) => void = process.loadEnvFile): boolean {
  try { load(path); return true; }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return false;
    return invalid(); // Native file/parser diagnostics may contain sensitive paths or values.
  }
}
