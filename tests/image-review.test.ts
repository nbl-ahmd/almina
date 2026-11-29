import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { accessPolicy, canVisit, sections } from '../apps/web/src/lib/admin/policy';
import { lookupPolicy, retainedRoutePolicies } from '../apps/api/src/modules/auth/retained-policy';

// The temporary image review pipeline was retired on 29 November 2026 after its work was finished. Its database records,
// product photos and indexes were left in place. See docs/migration/VERCEL_EFFICIENCY_2026-11-29.md.
test('the retired image review pipeline is refused by the console, the gateway and the persistent API', () => {
  assert.ok(!(sections as readonly string[]).includes('image-review'));
  for (const role of ['admin', 'user'] as const) assert.equal(canVisit(role, 'image-review', 'branch'), false);
  assert.equal(canVisit('user', 'image-review'), false);
  for (const [method, path] of [['GET', ''], ['GET', '/publication'], ['GET', '/export'], ['POST', '/decide'], ['POST', '/stage'], ['POST', '/publish'], ['POST', '/publication/start']] as const) {
    assert.equal(accessPolicy(method, 'image-review' + path), undefined, method + path);
    assert.equal(lookupPolicy(method, '/api/image-review' + path), undefined, method + path);
  }
  assert.ok(!retainedRoutePolicies.some(route => route.path.includes('image-review')));
  assert.equal(existsSync(new URL('../backend/routes/imageReview.js', import.meta.url)), false);
});
