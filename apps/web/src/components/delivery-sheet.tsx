'use client';
import { customerRead, customerSessionEvent } from '../lib/account/session-hint';
import { Button } from './ui/button';
import { NativeSelect } from './ui/native-select';
import { Input } from './ui/input';
import { Field, FieldLabel, FieldGroup } from './ui/field';

import { t, emirateLabel, type Locale } from '../lib/i18n';
import { useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import { loadPart } from '../lib/load-part';
import { MapLoadFailure } from './load-failure';
import dynamic from 'next/dynamic';
import { deliveryDetailsMissing, deliveryEmirates, reverseLocationDtoSchema, deliveryCoverageDtoSchema, type ReverseLocation, type DeliveryCoverage } from '@almina/contracts';
import { areaEvent, savedArea, saveArea, savedPoint, savePoint, clearPoint, skipLocationPrompt, type DeliveryArea, type SavedPoint, type OpenDelivery } from '../lib/location/browser';
import { approximateMeters, browserEnvironment, guidanceFor, requestPosition, type Guidance } from '../lib/location/access';
import type { LocationPinMapProps, MapSettle, MapTarget } from './location-pin-map';
import { Icon } from './storefront-icon';
import { ArrowLeftIcon, ArrowPathIcon, ChevronRightIcon, CrosshairIcon, ExclamationTriangleIcon, MapIcon, MapPinIcon } from './storefront-icons';
/** Where the map opens when the shopper's own spot is unknown: on land in the middle of their emirate. Never a spot to deliver to,
 *  so it cannot be confirmed until the shopper moves the map. */
const emirateViews: Record<DeliveryArea['emirate'], { latitude: number; longitude: number; zoom: number }> = {
  'Ras al-Khaimah': { latitude: 25.7915, longitude: 55.9755, zoom: 14 }, 'Abu Dhabi': { latitude: 24.4539, longitude: 54.3773, zoom: 12 }, Dubai: { latitude: 25.205, longitude: 55.27, zoom: 12 },
  Sharjah: { latitude: 25.3463, longitude: 55.4209, zoom: 12 }, Ajman: { latitude: 25.4052, longitude: 55.5136, zoom: 13 }, 'Umm al-Quwain': { latitude: 25.5647, longitude: 55.5553, zoom: 13 }, Fujairah: { latitude: 25.1288, longitude: 56.3265, zoom: 13 },
};
const defaultView = emirateViews['Ras al-Khaimah'];
/** Further than a map that merely zoomed or settled, nearer than the next building. */
const movedMeters = 8;
const metersApart = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => {
  const y = (a.latitude - b.latitude) * 111320, x = (a.longitude - b.longitude) * 111320 * Math.cos(a.latitude * Math.PI / 180);
  return Math.hypot(x, y);
};
const LocationPinMap = dynamic(loadPart<{ default: ComponentType<LocationPinMapProps> }>(() => import('./location-pin-map'), { default: MapLoadFailure }), { ssr: false, loading: () => <div className="h-full min-h-60 w-full animate-pulse bg-surface motion-reduce:animate-none" aria-hidden="true" /> });
const copy = (ar: boolean) => ({
  useLocation: ar ? 'استخدام موقعي الحالي' : 'Use current location',
  finding: ar ? 'جارٍ تحديد موقعك…' : 'Finding your location…',
  chooseOnMap: ar ? 'اختيار الموقع على الخريطة' : 'Choose on map',
  orManual: ar ? 'أو أدخل منطقتك' : 'or enter your area',
  lede: ar ? 'نعرض لك خيارات التوصيل المتاحة في منطقتك.' : 'We show the delivery options available where you are.',
  saved: ar ? 'موقع التوصيل الحالي' : 'Current delivery location',
  browse: ar ? 'التصفح أولاً' : 'Browse first',
  pinOnlyTitle: ar ? 'هل الدبوس على المبنى الصحيح؟' : 'Is the pin on the right building?',
  confirmTitle: ar ? 'تأكيد موقع التوصيل' : 'Confirm delivery location',
  hereTitle: ar ? 'سيصلك طلبك هنا' : 'Your order will be delivered here',
  hereHint: ar ? 'حرّك الخريطة إلى موقعك بالضبط' : 'Move the map to your exact spot',
  placeFirst: ar ? 'حرّك الخريطة إلى مبناك' : 'Move the map to your building',
  askingLocation: ar ? 'اسمح بالوصول إلى موقعك لننقلك إليه مباشرة…' : 'Allow location and we’ll take you straight there…',
  locationOff: ar ? 'تعذر تحديد موقعك. حرّك الخريطة إلى مبناك.' : 'We couldn’t get your location. Move the map to your building.',
  back: ar ? 'رجوع' : 'Back',
  confirm: ar ? 'تأكيد الموقع' : 'Confirm location',
  zoomIn: ar ? 'قرّب الخريطة أكثر لتحديد موقعك بدقة.' : 'Zoom in more to place the pin exactly.',
  zoomHere: ar ? 'تكبير هنا' : 'Zoom in here',
  approximate: ar ? 'الموقع تقريبي. حرّك الخريطة ليستقر الدبوس على باب منزلك.' : 'Your location is approximate. Move the map so the pin sits on your door.',
  move: ar ? 'حرّك الخريطة ليستقر الدبوس على باب منزلك.' : 'Move the map so the pin sits on your door.',
  looking: ar ? 'جارٍ البحث عن العنوان…' : 'Finding the address…',
  outside: ar ? 'نوصل داخل الإمارات فقط. حرّك الدبوس إلى عنوان في الإمارات.' : 'We deliver within the UAE only. Move the pin to a UAE address.',
  busy: ar ? 'خدمة العنوان مشغولة. حاول مرة أخرى بعد لحظات.' : 'Address lookup is busy. Try again in a moment.',
  pinKept: ar ? 'لا يمكننا عرض اسم الشارع الآن. إذا كان الدبوس على مبناك، أكّد الموقع وسنستخدم العنوان الذي كتبته.' : 'We can’t show the street name right now. If the pin is on your building, confirm it and we’ll use the address you typed.',
  failed: ar ? 'تعذر قراءة هذا العنوان. حرّك الدبوس قليلاً أو أدخل منطقتك يدوياً.' : 'We could not read this address. Nudge the pin or enter your area manually.',
  retry: ar ? 'إعادة المحاولة' : 'Try again',
  covered: (minutes?: number, fee?: number) => ar
    ? `نوصل إلى هنا${minutes ? ` · حوالي ${minutes} دقيقة` : ''}${fee ? ` · رسوم التوصيل ${(fee / 100).toFixed(2)} د.إ` : fee === 0 ? ' · توصيل مجاني' : ''}`
    : `We deliver here${minutes ? ` · about ${minutes} min` : ''}${fee ? ` · delivery AED ${(fee / 100).toFixed(2)}` : fee === 0 ? ' · free delivery' : ''}`,
  freeIn: (km: number) => ar ? `توصيل مجاني هنا (ضمن ${km} كم)` : `Free delivery to this spot (within ${km} km)`,
  notCovered: ar ? 'هذا الموقع خارج منطقة التوصيل حالياً. حرّك الدبوس أو اختر منطقة أخرى.' : 'This spot is outside our delivery area right now. Move the pin or pick another area.',
  myAddresses: ar ? 'عناويني المحفوظة' : 'Your saved addresses',
  detailsTitle: ar ? 'تفاصيل العنوان' : 'Add address details',
  detailsLede: ar ? 'يساعد السائق على الوصول إليك بسرعة.' : 'This helps the rider find your door.',
  labelAs: ar ? 'احفظ كـ' : 'Save as',
  labels: ar ? { Home: 'المنزل', Work: 'العمل', Other: 'أخرى' } : { Home: 'Home', Work: 'Work', Other: 'Other' },
  building: ar ? 'المبنى أو الفيلا' : 'Building or villa',
  flat: ar ? 'رقم الشقة / الطابق' : 'Flat / floor',
  note: ar ? 'ملاحظات للسائق (اختياري)' : 'Note for the rider (optional)',
  saveAddress: ar ? 'حفظ العنوان' : 'Save address',
  skipDetails: ar ? 'تخطي الآن' : 'Skip for now',
  manualInstead: ar ? 'إدخال المنطقة يدوياً' : 'Enter area manually',
});
type Coverage = DeliveryCoverage;
/** A signed-in customer's saved address that carries a pin. Guests get a 401 and simply see no list. */
type BookAddress = { id: string; label: string; emirate: SavedPoint['emirate']; city: string; address: string; latitude: number; longitude: number; isDefault: boolean; building?:string; flat?:string; note?:string };
function bookFrom(raw: unknown): BookAddress[] {
  const rows = (raw as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(rows)) return [];
  const found: BookAddress[] = [];
  for (const row of rows as Record<string, unknown>[]) {
    const pin = row.coordinates as { latitude?: unknown; longitude?: unknown } | undefined;
    const emirate = deliveryEmirates.find(name => name === row.emirate);
    if (!emirate || typeof pin?.latitude !== 'number' || typeof pin.longitude !== 'number' || typeof row.id !== 'string' || typeof row.city !== 'string' || typeof row.address !== 'string') continue;
    found.push({ id: row.id, label: typeof row.label === 'string' && row.label ? row.label : 'Saved', emirate, city: row.city, address: row.address, latitude: pin.latitude, longitude: pin.longitude, isDefault: row.isDefault === true,building:typeof row.buildingname==='string'?row.buildingname:'',flat:typeof row.flatno==='string'?row.flatno:'',note:typeof row.note==='string'?row.note:'' });
  }
  return found.sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).slice(0, 3);
}
type Lookup = { state: 'idle' | 'zoom' | 'loading' | 'ok' | 'outside' | 'busy' | 'failed'; result?: ReverseLocation };
export type DeliverySheetProps = { locale?: Locale; openSignal: number; wanted?: OpenDelivery };
/** Loaded on demand by DeliveryLocation; each new `openSignal` opens the sheet. */
export default function DeliverySheet({ locale = 'en', openSignal, wanted = {} }: DeliverySheetProps) {
  const ar = locale === 'ar', c = copy(ar);
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef(0);
  const addressRequest=useRef(0);
  const [area, setArea] = useState<DeliveryArea | null>(null);
  const [point, setPoint] = useState<SavedPoint | null>(null);
  const [view, setView] = useState<'choose' | 'map' | 'details'>('choose');
  const [emirate, setEmirate] = useState<DeliveryArea['emirate']>('Ras al-Khaimah');
  const [city, setCity] = useState('');
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [guidance, setGuidance] = useState<Guidance | null>(null);
  const [approximate, setApproximate] = useState(false);
  const [start, setStart] = useState(defaultView);
  const [target, setTarget] = useState<MapTarget | undefined>();
  const [center, setCenter] = useState<MapSettle | null>(null);
  /** Where the app itself put the map. Until the shopper moves away from it (or it is their own location) nothing can be confirmed. */
  const [anchor, setAnchor] = useState<{ latitude: number; longitude: number } | null>(null);
  const [me, setMe] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const [asking, setAsking] = useState<'idle' | 'asking' | 'failed'>('idle');
  const latestCenter = useRef<MapSettle | null>(null);
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' });
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const cache = useRef(new Map<string, ReverseLocation>());
  const [draft, setDraft] = useState<{ label: 'Home' | 'Work' | 'Other'; building: string; flat: string; note: string }>({ label: 'Home', building: '', flat: '', note: '' });
  const [pending, setPending] = useState<SavedPoint | null>(null);
  const [book, setBook] = useState<BookAddress[]>([]);
  /** Delivery apps ask for the location as the map opens and move there. A spot already chosen is shown as it is. */
  function showMap(spot: { latitude: number; longitude: number } | null | undefined, near: DeliveryArea['emirate'] = 'Ras al-Khaimah') {
    const view = spot ? { latitude: spot.latitude, longitude: spot.longitude, zoom: 17 } : emirateViews[near] ?? defaultView;
    setGuidance(null); setMessage(''); setApproximate(false); setAsking('idle'); setMe(null);
    latestCenter.current = null; setStart(view); setAnchor(spot ? null : view); setCenter(null); setLookup({ state: spot ? 'loading' : 'zoom' }); setView('map');
    if (!spot) askForLocation(view);
  }
  /** Started in the same task as the tap that opened the map, so the browser may show its prompt. A refusal is not an error here. */
  function askForLocation(from: { latitude: number; longitude: number }) {
    const id = ++request.current;
    setAsking('asking');
    void requestPosition().then(found => {
      if (id !== request.current) return;
      if (found.ok) setMe({ latitude: found.latitude, longitude: found.longitude, accuracy: found.accuracy });
      const now = latestCenter.current;
      // Someone who already moved the map knows where they want it.
      if (now && metersApart(now, from) > movedMeters) { setAsking('idle'); return; }
      if (!found.ok) { setAsking('failed'); return; }
      setAsking('idle'); setAnchor(null); setApproximate(found.accuracy > approximateMeters);
      setTarget({ latitude: found.latitude, longitude: found.longitude, zoom: 17, nonce: Date.now() });
    });
  }
  function open() {
    const current=++addressRequest.current;setBook([]);
    const saved = savedArea(); setEmirate(saved?.emirate ?? 'Ras al-Khaimah'); setCity(saved?.city ?? '');
    setMessage(''); setGuidance(null); setView('choose'); setLookup({ state: 'idle' }); setDraft({ label: 'Home', building: '', flat: '', note: '' }); setPending(null);
    if (wanted.pinOnly) {
      // Straight to the map: the spot checkout already holds, else the saved one, else the city.
      showMap(wanted.start ?? savedPoint(), wanted.emirate ?? saved?.emirate);
    }
    dialog.current?.showModal();
    void customerRead('/api/customer/addresses').then(async response => { const rows=response.ok?bookFrom(await response.json()):[];if(current===addressRequest.current&&dialog.current?.open)setBook(rows); }).catch(() => {if(current===addressRequest.current)setBook([]);});
  }
  useEffect(() => {
    const requestState = request, addressState=addressRequest;
    const sync = () => { setArea(savedArea()); setPoint(savedPoint()); };
    queueMicrotask(sync); window.addEventListener(areaEvent, sync); window.addEventListener('storage', sync);
    return () => { addressState.current++;requestState.current++; window.removeEventListener(areaEvent, sync); window.removeEventListener('storage', sync); };
  }, []);
  useEffect(()=>{const changed=()=>{addressRequest.current++;setBook([]);};window.addEventListener(customerSessionEvent,changed);return()=>window.removeEventListener(customerSessionEvent,changed);},[]);
  // Each new signal from the header chip (or the first-visit prompt) opens the sheet once.
  // `wanted` arrives with the signal, so the signal alone decides when to open.
  useEffect(() => { if (openSignal > 0) queueMicrotask(open); }, [openSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The pin is somewhere the shopper chose, not just where the map happened to open. */
  const placed = !anchor || !!center && metersApart(center, anchor) > movedMeters;
  // Address lookup for whatever sits under the pin, once the map has been still for a moment (the lookup service allows one request a second).
  useEffect(() => {
    if (view !== 'map' || !center) return;
    if (center.zoom < 15) { queueMicrotask(() => setLookup({ state: 'zoom' })); return; }
    const key = `${center.latitude.toFixed(5)},${center.longitude.toFixed(5)}`;
    const hit = cache.current.get(key);
    if (hit) { queueMicrotask(() => setLookup({ state: 'ok', result: hit })); return; }
    const controller = new AbortController();
    queueMicrotask(() => setLookup({ state: 'loading' }));
    const timer = setTimeout(() => {
      void fetch('/api/checkout/location', { method: 'POST', credentials: 'same-origin', signal: controller.signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' },
        body: JSON.stringify({ latitude: center.latitude, longitude: center.longitude }) }).then(async response => {
        if (response.status === 422) { setLookup({ state: 'outside' }); return; }
        if (response.status === 429) { setLookup({ state: 'busy' }); return; }
        if (!response.ok) { setLookup({ state: 'failed' }); return; }
        const found = reverseLocationDtoSchema.parse(await response.json());
        cache.current.set(key, found); setLookup({ state: 'ok', result: found });
      }).catch(error => { if ((error as Error).name !== 'AbortError') setLookup({ state: 'failed' }); });
    }, 700);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [view, center]);
  // Delivery coverage for the same pin. It never calls the address service, so it can run beside the lookup. A failure just means "unchecked":
  // the order itself is still checked on the server.
  useEffect(() => {
    queueMicrotask(() => setCoverage(null));
    if (view !== 'map' || !center || center.zoom < 15) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch('/api/checkout/serviceability', { method: 'POST', credentials: 'same-origin', signal: controller.signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' },
        body: JSON.stringify({ latitude: center.latitude, longitude: center.longitude }) }).then(async response => {
        if (response.ok) setCoverage(deliveryCoverageDtoSchema.parse(await response.json()));
      }).catch(() => undefined);
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [view, center]);
  function close() { addressRequest.current++;setBook([]);request.current++; setWorking(false); dialog.current?.close(); }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { clearPoint(); saveArea({ emirate, city }); close(); } catch { setMessage(t(locale, 'areaSaveError')); }
  }
  // A refusal while the browser still says "prompt" means it never got to ask (an embedded browser, or Android's own Location permission for the
  // browser is off), which is the case that looks like "it did not even ask". It gets the same plain steps as a blocked site.
  function explainFailure(failure: Parameters<typeof guidanceFor>[0]) { setGuidance(guidanceFor(failure, browserEnvironment(), locale)); }
  /** Runs inside the tap handler, so the browser is allowed to show its native permission prompt. */
  async function locate(toMap: boolean) {
    if (working) return;
    const id = ++request.current; setAsking('idle');
    setWorking(true); setMessage(c.finding); setGuidance(null);
    const found = await requestPosition();
    if (id !== request.current) return;
    setWorking(false); setMessage('');
    if (!found.ok) { explainFailure(found.failure); return; }
    setApproximate(found.accuracy > approximateMeters); setAnchor(null); setMe({ latitude: found.latitude, longitude: found.longitude, accuracy: found.accuracy });
    if (toMap) { setStart({ latitude: found.latitude, longitude: found.longitude, zoom: 17 }); setCenter(null); setLookup({ state: 'loading' }); setView('map'); }
    else setTarget({ latitude: found.latitude, longitude: found.longitude, zoom: 17, nonce: Date.now() });
  }
  function chooseOnMap() {
    showMap(point, emirate);
  }
  function chooseBookAddress(item: BookAddress) {
    try { savePoint({ latitude: item.latitude, longitude: item.longitude, address: item.address, emirate: item.emirate, city: item.city,building:item.building??'',flat:item.flat??'',note:item.note??'' }); close(); } catch { setMessage(t(locale, 'areaSaveError')); }
  }
  /** The street name is a courtesy: the rider follows the pin. When checkout already holds a typed address, a lookup that is down or busy
   *  must not stop the order. A spot the service places outside the UAE is still refused. */
  const written = wanted.pinOnly && center && (lookup.state === 'busy' || lookup.state === 'failed')
    && !deliveryDetailsMissing({ coordinates: center }).includes('coordinates') ? wanted.written : undefined;
  const named = lookup.state === 'ok' ? lookup.result : written;
  function confirm() {
    if (!center || !canConfirm || !named) return;
    const spot = { latitude: center.latitude, longitude: center.longitude, address: named.address, emirate: named.emirate, city: named.city };
    if (wanted.pinOnly) { try { savePoint(spot); close(); } catch { setMessage(t(locale, 'areaSaveError')); } return; }
    setPending(spot);
    setView('details');
  }
  function saveDetails(withDetails: boolean) {
    if (!pending) return;
    // Empty values deliberately replace old details when editing the current point.
    const extra = withDetails ? { label: draft.label, building: draft.building.trim(), flat: draft.flat.trim(), note: draft.note.trim() } : {};
    try { savePoint({ ...pending, ...extra }); close(); } catch { setMessage(t(locale, 'areaSaveError')); }
  }
  const sheetClass = view === 'map'
    ? 'delivery-map-sheet fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col overflow-hidden rounded-none border-0 bg-white p-0 text-ink open:flex'
    // Zomato-style bottom sheet on phones (full width, floating close above), centred dialog from 600px. Sizing lives in storefront-system.css.
    : 'qc-sheet delivery-area-sheet';
  const canConfirm = placed && !!named && coverage?.status !== 'outside';
  /** One line at a time. Before the shopper has chosen a spot it says how to choose one, never the address of a place that is not theirs. */
  const advice = !placed && lookup.state !== 'outside'
    ? asking === 'asking' ? c.askingLocation : asking === 'failed' ? c.locationOff : lookup.state === 'zoom' ? c.zoomIn : c.move
    : lookup.state === 'loading' ? c.looking : lookup.state === 'outside' ? c.outside : written ? c.pinKept : lookup.state === 'busy' ? c.busy : lookup.state === 'failed' ? c.failed : lookup.state === 'zoom' ? c.zoomIn : c.move;
  const guidancePanel = guidance ? <div role="alert" className="mb-4 grid gap-2 rounded-xl bg-tint p-3 text-sm text-ink">
    <p className="m-0 flex items-start gap-2 font-semibold"><ExclamationTriangleIcon className="mt-0.5 size-5 shrink-0 text-pressed" aria-hidden="true" />{guidance.title}</p>
    <ol className="m-0 grid gap-1.5 ps-9 text-[13px] leading-5">{guidance.steps.map(step => <li key={step}>{step}</li>)}</ol>
  </div> : null;
  return <>
    <dialog ref={dialog} aria-labelledby="delivery-area-heading" onCancel={close} className={sheetClass}>
      {view !== 'map' ? <button type="button" className="qc-sheet-close" onClick={close} aria-label={t(locale,'areaClose')}><Icon name="close" /></button> : null}
      {view === 'details' ? <div className="qc-sheet-body grid gap-4">
        <div className="flex items-center gap-2"><Button variant="ghost" size="icon" shape="pill" type="button" onClick={() => setView('map')} aria-label={c.back}><ArrowLeftIcon className="size-5 rtl:rotate-180" aria-hidden="true" /></Button>
          <h2 id="delivery-area-heading" className="m-0 min-w-0 flex-1 text-xl">{c.detailsTitle}</h2></div>
        <div className="flex items-start gap-3 rounded-xl bg-surface p-3 text-sm"><span aria-hidden="true" className="mt-0.5 text-action-text"><Icon name="pin" /></span><span className="min-w-0"><strong className="block">{pending?.city}</strong><span className="line-clamp-2 text-[13px] text-muted">{pending?.address}</span></span></div>
        <p className="m-0 text-sm">{c.detailsLede}</p>
        <div role="radiogroup" aria-label={c.labelAs} className="flex gap-2">{(['Home', 'Work', 'Other'] as const).map(name => <button key={name} type="button" role="radio" aria-checked={draft.label === name} onClick={() => setDraft(current => ({ ...current, label: name }))}
          className={`min-h-11 flex-1 rounded-full border px-3 text-sm font-medium ${draft.label === name ? 'border-action bg-tint text-action-text' : 'bg-white'}`}>{c.labels[name]}</button>)}</div>
        <FieldGroup>
          <Field><FieldLabel htmlFor="dl-building">{c.building}</FieldLabel><Input id="dl-building" value={draft.building} maxLength={200} autoComplete="off" onChange={event => setDraft(current => ({ ...current, building: event.target.value }))} /></Field>
          <Field><FieldLabel htmlFor="dl-flat">{c.flat}</FieldLabel><Input id="dl-flat" value={draft.flat} maxLength={200} autoComplete="off" onChange={event => setDraft(current => ({ ...current, flat: event.target.value }))} /></Field>
          <Field><FieldLabel htmlFor="dl-note">{c.note}</FieldLabel><Input id="dl-note" value={draft.note} maxLength={1000} autoComplete="off" onChange={event => setDraft(current => ({ ...current, note: event.target.value }))} /></Field>
        </FieldGroup>
        {message ? <p role="status" className="m-0 text-sm">{message}</p> : null}
        <div className="grid gap-2"><Button type="button" className="min-h-12 w-full rounded-xl" onClick={() => saveDetails(true)}>{c.saveAddress}</Button>
          <Button variant="ghost" type="button" onClick={() => saveDetails(false)}>{c.skipDetails}</Button></div>
      </div> : view === 'map' ? <>
        <div className="flex items-center gap-2 bg-white px-1 py-2">
          <Button variant="ghost" size="icon" shape="pill" type="button" onClick={() => { setView('choose'); setGuidance(null); }} aria-label={c.back}><ArrowLeftIcon className="size-5 rtl:rotate-180" aria-hidden="true" /></Button>
          <h2 id="delivery-area-heading" className="m-0 min-w-0 flex-1 truncate text-center text-base font-semibold">{wanted.pinOnly ? c.pinOnlyTitle : c.confirmTitle}</h2>
          <Button variant="ghost" size="icon" shape="pill" type="button" onClick={close} aria-label={t(locale,'areaClose')}><Icon name="close" /></Button>
        </div>
        <div className="relative isolate min-h-0 flex-1">
          <LocationPinMap me={me} start={start} target={target} locale={locale} onMoving={() => { setLookup(current => current.state === 'ok' ? { state: 'loading' } : current); }} onSettle={next => { latestCenter.current = next; setCenter(next); }} hint={{ title: c.hereTitle, ...(placed ? {} : { detail: c.hereHint }) }} />
          <button type="button" disabled={working} onClick={() => { void locate(false); }}
            className="absolute bottom-12 left-1/2 z-[700] inline-flex h-11 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border bg-white px-4 text-sm font-semibold shadow-md">{working ? <ArrowPathIcon className="size-5 motion-safe:animate-spin" aria-hidden="true" /> : <CrosshairIcon className="size-5" aria-hidden="true" />}{c.useLocation}</button>
        </div>
        <div className="delivery-map-panel"><div className="mx-auto grid w-full max-w-lg gap-3">
          {guidancePanel}
          <div role="status" className="flex min-h-14 items-center gap-3 text-sm">
            <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface text-action-text">{lookup.state === 'loading' ? <ArrowPathIcon className="size-5 motion-safe:animate-spin" /> : <MapPinIcon className="size-6" />}</span>
            <span className="min-w-0">{placed && lookup.state === 'ok' && lookup.result ? <><strong className="block text-base">{lookup.result.city}</strong><span className="line-clamp-2 text-[13px] text-muted">{lookup.result.address}</span></> : advice}</span>
          </div>
          {placed && approximate && lookup.state !== 'zoom' ? <p role="status" className="m-0 text-[13px] text-muted">{c.approximate}</p> : null}
          {placed && lookup.state === 'ok' && coverage?.status === 'serviceable' ? <p role="status" className="m-0 text-[13px] font-medium text-action-text">{c.covered(coverage.estimatedMinutes, coverage.deliveryFeeMinor)}</p> : null}
          {placed && lookup.state === 'ok' && coverage?.freeDelivery?.inside && lookup.result?.emirate === coverage.freeDelivery.emirate ? <p role="status" className="m-0 text-[13px] font-medium text-action-text">{c.freeIn(coverage.freeDelivery.radiusKm)}</p> : null}
          {coverage?.status === 'outside' ? <p role="alert" className="m-0 text-[13px] font-medium text-error">{c.notCovered}</p> : null}
          {lookup.state === 'busy' || lookup.state === 'failed' ? <div className="flex flex-wrap gap-2">
            {lookup.state === 'busy' ? <Button variant="outline" type="button" onClick={() => setCenter(current => current ? { ...current } : current)}>{c.retry}</Button> : null}
            {written ? null : <Button variant="ghost" type="button" onClick={() => setView('choose')}>{c.manualInstead}</Button>}
          </div> : null}
          {message ? <p role="status" className="m-0 text-sm">{message}</p> : null}
          {lookup.state === 'zoom' && center
            ? <Button key="zoom" type="button" className="min-h-13 w-full rounded-xl" onClick={() => setTarget({ latitude: center.latitude, longitude: center.longitude, zoom: 17, nonce: Date.now() })}>{c.zoomHere}</Button>
            : <Button key="confirm" type="button" className="min-h-13 w-full rounded-xl" disabled={!canConfirm} onClick={confirm}>{placed ? c.confirm : c.placeFirst}</Button>}
        </div></div>
      </> : <div className="qc-sheet-body">
        <div aria-hidden="true" className="qc-sheet-grabber" />
        <h2 id="delivery-area-heading" className="qc-sheet-title">{t(locale,'areaHeading')}</h2>
        <p className="mt-0 text-sm">{c.lede}</p>
        {point ? <div className="qc-place qc-sheet-current"><MapPinIcon className="qc-place-icon" aria-hidden="true" /><span className="min-w-0"><span className="block text-xs text-muted">{c.saved}</span><strong className="block">{point.label ? `${c.labels[point.label]} · ` : ''}{point.city}</strong><span className="line-clamp-2 text-[13px] text-muted">{[point.building, point.flat].filter(Boolean).join(', ')}{point.building || point.flat ? ' · ' : ''}{point.address}</span></span><Button type="button" variant="ghost" size="sm" onClick={()=>{setPending(point);setDraft({label:point.label??'Home',building:point.building??'',flat:point.flat??'',note:point.note??''});setView('details');}}>{ar?'تعديل':'Edit'}</Button></div> : null}
        {book.length ? <div className="mb-4 grid gap-2" role="group" aria-label={c.myAddresses}>
          <span className="text-xs font-semibold text-muted">{c.myAddresses}</span>
          {book.map(item => <button key={item.id} type="button" onClick={() => chooseBookAddress(item)} className="flex min-h-12 w-full items-start gap-3 rounded-xl border bg-white p-3 text-start text-sm">
            <span aria-hidden="true" className="mt-0.5 text-action-text"><Icon name="pin" /></span>
            <span className="min-w-0"><strong className="block">{item.label}</strong><span className="line-clamp-2 text-[13px] text-muted">{item.address}</span></span></button>)}
        </div> : null}
        {/* Zomato "Add Address": two list rows rather than a stack of large buttons. */}
        <div className="qc-choices">
          <button type="button" className="qc-choice" onClick={() => { void locate(true); }} disabled={working} aria-busy={working}>{working ? <ArrowPathIcon className="qc-choice-icon motion-safe:animate-spin" aria-hidden="true" /> : <CrosshairIcon className="qc-choice-icon" aria-hidden="true" />}<span className="qc-choice-text"><strong>{working ? t(locale,'areaFindingButton') : c.useLocation}</strong></span><ChevronRightIcon className="qc-choice-chevron rtl:rotate-180" aria-hidden="true" /></button>
          <button type="button" className="qc-choice" onClick={chooseOnMap} disabled={working}><MapIcon className="qc-choice-icon" aria-hidden="true" /><span className="qc-choice-text"><strong>{c.chooseOnMap}</strong></span><ChevronRightIcon className="qc-choice-chevron rtl:rotate-180" aria-hidden="true" /></button>
        </div>
        <div className="mt-3">{guidancePanel}{message ? <p role="status" className="my-3 text-sm">{message}</p> : null}</div>
        <div className="my-4 flex items-center gap-3 text-xs text-muted" aria-hidden="true"><span className="h-px flex-1 bg-divider" />{c.orManual}<span className="h-px flex-1 bg-divider" /></div>
        <form onSubmit={submit}><FieldGroup className="grid gap-4"><Field><FieldLabel htmlFor="delivery-location-field-1">{t(locale,'areaEmirate')}</FieldLabel><NativeSelect id="delivery-location-field-1" value={emirate} onChange={event => setEmirate(event.target.value as DeliveryArea['emirate'])} autoComplete="address-level1" disabled={working}>{deliveryEmirates.map(value => <option key={value} value={value}>{emirateLabel(locale,value)}</option>)}</NativeSelect></Field><Field><FieldLabel htmlFor="delivery-location-field-2">{t(locale,'areaCity')}</FieldLabel><Input id="delivery-location-field-2" value={city} onChange={event => setCity(event.target.value)} maxLength={200} autoComplete="address-level2" required placeholder={t(locale,'areaExample')} disabled={working} /></Field><Button type="submit" variant="outline" disabled={working}>{t(locale,'areaSave')}</Button></FieldGroup></form>
        {!area ? <button type="button" className="mt-3 min-h-11 w-full rounded-lg border-0 bg-transparent text-sm font-semibold underline underline-offset-4" onClick={() => { skipLocationPrompt(); close(); }}>{c.browse}</button> : null}
        <p className="mt-4 mb-0 text-xs">{t(locale,'areaStored')}</p>
        <details className="mt-2 text-xs"><summary className="cursor-pointer py-2">{t(locale,'areaData')}</summary><p>{t(locale,'areaPrivacy')}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">{t(locale,'areaAttribution')}</a>.</p></details>
      </div>}
    </dialog>
  </>;
}
