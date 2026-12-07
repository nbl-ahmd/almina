/** Browser location access for the delivery flow.
 *
 *  Browsers show the location prompt once. After a "Block" (or inside embedded browsers that have no prompt at all) every request
 *  fails at once with PERMISSION_DENIED and nothing is shown, which looks like the app never asked. This module tells those cases
 *  apart so the customer is told what to do, and keeps the decision logic pure so it can be tested. */

export type Platform = 'android' | 'ios' | 'desktop';
export type LocationEnvironment = {
  platform: Platform;
  /** Opened from inside another app's built-in browser (Instagram, Facebook, TikTok, Snapchat, Line, a bare WebView). */
  embedded: boolean;
  /** Running as an installed home-screen app. */
  installed: boolean;
  secure: boolean;
  supported: boolean;
};
export type PermissionState = 'granted' | 'prompt' | 'denied' | 'unknown';
/** `denied`: the customer blocked this site. `unshared`: the browser refused without a site block (prompt dismissed, or location is
 *  off for the device or for the browser app). `policy`: this page itself does not allow location (a site bug, never the customer's doing). */
export type LocationFailure = 'denied' | 'unshared' | 'policy' | 'timeout' | 'unavailable' | 'unsupported' | 'insecure';

export function detectEnvironment(input: { userAgent: string; standalone: boolean; secure: boolean; supported: boolean }): LocationEnvironment {
  const ua = input.userAgent;
  const platform: Platform = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua)) ? 'ios' : 'desktop';
  const embedded = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|BytedanceWebview|Line\/|MicroMessenger|; wv\)|WebView/i.test(ua);
  return { platform, embedded, installed: input.standalone, secure: input.secure, supported: input.supported };
}

export function browserEnvironment(): LocationEnvironment {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return detectEnvironment({ userAgent: navigator.userAgent, standalone, secure: window.isSecureContext, supported: 'geolocation' in navigator });
}

export async function permissionState(): Promise<PermissionState> {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state === 'granted' || status.state === 'denied' || status.state === 'prompt' ? status.state : 'unknown';
  } catch { return 'unknown'; }
}

export type Guidance = { title: string; steps: string[] };

/** What to tell a customer whose browser will not give a location. Wording is plain: one thing to try, in order. */
export function guidanceFor(failure: LocationFailure, env: LocationEnvironment, locale: 'en' | 'ar' = 'en'): Guidance {
  const ar = locale === 'ar';
  if (failure === 'unsupported' || failure === 'insecure') {
    return { title: ar ? 'الموقع غير متاح في هذا المتصفح' : 'Location is not available in this browser',
      steps: [ar ? 'اختر موقعك على الخريطة أو أدخل المنطقة يدوياً.' : 'Choose your spot on the map or enter your area instead.'] };
  }
  if (failure === 'policy') {
    return { title: ar ? 'لا يمكن استخدام الموقع في هذه الصفحة' : 'Location can’t be used on this page',
      steps: [ar ? 'اختر موقعك على الخريطة أو أدخل منطقتك؛ يعمل التوصيل بنفس الطريقة.' : 'Choose your spot on the map or enter your area; delivery works the same way.'] };
  }
  if (failure === 'unshared') {
    const device = env.platform === 'android'
      ? (ar ? 'شغّل «الموقع» من الإعدادات السريعة، وتأكد أن المتصفح مسموح له: الإعدادات ← التطبيقات ← المتصفح ← الأذونات ← الموقع.' : 'Switch on Location in quick settings, and allow your browser: Settings, Apps, your browser, Permissions, Location.')
      : env.platform === 'ios'
        ? (ar ? 'الإعدادات ← الخصوصية والأمان ← خدمات الموقع: شغّلها، ثم Safari Websites ← «أثناء استخدام التطبيق».' : 'Settings, Privacy & Security, Location Services: switch it on, then Safari Websites, While Using the App.')
        : (ar ? 'تأكد أن خدمة الموقع مفعّلة لمتصفحك في إعدادات الجهاز (Mac: الخصوصية والأمان ← خدمات الموقع؛ Windows: الخصوصية ← الموقع).' : 'Check that location is on for your browser in your computer’s settings (Mac: Privacy & Security, Location Services; Windows: Privacy, Location).');
    return { title: ar ? 'لم يشارك المتصفح موقعك' : 'Your browser didn’t share your location',
      steps: [ar ? 'اضغط «استخدام الموقع الحالي» مرة أخرى واختر «السماح» عند السؤال.' : 'Tap Use current location again and choose Allow when asked.', device,
        ar ? 'أو اختر موقعك على الخريطة.' : 'Or choose your spot on the map.'] };
  }
  if (failure === 'timeout' || failure === 'unavailable') {
    return { title: ar ? 'تعذر تحديد موقعك' : 'We could not find your location',
      steps: [ar ? 'تأكد من تشغيل خدمة الموقع (GPS) في هاتفك ثم حاول مرة أخرى.' : 'Make sure Location (GPS) is switched on for your phone, then try again.',
        ar ? 'أو اختر موقعك على الخريطة.' : 'Or choose your spot on the map.'] };
  }
  const title = ar ? 'الموقع محظور لهذا الموقع' : 'Location is blocked for this site';
  if (env.embedded) {
    return { title, steps: [
      ar ? 'أنت تفتح الموقع داخل متصفح تطبيق آخر، وهذه المتصفحات لا تسمح بالموقع.' : 'You opened this site inside another app’s built-in browser, which cannot share your location.',
      env.platform === 'ios' ? (ar ? 'اضغط على أيقونة المشاركة ثم «فتح في Safari».' : 'Tap the share icon, then Open in Safari.') : (ar ? 'اضغط على ⋮ ثم «فتح في Chrome».' : 'Tap ⋮, then Open in Chrome.'),
      ar ? 'أو اختر موقعك على الخريطة الآن.' : 'Or choose your spot on the map now.'] };
  }
  if (env.platform === 'android') {
    return { title, steps: env.installed ? [
      ar ? 'اضغط مطولاً على أيقونة التطبيق ← معلومات التطبيق ← الأذونات ← الموقع ← «السماح أثناء استخدام التطبيق».' : 'Long-press the app icon, then App info, Permissions, Location, and choose Allow while using the app.',
      ar ? 'إن كان الخيار مقفلاً: Chrome ← الإعدادات ← إعدادات الموقع ← الموقع ← اسمح لـ alminapharmacy.com.' : 'If it is locked: open Chrome, Settings, Site settings, Location, and allow alminapharmacy.com.',
      ar ? 'ارجع إلى هنا واضغط «استخدام موقعي الحالي».' : 'Come back here and tap Use my current location.'] : [
      ar ? 'اضغط على أيقونة القفل بجانب العنوان ← الأذونات ← الموقع ← السماح.' : 'Tap the lock icon next to the address, then Permissions, Location, and choose Allow.',
      ar ? 'إن لم يظهر ذلك: Chrome ← الإعدادات ← إعدادات الموقع ← الموقع ← اسمح لـ alminapharmacy.com.' : 'If that is missing: Chrome, Settings, Site settings, Location, and allow alminapharmacy.com.',
      ar ? 'تأكد أيضاً أن Chrome مسموح له بالموقع في الإعدادات ← التطبيقات ← Chrome ← الأذونات ← الموقع.' : 'Also check that Chrome itself is allowed to use location: Settings, Apps, Chrome, Permissions, Location.',
      ar ? 'ارجع إلى هنا واضغط «استخدام موقعي الحالي».' : 'Come back here and tap Use my current location.'] };
  }
  if (env.platform === 'ios') {
    return { title, steps: [
      ar ? 'الإعدادات ← الخصوصية والأمان ← خدمات الموقع ← شغّلها.' : 'Settings, Privacy & Security, Location Services, and switch it on.',
      env.installed ? (ar ? 'ثم اختر هذا التطبيق واختر «أثناء استخدام التطبيق».' : 'Then find this app in the list and choose While Using the App.') : (ar ? 'ثم Safari Websites ← «أثناء استخدام التطبيق».' : 'Then Safari Websites, and choose While Using the App.'),
      ar ? 'ارجع إلى هنا واضغط «استخدام موقعي الحالي».' : 'Come back here and tap Use my current location.'] };
  }
  return { title, steps: [
    ar ? 'اضغط على أيقونة القفل في شريط العنوان ← الموقع ← السماح، ثم أعد تحميل الصفحة.' : 'Click the lock icon in the address bar, set Location to Allow, then reload the page.',
    ar ? 'أو اختر موقعك على الخريطة.' : 'Or choose your spot on the map.'] };
}

export type PositionResult = { ok: true; latitude: number; longitude: number; accuracy: number } | { ok: false; failure: LocationFailure };

/** Whether this page may use location at all (Chromium). `null` when the browser cannot say. */
export function policyAllowsLocation(): boolean | null {
  try {
    const doc = document as Document & { permissionsPolicy?: { allowsFeature(name: string): boolean }; featurePolicy?: { allowsFeature(name: string): boolean } };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    return policy ? policy.allowsFeature('geolocation') : null;
  } catch { return null; }
}
type Fix = { coords: { latitude: number; longitude: number; accuracy: number } };
type Geo = { getCurrentPosition(ok: (position: Fix) => void, fail: (error: { code: number }) => void, options: PositionOptions): void };
export type PositionDeps = {
  geolocation: Geo | undefined; secure: boolean;
  policy: () => boolean | null; permission: () => Promise<PermissionState>;
  setTimer: (callback: () => void, ms: number) => unknown; clearTimer: (handle: unknown) => void;
};
function browserDeps(): PositionDeps {
  return { geolocation: 'geolocation' in navigator ? navigator.geolocation : undefined, secure: window.isSecureContext,
    policy: policyAllowsLocation, permission: permissionState,
    setTimer: (callback, ms) => setTimeout(callback, ms), clearTimer: handle => clearTimeout(handle as ReturnType<typeof setTimeout>) };
}
/** Precise GPS first, then — only when the device could not produce a fix (never after a refusal) — a quick network-based fix. */
const precise: PositionOptions = { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 };
const coarse: PositionOptions = { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 };

/** Why a refusal happened. Asked only after it failed, so nothing delays the browser prompt inside the tap. */
export async function classifyRefusal(deps: Pick<PositionDeps, 'policy' | 'permission'>): Promise<LocationFailure> {
  if (deps.policy() === false) return 'policy';
  return (await deps.permission()) === 'denied' ? 'denied' : 'unshared';
}

/** One tap, one request. Call it directly from a click handler (no await before it) so the browser may show its prompt. */
export function requestPosition(options: { timeoutMs?: number } = {}, deps: PositionDeps = browserDeps()): Promise<PositionResult> {
  return new Promise(resolve => {
    const geo = deps.geolocation;
    if (!geo) { resolve({ ok: false, failure: 'unsupported' }); return; }
    if (!deps.secure) { resolve({ ok: false, failure: 'insecure' }); return; }
    let done = false;
    const finish = (result: PositionResult) => { if (done) return; done = true; deps.clearTimer(guard); resolve(result); };
    // Some browsers do not count the time a permission prompt is open against the GPS timeout.
    const guard = deps.setTimer(() => finish({ ok: false, failure: 'timeout' }), options.timeoutMs ?? 30000);
    const fix = (position: Fix) => {
      const { latitude, longitude, accuracy } = position.coords;
      finish(Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
        ? { ok: true, latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : 0 } : { ok: false, failure: 'unavailable' });
    };
    const refused = () => {
      void classifyRefusal(deps).then(failure => {
        if (failure === 'policy') console.warn('Location is disabled by this page’s Permissions-Policy.');
        finish({ ok: false, failure });
      }, () => finish({ ok: false, failure: 'unshared' }));
    };
    const ask = (settings: PositionOptions, retry: boolean) => {
      try {
        geo.getCurrentPosition(fix, error => {
          if (error.code === 1) refused();
          else if (retry) ask(coarse, false);
          else finish({ ok: false, failure: error.code === 3 ? 'timeout' : 'unavailable' });
        }, settings);
      } catch { finish({ ok: false, failure: 'unavailable' }); }
    };
    ask(precise, true);
  });
}
/** A fix this loose cannot place a door; the customer is asked to move the pin. */
export const approximateMeters = 150;
