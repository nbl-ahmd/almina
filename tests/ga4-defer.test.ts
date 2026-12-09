import assert from 'node:assert/strict';
import test from 'node:test';

// A separate file so the tag module starts unloaded.
test('the Google library is fetched only after the page has loaded, with every command already queued for it', async () => {
  const origin = 'https://shop.example.invalid';
  const dataLayer: IArguments[] = [];
  let scripts = 0;
  const loadListeners: Array<() => void> = [];
  const win = { location: { origin, hostname: 'shop.example.invalid', href: `${origin}/`, pathname: '/' }, dataLayer,
    addEventListener: (_type: string, listener: () => void) => { loadListeners.push(listener); }, requestIdleCallback: (callback: () => void) => callback() } as Record<string, unknown>;
  Object.assign(globalThis, { window: win, document: { readyState: 'loading', referrer: '', head: { append: () => { scripts++; } }, createElement: () => ({}), cookie: '' } });
  const { sendGa4 } = await import('../apps/web/src/lib/analytics/ga4');
  sendGa4('G-TEST5678', '$pageview', { $current_url: `${origin}/`, $pathname: '/' }, false);
  assert.equal(scripts, 0, 'nothing is fetched while the page is still loading');
  const commands = dataLayer.map(entry => Array.from(entry));
  assert.deepEqual(commands[0]!.slice(0, 2), ['consent', 'default'], 'the denied default is already queued');
  assert.ok(commands.some(([kind]) => kind === 'event'), 'the page view is queued and replays when the library arrives');
  for (const listener of loadListeners.splice(0)) listener();
  assert.equal(scripts, 1, 'the library is added once the page has loaded');
});
