import type { PostHog, PostHogConfig } from 'posthog-js/dist/module.full.no-external';
import { denyGa4, grantGa4, sendGa4, stopGa4 } from './ga4';
import { sendMeta, stopMeta } from './meta';
import { sanitizeCapture, withoutPermission, type AnalyticsConfig, type AnalyticsMode, type GoogleMode } from './policy';

/** The only module that touches the analytics SDK. It is downloaded after the page is idle, and only when something may be sent.
 *  Every failure is swallowed: measurement can never affect shopping or checkout. */
type Active = Exclude<AnalyticsMode, 'off'>;
type Properties = Record<string, unknown>;

let config: AnalyticsConfig | undefined;
let mode: AnalyticsMode | undefined;
/** Google's state is separate from PostHog's mode: advanced consent mode pings Google even when PostHog counts nothing. */
let google: GoogleMode = 'off';
const clients: Partial<Record<Active, Promise<PostHog>>> = {};
// Page components report before the layout has read the shopper's choice.
let waiting: [string, Properties][] = [];
/** The product page being looked at, so that permission given on it still counts the product (an advert's visitor answers there). */
let viewed: [string, Properties] | undefined;

const privacySignal = () => navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export function analyticsOptions(settings: AnalyticsConfig, kind: Active): Partial<PostHogConfig> {
  return {
    api_host: settings.host, ui_host: 'https://eu.posthog.com',
    // Page content is never collected automatically (no autocapture). Owner decision, 6 Dec 2026: faults, rage and dead clicks are
    // reported, and with permission pages are replayed. Replay masks every input (and any element marked data-ph-mask) and is stopped on account, checkout
    // and saved pages (see `replayAllowed`), so addresses, phone numbers and card details are never recorded.
    autocapture: false, capture_pageview: false, capture_pageleave: true, capture_heatmaps: false, capture_dead_clicks: true,
    // Web vitals carry timings only (the sanitizer keeps the five values). Network timing stays off: it lists request addresses.
    rageclick: true, capture_performance: { web_vitals: true, network_timing: false }, capture_exceptions: true, disable_session_recording: true, disable_surveys: true,
    session_recording: { maskAllInputs: true, maskTextSelector: '[data-ph-mask]', blockSelector: '[data-ph-block]', recordCrossOriginIframes: false,
      maskCapturedNetworkRequestFn: () => undefined },
    // Replay, dead clicks and error capture start only after the project's settings arrive from PostHog (`/array/<key>/config`),
    // so that request must stay on: `advanced_disable_flags` would block it and the recording would never begin.
    // Feature flags are not used, so `/flags` is never called. Nothing is loaded from PostHog's CDN: this bundle already holds the recorder.
    advanced_disable_flags: false, advanced_disable_feature_flags: true, advanced_disable_feature_flags_on_first_load: true,
    disable_external_dependency_loading: true, person_profiles: 'never', cross_subdomain_cookie: false,
    // Each event leaves at once, so withdrawing permission leaves nothing queued.
    request_batching: false,
    ...(kind === 'anonymous' ? { cookieless_mode: 'always' as const, persistence: 'memory' as const } : { persistence: 'localStorage' as const }),
    before_send: capture => {
      if (mode !== kind || privacySignal()) return null;
      // Replay needs permission: anonymous counting stores nothing on the device and records no screens.
      if (kind === 'anonymous' && capture?.event === '$snapshot') return null;
      const safe = sanitizeCapture(capture, window.location.origin);
      return kind === 'anonymous' ? withoutPermission(safe) : safe;
    },
  };
}

const idle = () => new Promise<void>(resolve => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => resolve(), { timeout: 2000 });
  else setTimeout(resolve, 200);
});

function load(kind: Active, settings: AnalyticsConfig) {
  return clients[kind] ??= idle().then(() => import('posthog-js/dist/module.full.no-external')).then(({ default: posthog }) =>
    posthog.init(settings.key, analyticsOptions(settings, kind), `almina_${kind}`) as PostHog)
    .then(client => { if (kind === 'full' && mode === 'full' && replayAllowed(window.location.pathname) && !privacySignal()) client.startSessionRecording(); return client; })
    .catch(error => { delete clients[kind]; throw error; });
}

function send(event: string, properties: Properties) {
  sendToGoogle(event, properties);
  sendToMeta(event, properties);
  sendToPostHog(event, properties);
}

function sendToPostHog(event: string, properties: Properties) {
  const kind = mode, settings = config;
  if (!settings || !kind || kind === 'off') return;
  void load(kind, settings).then(client => { if (mode === kind) client.capture(event, properties); }).catch(() => undefined);
}

/** With permission Google gets the full events; under advanced consent mode, without it, cookieless pings of the reduced ones. */
function sendToGoogle(event: string, properties: Properties) {
  if (!config?.ga4 || google === 'off' || privacySignal()) return;
  try { sendGa4(config.ga4, event, properties, google === 'granted'); } catch { /* Measurement is optional. */ }
}

/** Meta gets events only with the shopper's permission, never as an anonymous or cookieless ping. */
function sendToMeta(event: string, properties: Properties) {
  if (!config?.meta || mode !== 'full' || privacySignal()) return;
  try {
    const safe = sanitizeCapture({ event, properties }, window.location.origin);
    // Where the event happened, not where the shopper is by now.
    const at = new URL(String(properties.$current_url ?? window.location.href));
    if (safe) sendMeta(config.meta, event, safe.properties, at.pathname, at.search);
  } catch { /* Measurement is optional. */ }
}

/** The block that lets the API send this order's purchase to Meta. Present only when the pixel would also be allowed to send: the shopper
 *  allowed analytics, no privacy signal, not a staff device (those set the mode to off), and both switches on. Otherwise nothing leaves. */
export function metaSignalForOrder(): { eventId: string; fbp?: string; fbc?: string } | undefined {
  try {
    if (typeof window === 'undefined' || !config?.meta || !config.metaServer || mode !== 'full' || privacySignal()) return undefined;
    const cookie = (name: string) => document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
    const fbp = cookie('_fbp'), fbc = cookie('_fbc');
    return { eventId: crypto.randomUUID(), ...(fbp ? { fbp } : {}), ...(fbc ? { fbc } : {}) };
  } catch { return undefined; }
}

export function track(event: string, properties: Properties = {}) {
  try {
    if (typeof window === 'undefined') return;
    // The address is taken now: the SDK may only be ready after the shopper has moved on.
    const entry: [string, Properties] = [event, { ...properties, $current_url: window.location.href, $pathname: window.location.pathname }];
    if (event === 'product_viewed') viewed = entry;
    if (mode === undefined) { if (waiting.length < 20) waiting.push(entry); return; }
    send(...entry);
  } catch { /* Measurement is optional. */ }
}

/** A crash the page itself caught. React hands those to the error screen, so the SDK's own listeners never see them.
 *  Sent whatever the shopper chose: in full with permission, otherwise only the kind of fault and where in our code it was (see
 *  `withoutPermission`). Never under a privacy signal, and never on staff screens (they do not measure). */
export function reportCrash(error: unknown) {
  try {
    const kind = mode;
    if (typeof window === 'undefined' || !kind || kind === 'off' || !config || privacySignal()) return;
    void load(kind, config).then(client => { if (mode === kind) client.captureException(error); }).catch(() => undefined);
  } catch { /* Measurement is optional. */ }
}

function forgetDevice() {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage)) if (/^(ph_|__ph)/.test(key)) storage.removeItem(key);
  }
}

export function configureAnalytics(settings: AnalyticsConfig, next: AnalyticsMode, nextGoogle: GoogleMode = next === 'full' ? 'granted' : 'off') {
  const previous = mode, previousGoogle = google;
  config = settings; mode = next; google = nextGoogle;
  try {
    if (previous === 'full' && next !== 'full') {
      void clients.full?.then(client => { client.opt_out_capturing(); client.reset(); forgetDevice(); }).catch(() => undefined);
    } else if (next === 'full') {
      void clients.full?.then(client => client.opt_in_capturing()).catch(() => undefined);
    }
    // A visitor who declined earlier must not keep identifiers from an earlier permission.
    if (next !== 'full' && !clients.full) forgetDevice();
    if (next !== 'full' || privacySignal()) stopMeta();
    if (nextGoogle === 'off') stopGa4();
    else if (nextGoogle === 'denied') denyGa4();
    else if (previousGoogle === 'denied') grantGa4();
  } catch { /* Storage may be unavailable. */ }
  // With permission the recorder starts on this page, not after the shopper's next action.
  if (next === 'full' && replayAllowed(window.location.pathname) && !privacySignal()) void load('full', settings).catch(() => undefined);
  const queued = waiting; waiting = [];
  for (const entry of queued) send(...entry);
  // Permission given on a page a destination was not measuring: that destination counts the page. One that already counted it
  // (PostHog anonymously, Google as a cookieless ping) does not count it twice.
  const here = { $current_url: window.location.href, $pathname: window.location.pathname };
  // The product on the page counts too. A stored permission (no earlier mode) needs none of this: its events were waiting above.
  const again: [string, Properties][] = [['$pageview', here], ...(viewed?.[1].$pathname === here.$pathname ? [viewed] : [])];
  if (previous === 'off' && next === 'full') for (const entry of again) sendToPostHog(...entry);
  if (previousGoogle === 'off' && nextGoogle === 'granted' && previous !== undefined) for (const entry of again) sendToGoogle(...entry);
  if (previous !== undefined && previous !== 'full' && next === 'full') for (const entry of again) sendToMeta(...entry);
}

/** Screens that show a person's own details are never replayed; everything else is, with inputs masked, once permission is given. */
export const replayAllowed = (pathname: string) => !/^\/(ar\/)?(account|checkout|saved|cart|unsubscribe|admin|wholesale)(\/|$)/.test(pathname);

/** Starts or stops the recording to match the page and the shopper's choice. Called on every page change. */
export function syncReplay(pathname: string) {
  const client = mode === 'full' ? clients.full : undefined;
  if (!client) return;
  void client.then(posthog => { if (mode === 'full' && replayAllowed(pathname) && !privacySignal()) posthog.startSessionRecording(); else posthog.stopSessionRecording(); }).catch(() => undefined);
}
