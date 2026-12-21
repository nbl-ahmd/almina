/** The admin website, running inside the Android shell (Capacitor, user-agent token `AlminaAndroid/x.y.z`), registers this phone so the
 *  server can alert it. Ordinary browsers never load this module. Nothing here may block or break the admin: every failure ends quietly. */
export const shellUserAgent = /\bAlminaAndroid\/(\d{1,4}\.\d{1,4}\.\d{1,4})\b/;
export const isAndroidShell = (userAgent: string) => shellUserAgent.test(userAgent);
const INSTALL_KEY = 'almina.shell.installId', TOKEN_KEY = 'almina.shell.token', HEARTBEAT_MS = 4 * 3600_000;
const channelId = 'new-orders', channelSound = 'order_alarm';

type Listener = { remove(): Promise<void> | void };
export type PushPlugin = {
  checkPermissions(): Promise<{ receive: string }>; requestPermissions(): Promise<{ receive: string }>;
  createChannel(channel: Record<string, unknown>): Promise<void>; listChannels(): Promise<{ channels: { id: string; importance?: number; sound?: string }[] }>;
  register(): Promise<void>; unregister(): Promise<void>;
  addListener(event: string, handler: (data: { value?: string; error?: string }) => void): Promise<Listener> | Listener;
};
export type DevicePlugin = { getInfo(): Promise<{ model?: string; osVersion?: string }> };
export type ShellDeps = {
  userAgent: string; plugins: { PushNotifications?: PushPlugin; Device?: DevicePlugin };
  fetch: typeof fetch; storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; uuid(): string;
  setInterval(handler: () => void, ms: number): unknown; clearInterval(handle: unknown): void;
  onPermissionDenied?(): void;
};
type Permissions = { notifications: boolean; fullScreen: boolean; batteryExempt: boolean; channelSound: boolean };

/** Characters the server accepts, trimmed to its limits; anything unusable is left out rather than rejected. */
const clean = (value: string | undefined, pattern: RegExp, max: number) => { const text = (value ?? '').replace(pattern, '').trim().slice(0, max); return text || undefined; };

export function browserDeps(): ShellDeps | undefined {
  if (typeof window === 'undefined') return undefined;
  const capacitor = (window as unknown as { Capacitor?: { Plugins?: ShellDeps['plugins'] } }).Capacitor;
  if (!capacitor?.Plugins) return undefined;
  return { userAgent: navigator.userAgent, plugins: capacitor.Plugins, fetch: window.fetch.bind(window), storage: window.localStorage, uuid: () => crypto.randomUUID(),
    setInterval: (handler, ms) => window.setInterval(handler, ms), clearInterval: handle => window.clearInterval(handle as number) };
}

async function call(deps: ShellDeps, method: string, suffix: string, body?: unknown) {
  return deps.fetch(`/api/admin/devices${suffix}`, { method, cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10_000),
    headers: { 'x-csrf-protection': '1', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

/** Starts registration and returns a function that stops it. Returns a no-op outside the shell or when the native plugins are missing. */
export function startAndroidShell(deps: ShellDeps | undefined = browserDeps()): () => void {
  const version = deps ? shellUserAgent.exec(deps.userAgent)?.[1] : undefined;
  const push = deps?.plugins.PushNotifications;
  if (!deps || !version || !push) return () => undefined;
  let stopped = false, disabled = false, timer: unknown; const listeners: Listener[] = [];
  const installId = () => { let id = deps.storage.getItem(INSTALL_KEY); if (!id || !/^[a-f0-9-]{36}$/.test(id)) { id = deps.uuid(); deps.storage.setItem(INSTALL_KEY, id); } return id; };

  async function permissions(): Promise<Permissions> {
    let notifications = false, sound = false;
    try { notifications = (await push!.checkPermissions()).receive === 'granted'; } catch { /* reported as off */ }
    try { const channel = (await push!.listChannels()).channels.find(entry => entry.id === channelId); sound = Boolean(channel && (channel.importance ?? 0) >= 4 && channel.sound); } catch { /* reported as off */ }
    // Full-screen alerts and battery exemption need native checks that arrive with the device health page; until then they are reported as off.
    return { notifications, fullScreen: false, batteryExempt: false, channelSound: sound };
  }
  async function describe() {
    const info = await deps!.plugins.Device?.getInfo().catch(() => undefined);
    return { appVersion: version!, androidVersion: clean(info?.osVersion, /[^0-9A-Za-z.]/g, 12) ?? '0', model: clean(info?.model, /[^\p{L}\p{N} ._+()/-]/gu, 60) };
  }
  /** Tells the server about this phone. A 404 means the app support is switched off there; a 401 means signed out. Either ends quietly. */
  async function send(token: string | undefined) {
    if (stopped || disabled) return;
    const id = installId(), details = await describe(), health = await permissions();
    const known = deps!.storage.getItem(TOKEN_KEY);
    if (token === undefined && !known) return; // Nothing to refresh yet.
    const current = token ?? known!;
    let response: Response | undefined;
    if (known) {
      response = await call(deps!, 'PUT', `/${id}`, { appVersion: details.appVersion, androidVersion: details.androidVersion, permissions: health, ...(current !== known ? { token: current } : {}) });
      if (response.status === 404 && token === undefined) return; // Removed on the server and no fresh token to register with.
    }
    if (!response || response.status === 404) {
      if (!current) return;
      response = await call(deps!, 'POST', '', { installId: id, token: current, appVersion: details.appVersion, androidVersion: details.androidVersion, ...(details.model ? { model: details.model } : {}), permissions: health });
    }
    if (response.status === 404 || response.status === 401 || response.status === 403) { disabled = true; return; }
    if (response.ok) deps!.storage.setItem(TOKEN_KEY, current);
  }
  const safely = (work: Promise<unknown>) => { work.catch(() => undefined); };

  safely((async () => {
    let state = (await push.checkPermissions()).receive;
    if (state === 'prompt' || state === 'prompt-with-rationale') state = (await push.requestPermissions()).receive;
    // The channel is what makes the alarm sound; its sound and importance are fixed once created, so it is created before anything can ring.
    await push.createChannel({ id: channelId, name: 'New orders', description: 'Loud alert when a new order arrives', importance: 5, visibility: 0, sound: channelSound, vibration: true, lights: true, lightColor: '#0F766E' });
    if (stopped) return;
    const registration = await push.addListener('registration', data => { if (data.value) safely(send(data.value)); });
    const failure = await push.addListener('registrationError', () => undefined);
    listeners.push(registration, failure);
    if (state === 'granted') await push.register(); else deps.onPermissionDenied?.();
    timer = deps.setInterval(() => safely(send(undefined)), HEARTBEAT_MS);
    safely(send(undefined)); // App opened: refresh health for a phone that is already registered.
  })());

  return () => { stopped = true; if (timer !== undefined) deps.clearInterval(timer); for (const listener of listeners) void Promise.resolve(listener.remove()).catch(() => undefined); };
}

/** Sign-out: remove this phone from the alert list first (while the session is still valid), then drop its push token. Never throws. */
export async function unregisterAndroidShell(deps: ShellDeps | undefined = browserDeps()) {
  const push = deps?.plugins.PushNotifications;
  if (!deps || !push || !shellUserAgent.test(deps.userAgent)) return;
  try {
    const id = deps.storage.getItem(INSTALL_KEY);
    if (id && deps.storage.getItem(TOKEN_KEY)) await call(deps, 'DELETE', `/${id}`);
  } catch { /* The server also stops alerting a signed-out account. */ }
  try { deps.storage.removeItem(TOKEN_KEY); await push.unregister(); } catch { /* Best effort. */ }
}
