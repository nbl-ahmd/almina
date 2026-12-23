import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Executable security tooling is intentionally dependency-free ESM.
import { acceptedDomutils, advisories, expires } from '../scripts/tooling/domutils-exception.mjs';
// @ts-expect-error Executable security tooling is intentionally dependency-free ESM.
import { unresolvedFindings } from '../scripts/tooling/picomatch-security.mjs';

const before = Date.parse(expires) - 1;
const domutils = {
  severity: 'high',
  nodes: ['node_modules/domutils', 'node_modules/posthtml-parser/node_modules/domutils'],
  via: advisories.map((url: string) => ({ url, severity: 'high' })),
};
const report = {
  domutils,
  htmlparser2: { severity: 'high', via: ['domutils'] },
  mjml: { severity: 'high', via: ['htmlparser2'] },
};
const unresolved = (findings: Record<string, unknown>, now = before) =>
  unresolvedFindings(findings, false, (name: string, entry: unknown) => acceptedDomutils(name, entry, now))
    .map(([name]: [string, unknown]) => name);

test('the listed advisories and their parents are accepted until the expiry date', () => {
  assert.deepEqual(unresolved(report), []);
  assert.deepEqual(unresolved(report, Date.parse(expires)), ['domutils', 'htmlparser2', 'mjml']);
});

test('a new advisory or an unexpected copy fails the gate again', () => {
  const added = { url: 'https://github.com/advisories/GHSA-new', severity: 'high' };
  assert.equal(unresolved({ ...report, domutils: { ...domutils, via: [...domutils.via, added] } }).length, 3);
  assert.equal(unresolved({ ...report, domutils: { ...domutils, nodes: [...domutils.nodes, 'node_modules/sanitize-html/node_modules/domutils'] } }).length, 3);
  assert.deepEqual(unresolved({ ...report, mjml: { severity: 'high', via: ['htmlparser2', added] } }), ['mjml']);
});
