import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isReassignedLegacyId } from '../apps/web/src/lib/catalog/legacy-ids';

test('old product addresses whose number now names a different product are not followed', () => {
  for (const id of ['PD6912', 'PD6689', 'PD5603']) assert.ok(isReassignedLegacyId(id), id);
  for (const id of ['PD0001', 'PD1237', 'RECOVERY--0001', '']) assert.ok(!isReassignedLegacyId(id), id);
});
