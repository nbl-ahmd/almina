import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

// Needs the built commerce bundle (backend/commerce/dist), so it runs with the API tests, not the unit tests.
const require = createRequire(import.meta.url);
const { startMetaCapi } = require('../backend/integrations/meta-capi.cjs') as { startMetaCapi: (getDb: () => Promise<never>, env: Record<string, string>) => Promise<unknown> };
const env = { META_CAPI_ENABLED: 'true', META_PIXEL_ID: '1211709261204777', META_CAPI_ACCESS_TOKEN: 'SYNTHETICTOKEN'.repeat(4) };

test('start-up does nothing while off, and unusable settings log one line without revealing a value', async () => {
  const never = async () => { assert.fail('The database must not be touched'); };
  assert.equal(await startMetaCapi(never, {}), undefined);
  assert.equal(await startMetaCapi(never, { META_CAPI_ENABLED: 'false', ...env }), undefined);
  const lines: string[] = [], original = console.error; console.error = (value: unknown) => { lines.push(String(value)); };
  try { assert.equal(await startMetaCapi(never, { ...env, META_CAPI_ACCESS_TOKEN: 'short' }), undefined); } finally { console.error = original; }
  assert.equal(lines.length, 1); assert.doesNotMatch(lines[0]!, /SYNTHETIC|short/);
});
