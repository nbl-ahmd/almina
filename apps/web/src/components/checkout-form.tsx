'use client';
import { customerRead } from '../lib/account/session-hint';
import { CurrencyAmount } from './currency-amount';
import { CouponField } from './coupon-field';
import { AfterOrderOffers } from './after-order-offers';
import { couponError, couponRateLimited, onlyOffers, readCoupon, saveCoupon } from '../lib/checkout/coupon';
import { DeliveryPinPicker } from './delivery-pin-picker';
import type { DeliveryPoint } from '@almina/contracts';
import {searchAttributions,reportSearchEvent} from '../lib/search/attribution';
import { orderSource } from '../lib/attribution/order-source';
import { track, metaSignalForOrder } from '../lib/analytics/client';
import { clearDraft, clearPending, readPending, saveDraft, savePending, takeDraft, wasPaid } from '../lib/checkout/pending';
import { CheckoutFailure, sendCheckoutRequest as send } from '../lib/checkout/send';
import { Input } from './ui/input';
import { GoogleCustomerReviews } from './google-customer-reviews';
import type { GoogleCommerceConfiguration, ReviewReceipt } from '../lib/google/commerce';
import { Button } from './ui/button';
import { CheckoutProgress, PaymentChoices, SecureCheckoutLabel, ConfirmationMark } from './checkout-ui';
import { ProductImage } from './product-image';
import { loadCart } from '../app/(storefront)/cart/actions';
import { detailErrors, pinNeeded, detailError, detailFields, normalizeContactNumbers, type DetailField } from '../lib/checkout/validation';
import { ContactNumbers, contactNumbers, type ContactNumbersValue } from './phone-field';
import { formatPhone } from '@almina/contracts/phone';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, LockClosedIcon, ArrowLeftIcon, ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon, BellSlashIcon, CrosshairIcon, DoorIcon, MapIcon, MapPinIcon, PhoneSlashIcon, RiderIcon, ShieldCheckIcon, UserCircleIcon } from './storefront-icons';
import { NativeSelect } from './ui/native-select';
import { Field, FieldLabel, FieldDescription } from './ui/field';
import { Checkbox } from './ui/checkbox';
import { consentCopy } from '../lib/account/consent-copy';
import { emirateLabel } from '../lib/i18n';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CheckoutSkeleton, EmptyCart } from './purchase-states';
import { OrderPlacedCelebration } from './order-celebration';
import { primeAudio } from '../lib/ui/celebration';
import Link from './app-link';
import { customerInputSchema, deliveryDetailsMissing, checkoutDtoSchema, stripeCheckoutDtoSchema, quoteDtoSchema, type CheckoutInput, type Quote } from '@almina/contracts';
import { Icon } from './storefront-icon';
import { beforeRefreshEvent } from '../lib/load-part';
import { noteWithInstructions, offeredInstructions, splitInstructions, type DeliveryInstruction } from '../lib/delivery-instructions';
import { areaEvent, openDelivery, savedArea, savedPoint, savePoint } from '../lib/location/browser';
import { browserEnvironment, guidanceFor, requestPosition, type Guidance } from '../lib/location/access';
import { z } from 'zod';
import { storedCart, saveCart } from '../lib/catalog/browser-cart';
import { recordCommerceEvent } from '../lib/telemetry/browser';
import { purchaseDetails } from '../lib/analytics/purchase';
import { deliveryEmirates, rakDeliveryAreas, reverseLocationDtoSchema } from '@almina/contracts';
import { t, tf, itemCountText, type Locale } from '../lib/i18n';

const emirates = deliveryEmirates;
const instructionIcons = { bell: BellSlashIcon, call: PhoneSlashIcon, door: DoorIcon };
function errorMessages(locale: Locale): Record<string, string> {
  return {
    DELIVERY_LOCATION_REQUIRED: locale==='ar'?'حدد دبوس التوصيل للتحقق من التغطية.':'Choose a delivery pin to check coverage.',
    ADDRESS_NOT_SERVICEABLE: t(locale, 'checkoutErrorAddressNotServiceable'),
    VOUCHER_UNAVAILABLE: t(locale, 'checkoutErrorVoucherUnavailable'),
    VOUCHER_MINIMUM: t(locale, 'checkoutErrorVoucherMinimum'),
    PRICE_CHANGED: t(locale, 'checkoutErrorPriceChanged'),
    INSUFFICIENT_STOCK: t(locale, 'checkoutErrorInsufficientStock'),
    PRODUCT_UNAVAILABLE: t(locale, 'checkoutErrorProductUnavailable'),
    MINIMUM_ORDER: t(locale, 'checkoutErrorMinimumOrder'),
    COMMERCE_UNAVAILABLE: t(locale, 'checkoutErrorCommerceUnavailable'),
    INVALID_REQUEST: t(locale, 'checkoutErrorInvalidRequest'),
    INVALID_TRANSITION: locale==='ar'?'انتهى هذا الدفع. راجع الطلب للبدء مجدداً.':'This checkout has ended. Review your order to start again.',
    UNAUTHORIZED: t(locale, 'checkoutErrorUnauthorized'),
    RATE_LIMITED: t(locale, 'checkoutErrorRateLimited'),
  };
}
const inputMessages = (locale: Locale): Record<InputCode, string> => ({
  CART_EMPTY: t(locale, 'checkoutErrorCartEmpty'),
  CART_CHANGED: t(locale, 'checkoutErrorCartChanged'),
});
const currencyFormat = (locale: Locale) => new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', { style: 'currency', currency: 'AED' });
/** The delivery spot saved on this device, as one comparable value. */
const placeKey = () => { const point = savedPoint(); return point ? `${point.latitude},${point.longitude}` : ''; };
const acknowledgment = z.object({ quote: quoteDtoSchema, quoteHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
type Reviewed = z.infer<typeof acknowledgment> & { customer: CheckoutInput['customer']; items: CheckoutInput['items'];voucherCode?:string; couponCode?:string };
type SavedDeliveryAddress={coordinates?:DeliveryPoint;id:string;label:string;name:string;mobile:string;whatsapp?:string;emirate:string;city:string;address:string;buildingname:string;flatno:string;note:string;maplink:string;isDefault:boolean};
type InputCode = 'CART_EMPTY' | 'CART_CHANGED';
class InputError extends Error {
  constructor(readonly code: InputCode) { super(code); }
}
/** Analytics receives the refusal reason only, never what was typed. */
const failureDetails = (failure: unknown) => failure instanceof CheckoutFailure ? { error_code: failure.code } : {};

/** Only presentation fields: the server still validates the submitted address and coverage. */
function fillPointFields(form:HTMLFormElement,saved:NonNullable<ReturnType<typeof savedPoint>>,announce:boolean){
  for(const [name,value] of Object.entries({buildingname:saved.building,flatno:saved.flat,note:saved.note})){
    const field=form.elements.namedItem(name);
    if(field instanceof HTMLInputElement&&(announce||!field.value))field.value=value??'';
  }
}

export function CheckoutForm({ locale = 'en', stripeMode='off',stripeTestMode=true, googleReviews, nonce }: { locale?: Locale; stripeMode?:'off'|'test'|'live';stripeTestMode?:boolean; googleReviews?: GoogleCommerceConfiguration; nonce?: string | undefined }) {
  const stripeEnabled=stripeMode!=='off';
  const ar=locale==='ar', consent=consentCopy(locale);
  const [stage,setStage]=useState<'details'|'payment'>('details');
  const [reviewFocusRequest, setReviewFocusRequest] = useState(0);
  const [fieldErrors,setFieldErrors]=useState<Partial<Record<DetailField,string>>>({});
  const [validationAttempt,setValidationAttempt]=useState(0);
  const [keyboardOpen,setKeyboardOpen]=useState(false);
  const stepHeading=useRef<HTMLHeadingElement>(null);
  const [basket,setBasket]=useState<Awaited<ReturnType<typeof loadCart>>['items']>([]);
  const [basketReady,setBasketReady]=useState(false);
  const [basketCount,setBasketCount]=useState(0);
  const started=useRef(false);
  useEffect(()=>{if(started.current||!basketReady||!basketCount)return;started.current=true;track('checkout_started',{item_count:basketCount});},[basketReady,basketCount]);
  const [basketError,setBasketError]=useState('');
  const [orderExpanded,setOrderExpanded]=useState(false);
  const [basketOpen,setBasketOpen]=useState(false);
  const formatted = (minor: number) => currencyFormat(locale).format(minor / 100);
  // Displayed amounts use the shared dirham mark with a spoken AED alternative; formatted() stays for text labels.
  const amount = (minor: number) => <CurrencyAmount value={minor / 100} locale={locale} />;
  const errors = errorMessages(locale);
  const inputs = inputMessages(locale);
  const form = useRef<HTMLFormElement|null>(null);
  const deferredPoint=useRef<{saved:NonNullable<ReturnType<typeof savedPoint>>;announce:boolean}|null>(null);
  const attachForm=useCallback((node:HTMLFormElement|null)=>{form.current=node;if(node&&deferredPoint.current){const {saved,announce}=deferredPoint.current;deferredPoint.current=null;fillPointFields(node,saved,announce);}},[]);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const locationRequest = useRef(0);
  const [locating, setLocating] = useState(false);
  const [maplink, setMaplink] = useState('');
  const [coordinates,setCoordinates]=useState<DeliveryPoint|null>(null);
  const [locationMessage, setLocationMessage] = useState('');
  const [locationGuidance, setLocationGuidance] = useState<Guidance | null>(null);
  const [locationTone, setLocationTone] = useState<'info' | 'success' | 'warning' | 'error'>('info');
  const say = (message: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => { setLocationMessage(message); setLocationTone(tone); };
  const [delivery, setDelivery] = useState({ address: '', emirate: 'Ras al-Khaimah', city: '' });
  const [reviewReceipt, setReviewReceipt] = useState<ReviewReceipt | null>(null);
  const [paymentMethod,setPaymentMethod]=useState('cash');
  const [voucherCode,setVoucherCode]=useState('');
  const [couponCode, setCouponCode] = useState('');
  /** Set when the server refuses a code because the session has ended since the page loaded. */
  const [couponSignedOut, setCouponSignedOut] = useState(false);
  /** Why the code just tried was refused. It belongs to the coupon box: the order itself is still fine. */
  const [couponRefusal, setCouponRefusal] = useState('');
  const [savedAddresses,setSavedAddresses]=useState<SavedDeliveryAddress[]>([]);
  const [addressesLoaded,setAddressesLoaded]=useState(false);
  const [account,setAccount]=useState<{email:string;name?:string;mobile?:string;whatsapp?:string;marketingEmail?:boolean;marketingWhatsapp?:boolean}|null>(null);
  // Offer opt-ins: unticked until the shopper chooses. Sent only when ticked, and never withdraw an earlier choice.
  const [optIn,setOptIn]=useState({email:false,whatsapp:false});
  const [accountChecked,setAccountChecked]=useState(false);
  const [selectedSaved,setSelectedSaved]=useState('');
  const [contactEditing,setContactEditing]=useState(false);
  const [contact,setContact]=useState({name:'',email:''});
  const [numbers,setNumbers]=useState<ContactNumbersValue>({mobile:'',whatsapp:null});
  const [manualOpen,setManualOpen]=useState(false);
  /** True when the pin and the emirate were filled together (location lookup, saved place), so another emirate means another place. */
  const pinFilledEmirate=useRef(false);
  const [addressDetails,setAddressDetails]=useState('');
  /** The chosen place already carries its building, so those fields stay folded until the customer wants them. */
  const [placeComplete,setPlaceComplete]=useState(false);
  const [detailsOpen,setDetailsOpen]=useState(false);
  const [recoveryBlocked,setRecoveryBlocked]=useState(false);
  const [ready, setReady] = useState(false);
  const [working, setWorking] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const endCelebration = useCallback(() => setCelebrating(false), []);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState<Reviewed | null>(null);
  const [attempt, setAttempt] = useState<CheckoutInput | null>(null);
  // Details brought back from a card payment that did not go through; they only pre-fill the form.
  const [draft, setDraft] = useState<CheckoutInput['customer'] | null>(null);
  /** The shopper could not set a pin and chose to have the pharmacy confirm the spot. Offered only after a try has failed. */
  const [pinHelp, setPinHelp] = useState(false);
  const [instructions, setInstructions] = useState<DeliveryInstruction[]>([]);
  /** The pin came from the device, which can be a street off, or be where the shopper is rather than where the order goes. */
  const [devicePin, setDevicePin] = useState(false);
  /** The map was opened just for the pin: what is typed stays. */
  const pinOnly = useRef(false);
  /** Saving the device's own spot announces a change of place too; that one still needs checking. */
  const savingDevicePin = useRef(false);
  const [result, setResult] = useState<z.infer<typeof checkoutDtoSchema> | null>(null);
  type Receipt = { lines: { productId: string; name: string; variantLabel?: string | null | undefined; quantity: number; lineTotalMinor: number; image: string }[]; address: string; payment: string; minutes?: number | undefined; customerName: string; email: string };
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  useEffect(() => {
    // Errors sit under their own fields (Talabat/1mg); the first invalid field takes focus so its message is read out.
    if(!validationAttempt)return;
    const invalid=detailFields.filter(name=>fieldErrors[name]);
    if(invalid.length)focusDetails(invalid);
  },[validationAttempt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{function update(){const target=document.activeElement;setKeyboardOpen(!!(target instanceof HTMLInputElement&&target.type!=='radio'&&form.current?.contains(target)&&window.visualViewport&&window.visualViewport.height<window.innerHeight*.8));}window.visualViewport?.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update);return()=>{window.visualViewport?.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update);};},[]);
  useEffect(()=>{
    function back(){setStage(window.location.hash==='#payment'?'payment':'details');}
    window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back);
  },[]);
  useEffect(()=>{let active=true,revision=0;async function refresh(){const current=++revision;try{const lines=storedCart();if(active)setReviewed(previous=>previous&&JSON.stringify(previous.items)!==JSON.stringify(lines.map(line=>({productId:line.id,quantity:line.quantity})))?null:previous);if(active)setBasketCount(lines.reduce((sum,line)=>sum+line.quantity,0));const result=await loadCart(lines);if(active&&current===revision){setBasket(result.items);setBasketError(result.error??'');}}catch{if(active)setBasketError(t(locale,'cartReadError'));}finally{if(active&&current===revision)setBasketReady(true);}}void refresh();window.addEventListener('storage',refresh);window.addEventListener('almina-cart-change',refresh);return()=>{active=false;window.removeEventListener('storage',refresh);window.removeEventListener('almina-cart-change',refresh);};},[locale]);
  useEffect(() => {
    // The response lives below the form on phones. Reveal it without animating
    // the user's working fields or requiring them to hunt for the next action.
    const target = error ? feedback.current : null;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    // Only when a message appears: editing a field drops the review, and must not pull the focus out of that field.
  }, [error]);
  useEffect(() => { if (result) confirmation.current?.focus(); }, [result]);
  useEffect(() => {
    if (!reviewFocusRequest || stage !== 'payment') return;
    // Focus after React attaches the payment-stage heading, rather than racing a frame before commit.
    const mobile = window.matchMedia('(max-width: 1023px)').matches;
    const target = mobile ? stepHeading.current : summary.current;
    target?.focus({ preventScroll: true });
    if (mobile) target?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [reviewFocusRequest, stage]);
  /** The spot confirmed in the "Where are we delivering?" sheet becomes the checkout address, so nobody types it twice. Typed values are
   *  only replaced when the customer chose a new place in the sheet (announce), never silently on page load over their own edits. */
  /** Queue presentation fields until the form mounts; a slow account read must not lose or overwrite them. */
  function fillPointDetails(saved:NonNullable<ReturnType<typeof savedPoint>>,announce:boolean){
    setAddressDetails([saved.building,saved.flat,saved.note].filter(Boolean).join(', '));setPlaceComplete(!!saved.building?.trim());setDetailsOpen(false);
    if(form.current)fillPointFields(form.current,saved,announce);
    else deferredPoint.current={saved,announce};
  }
  function applySavedPoint(announce: boolean) {
    const saved = savedPoint();
    if(attempt)return;
    if(!saved){
      if(announce){deferredPoint.current=null;const area=savedArea();setDelivery({address:'',emirate:area?.emirate??'Ras al-Khaimah',city:area?.city??''});setCoordinates(null);setMaplink('');setSelectedSaved('');setReviewed(null);setAddressDetails('');setPlaceComplete(false);for(const name of ['buildingname','flatno','note'])setField(name,'');}
      return;
    }
    setManualOpen(false);
    setDelivery({ address: saved.address, emirate: saved.emirate, city: saved.city });
    setCoordinates({ latitude: saved.latitude, longitude: saved.longitude });
    pinFilledEmirate.current=true;
    setMaplink(`https://www.google.com/maps/search/?api=1&query=${saved.latitude},${saved.longitude}`);
    setReviewed(null);
    fillPointDetails(saved, announce);
    if (announce) say(ar ? 'تم استخدام موقع التوصيل المحفوظ. أضف المبنى ورقم الشقة.' : 'Using your saved delivery location. Add your building and flat details.', 'success');
  }
  useEffect(() => {
    let active = true;
    const requestState = locationRequest;
    void Promise.resolve().then(() => {
      if (!active) return;
      setCouponCode(readCoupon());
      try {
        const area = savedArea();
        if (area) setDelivery(previous => ({ ...previous, city: area.city, emirate: area.emirate }));
        const stored = readPending();
        // A confirmed payment keeps its receipt in this tab but no longer holds checkout.
        const value = stored && wasPaid(stored) ? null : stored;
        if (value) {
          if (!value.acceptedQuoteHash) throw new Error('Missing acknowledgment');
          // A card order exists only once payment is confirmed, so its outcome is shown on the payment screen, never here.
          if (value.customer.payment === 'stripe') { window.location.replace('/checkout/stripe'); return; }
          setInstructions(splitInstructions(value.customer.note).picked);
          setAttempt(value); setNumbers(contactNumbers(value.customer)); setStage('payment'); setPaymentMethod(value.customer.payment); setDelivery({address:value.customer.address,emirate:value.customer.emirate,city:value.customer.city});setMaplink(value.customer.maplink);setCoordinates(value.customer.coordinates??null);
        } else {
          const draft = takeDraft(), split = draft ? splitInstructions(draft.customer.note) : null, kept = draft && split ? { ...draft.customer, note: split.note } : undefined;
          if (split) setInstructions(split.picked);
          if (!kept) applySavedPoint(false);
          if (kept) { setAddressDetails([kept.buildingname,kept.flatno,kept.note].filter(Boolean).join(', '));setDraft(kept); setNumbers(contactNumbers(kept)); setPaymentMethod(kept.payment); setDelivery({address:kept.address,emirate:kept.emirate,city:kept.city});setMaplink(kept.maplink);setCoordinates(kept.coordinates??null);
            // Reviewed without a pin before: that was already settled.
            if (draft?.place !== undefined && !kept.coordinates) setPinHelp(true);
            if (draft?.place !== undefined && savedPoint() && draft.place !== placeKey()) applySavedPoint(true); }
        }
      } catch { setRecoveryBlocked(true);setError(t(locale, 'checkoutRecoverError')); }
      setReady(true);
    });
    return () => {
      active = false;
      requestState.current++;
    };
  // One-shot recovery: re-running on a language switch would reset typed delivery details.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The browser's Back button can restore this page from memory after leaving for the card provider.
  useEffect(() => {
    function restored(event: PageTransitionEvent) {
      if (!event.persisted) return;
      try { const value = readPending(); if (value && value.customer.payment === 'stripe' && !wasPaid(value)) window.location.replace('/checkout/stripe'); }
      catch { window.location.reload(); }
    }
    window.addEventListener('pageshow', restored); return () => window.removeEventListener('pageshow', restored);
  }, []);
  /** The spot chosen for an address that is already written. Another emirate means another place, so that one replaces the address. */
  function placeChanged() {
    const spot = savedPoint();
    setDevicePin(savingDevicePin.current); savingDevicePin.current = false;
    if (!pinOnly.current) { applySavedPoint(true); return; }
    if (!spot || attempt) return;
    pinOnly.current = false;
    if (spot.emirate !== form.current?.querySelector<HTMLSelectElement>('[name="emirate"]')?.value) { applySavedPoint(true); return; }
    setCoordinates({ latitude: spot.latitude, longitude: spot.longitude }); setMaplink(`https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}`);
    pinFilledEmirate.current = false; setReviewed(null); setManualOpen(true);
    say(ar ? 'تم تحديد موقعك. راجع الطلب للمتابعة.' : 'Location set. Review your order to continue.', 'success');
  }
  function askForPin() { pinOnly.current = true; const emirate = deliveryEmirates.find(name => name === delivery.emirate); const address = delivery.address.trim(), city = delivery.city.trim(); openDelivery({ pinOnly: true, ...(coordinates ? { start: coordinates } : {}), ...(emirate ? { emirate } : {}), ...(emirate && address && city ? { written: { address, city, emirate } } : {}) }); }
  useEffect(() => { const onChange = () => placeChanged(); window.addEventListener(areaEvent, onChange); return () => window.removeEventListener(areaEvent, onChange); }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{let active=true;
    void customerRead('/api/customer/me').then(async response=>{if(!response.ok)return;const payload=await response.json() as {data?:{email?:string;name?:string;mobile?:string;whatsapp?:string;marketingEmail?:boolean;marketingWhatsapp?:boolean}};if(active&&typeof payload.data?.email==='string')setAccount({email:payload.data.email,...(payload.data.name?{name:payload.data.name}:{}),...(payload.data.mobile?{mobile:payload.data.mobile}:{}),...(payload.data.whatsapp?{whatsapp:payload.data.whatsapp}:{}),marketingEmail:payload.data.marketingEmail===true,marketingWhatsapp:payload.data.marketingWhatsapp===true});}).catch(()=>{}).finally(()=>{if(active)setAccountChecked(true);});
    void customerRead('/api/customer/addresses').then(async response=>{if(!response.ok)return;const payload=await response.json() as {data?:SavedDeliveryAddress[]};if(active&&Array.isArray(payload.data))setSavedAddresses(payload.data);}).catch(()=>{}).finally(()=>{if(active)setAddressesLoaded(true);});
    return()=>{active=false;};},[]);
  // Checkout is open to everyone. Signing in is offered in the form, never required, and missing profile details are typed there too.
  const guestCounted=useRef(false);
  useEffect(()=>{
    if(guestCounted.current||!ready||!accountChecked||account||attempt||recoveryBlocked||!basketReady||!basketCount)return;
    guestCounted.current=true;track('checkout_guest_continued');
  },[ready,accountChecked,account,attempt,recoveryBlocked,basketReady,basketCount]);
  function setField(name:string,value:string,onlyIfEmpty=false){const field=form.current?.elements.namedItem(name);if(field instanceof HTMLInputElement&&(!onlyIfEmpty||!field.value))field.value=value;}
  function readContact(){const f=form.current;const get=(name:string)=>{const field=f?.elements.namedItem(name);return field instanceof HTMLInputElement?field.value.trim():'';};setContact({name:get('name'),email:get('email')});}
  function applySavedAddress(id:string,quiet=false){const saved=savedAddresses.find(item=>item.id===id);if(!saved||!form.current)return;setSelectedSaved(id);setDelivery({address:saved.address,emirate:saved.emirate,city:saved.city});setMaplink(saved.coordinates?`https://www.google.com/maps/search/?api=1&query=${saved.coordinates.latitude},${saved.coordinates.longitude}`:saved.maplink);setCoordinates(saved.coordinates??null);pinFilledEmirate.current=true;if(!quiet)say(t(locale, 'checkoutSavedApplied'), 'success');for(const [name,value] of Object.entries({name:saved.name,buildingname:saved.buildingname,flatno:saved.flatno,note:saved.note}))setField(name,value);setNumbers(contactNumbers(saved));setReviewed(null);readContact();setAddressDetails([saved.buildingname,saved.flatno,saved.note].filter(Boolean).join(', '));setPlaceComplete(!!saved.buildingname?.trim());setDetailsOpen(false);setManualOpen(false);}
  // A signed-in customer is not asked again for what we already hold: their e-mail comes from the account, name and mobile from their default
  // saved address, and that address is used unless they picked a different spot on this device.
  useEffect(()=>{
    if(!account||!addressesLoaded||!ready||attempt||draft)return;
    const timer=setTimeout(()=>{
      setField('email',account.email,true);setField('name',account.name??'',true);setNumbers(current=>current.mobile?current:contactNumbers(account));
      const preferred=savedAddresses.find(item=>item.isDefault)??savedAddresses[0];
      if(preferred){
        setField('name',preferred.name,true);setNumbers(current=>current.mobile?current:contactNumbers(preferred));
        if(!savedPoint()&&!form.current?.querySelector<HTMLInputElement>('[name="address"]')?.value)applySavedAddress(preferred.id,true);
        else setSelectedSaved(previous=>previous);
      }
      readContact();
    },0);
    return()=>clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[account,addressesLoaded,ready]);
  function locate() {
    if (busy.current || attempt || locating) return;
    setReviewed(null);
    const request = ++locationRequest.current;
    setLocationGuidance(null);
    // Started before any await, inside the tap, so the browser may show its permission prompt. The shared helper retries
    // with a quick network fix when GPS cannot answer, and tells a site block apart from location being off on the device.
    const position = requestPosition();
    setLocating(true);
    say(t(locale, 'checkoutLocationWaiting'));
    function finish(message: string, tone: 'success' | 'warning' | 'error' = 'error') {
      if (request !== locationRequest.current) return false;
      locationRequest.current++;
      setLocating(false);
      say(message, tone);
      return true;
    }
    void position.then(found => {
      if (request !== locationRequest.current) return;
      if (!found.ok) {
        if (found.failure === 'unsupported' || found.failure === 'insecure') { finish(t(locale, 'checkoutLocationUnavailableBrowser')); return; }
        if (found.failure === 'denied' || found.failure === 'unshared' || found.failure === 'policy') setLocationGuidance(guidanceFor(found.failure, browserEnvironment(), locale));
        finish(found.failure === 'denied' || found.failure === 'unshared' || found.failure === 'policy' ? t(locale, 'checkoutLocationDenied')
          : found.failure === 'timeout' ? t(locale, 'checkoutLocationTimeout')
          : t(locale, 'checkoutLocationNotFound'));
        return;
      }
      const { latitude, longitude, accuracy } = found;
      say(t(locale, 'checkoutLocationFindingAddress'));
      // The pin is what the rider follows, so keep it even if the address lookup fails; the customer then types the address.
      const link = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
      const pinned = !deliveryDetailsMissing({ coordinates: { latitude, longitude } }).includes('coordinates');
      if (pinned) { setDevicePin(true); setCoordinates({ latitude, longitude }); setMaplink(link); pinFilledEmirate.current=false; }
      void send('/api/checkout/location', { latitude, longitude }).then(raw => {
        const result = reverseLocationDtoSchema.parse(raw);
        const lowAccuracy = accuracy > 100;
        if (!finish(t(locale, lowAccuracy ? 'checkoutLocationFilledLowAccuracy' : 'checkoutLocationFilled'), lowAccuracy ? 'warning' : 'success')) return;
        setDelivery({ address: result.address, emirate: result.emirate, city: result.city });
        setMaplink(result.maplink);setCoordinates({latitude,longitude});pinFilledEmirate.current=true;
        const get=(name:string)=>{const field=form.current?.elements.namedItem(name);return field instanceof HTMLInputElement?field.value:'';};
        pinOnly.current=false;savingDevicePin.current=true;
        try{savePoint({latitude,longitude,address:result.address,emirate:result.emirate,city:result.city,building:get('buildingname'),flat:get('flatno'),note:get('note')});}catch{savingDevicePin.current=false;/* Checkout still works if device storage is unavailable. */}
        setMaplink(result.maplink);say(t(locale, lowAccuracy ? 'checkoutLocationFilledLowAccuracy' : 'checkoutLocationFilled'),lowAccuracy?'warning':'success');
      }).catch(failure => {
        const outside = failure instanceof CheckoutFailure && failure.code === 'LOCATION_OUTSIDE_UAE';
        const busyLookup = failure instanceof CheckoutFailure && failure.code === 'RATE_LIMITED';
        const kept = pinned && !outside;
        if (!finish(t(locale, outside ? 'checkoutLocationOutsideUae' : busyLookup ? (kept ? 'checkoutLocationPinnedBusy' : 'checkoutLocationBusy')
          : kept ? 'checkoutLocationPinnedIncomplete' : 'checkoutLocationIncomplete'), kept ? 'warning' : 'error')) return;
        if (outside) { setCoordinates(null); setMaplink(''); }
        else if (kept) setManualOpen(true);
      });
    });
  }
  function editDelivery(field: keyof typeof delivery, value: string) {
    setDelivery(previous => ({ ...previous, [field]: value }));
    // The first letter of a missing street completes the place, which would otherwise fold these fields away mid-word.
    setManualOpen(true);
    // Correcting the written street or area keeps the pin, which is what the rider follows. Another emirate is another place.
    if (field !== 'emirate' || value === delivery.emirate || !pinFilledEmirate.current) return;
    pinFilledEmirate.current = false;
    if (coordinates) setCoordinates(null);
    if (maplink) { setMaplink(''); say(t(locale, 'checkoutAddressChanged')); }
  }
  const couponNeedsSignIn = accountChecked && (!account || couponSignedOut);
  /** Typed delivery details survive the visit to sign in; the cart and the code are already stored. */
  function keepForSignIn() {
    try { const current = intent(''); saveDraft(current.customer, current.customer.payment); } catch { /* Incomplete details are typed again. */ }
  }
  // A refresh offered when the map could not load must not cost the typed address either.
  useEffect(() => { const keep = () => keepForSignIn(); window.addEventListener(beforeRefreshEvent, keep); return () => window.removeEventListener(beforeRefreshEvent, keep); });
  function couponIssue(code: string) {
    if (code === 'COUPON_SIGN_IN_REQUIRED') setCouponSignedOut(true);
    return code === 'RATE_LIMITED' && couponCode ? couponRateLimited(locale) : couponError(code, locale);
  }
  function intent(code = couponCode) {
    if (!form.current) throw new Error('Form unavailable');
    const data=Object.fromEntries(new FormData(form.current));
    normalizeContactNumbers(data);
    const customer = customerInputSchema.parse({...data,...(coordinates?{coordinates}:{})});
    const items = storedCart().map(line => ({ productId: line.id, quantity: line.quantity }));
    if (!items.length) throw new InputError('CART_EMPTY');
    return { customer, items, ...(voucherCode.trim()?{voucherCode:voucherCode.trim().toUpperCase()}:{} ), ...(code && !couponNeedsSignIn ? { couponCode: code } : {}) };
  }
  function focusDetails(names?:readonly string[]) {
    setStage('details');
    if(history.state?.alminaCheckoutStage==='payment')history.back();
    const control=(name:string)=>name==='coordinates'?form.current?.querySelector('[data-location-action]'):form.current?.querySelector(`[data-phone-for="${name}"]`)??form.current?.elements.namedItem(name);
    // The first problem as the page reads, not as the fields are listed.
    requestAnimationFrame(()=>{const target=names?names.map(control).filter(node=>node instanceof HTMLElement).sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1)[0]:stepHeading.current;if(target instanceof HTMLElement){target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'instant'});}});
  }
  // The map pin is not a form control, so it joins the typed values here.
  function values() { return {...Object.fromEntries(new FormData(form.current!)),coordinates}; }
  function validateDetails() {
    const next=detailErrors(values(),locale);if(pinHelp&&!coordinates)delete next.coordinates;setFieldErrors(next);
    if(Object.keys(next).length){track('checkout_details_blocked',{blocked_field:detailFields.find(name=>next[name]),item_count:Object.keys(next).length});setStage('details');setValidationAttempt(value=>value+1);
      // Everything else is filled in: show the map itself rather than only a message about it.
      if(next.coordinates&&Object.keys(next).length===1)askForPin();
      return false;}return true;
  }
  /** "Done" folds the contact fields into one line, but only once they can be used. */
  function closeContact() {
    const found=detailErrors(values(),locale),names=(['name','mobile','whatsapp','email'] as const).filter(name=>found[name]);
    if(names.length){setFieldErrors(previous=>({...previous,...Object.fromEntries(names.map(name=>[name,found[name]]))}));focusDetails(names);return;}
    readContact();setContactEditing(false);
  }
  function validateField(target: EventTarget) {
    if(!(target instanceof HTMLInputElement||target instanceof HTMLSelectElement))return;
    // The visible number box has no name: the joined international number sits in the hidden field beside it.
    const phone=target.dataset.phoneFor, name=(phone??target.name) as DetailField;
    if(!detailFields.includes(name))return;
    const message=detailError(name,phone?(values() as Record<string,unknown>)[phone]:target.value,locale);
    setFieldErrors(previous=>{const next={...previous};if(message)next[name]=message;else delete next[name];return next;});
  }
  async function refreshQuote(paymentOverride?:string, couponOverride?:string) {
    if(busy.current||attempt||locating)return false;
    if(!validateDetails())return false;
    const confirmed=reviewed;
    busy.current=true;setWorking(true);setError('');setCouponRefusal('');setReviewed(null);
    try {
      const input=intent(couponOverride);
      if(paymentOverride){input.customer.payment=customerInputSchema.shape.payment.parse(paymentOverride);if(paymentOverride==='stripe')delete input.voucherCode;}
      // An answer we cannot read is our problem, not the customer's address.
      const reply=acknowledgment.safeParse(await send('/api/checkout/quote',input));
      if(!reply.success)throw new CheckoutFailure('SERVICE_UNAVAILABLE',false);
      const response=reply.data;
      // A cart modified in another tab cannot become a stale payable review.
      if(JSON.stringify(input.items)!==JSON.stringify(storedCart().map(line=>({productId:line.id,quantity:line.quantity}))))throw new InputError('CART_CHANGED');
      setReviewed({...response,...input});setOrderExpanded(true);
      // Leaving to change the basket must not cost the typed address.
      saveDraft(input.customer,input.customer.payment,placeKey());
      recordCommerceEvent('checkout_reviewed',undefined,{payment_method:input.customer.payment});
      track('checkout_quote_shown',{delivery_fee_aed:response.quote.deliveryFeeMinor/100,free_delivery:response.quote.deliveryFeeMinor===0,has_pin:!!input.customer.coordinates,value_aed:response.quote.totalMinor/100,item_count:response.quote.lines.reduce((sum,line)=>sum+line.quantity,0),payment_method:input.customer.payment});return true;
    }catch(failure){
      // A coupon that does not apply is not a failed checkout: counted apart, so real failures stand out.
      if(couponOverride&&failure instanceof CheckoutFailure&&failure.code.startsWith('COUPON_'))track('coupon_refused',failureDetails(failure));
      else{recordCommerceEvent('checkout_failed',undefined,failureDetails(failure));track('checkout_failed',failureDetails(failure));}
      // A refused code changes nothing about the order: keep the confirmed total, so it can still be placed without the code.
      const refusal=couponOverride&&confirmed&&!confirmed.couponCode&&failure instanceof CheckoutFailure?(failure.code==='RATE_LIMITED'?couponRateLimited(locale):couponIssue(failure.code)):'';
      if(refusal&&JSON.stringify(confirmed!.items)===JSON.stringify(storedCart().map(line=>({productId:line.id,quantity:line.quantity})))){setReviewed(confirmed);setCouponRefusal(refusal);return false;}
      // The delivery areas are on and the written address cannot be placed in one: ask for the pin where it is set.
      if(failure instanceof CheckoutFailure&&failure.code==='DELIVERY_LOCATION_REQUIRED'){setPinHelp(false);setFieldErrors({coordinates:pinNeeded(locale)});setStage('details');setValidationAttempt(value=>value+1);return false;}
      setError(failure instanceof CheckoutFailure?(couponIssue(failure.code) || errors[failure.code] || t(locale,'checkoutErrorReviewGeneric')):failure instanceof InputError?inputs[failure.code]:t(locale,'checkoutErrorCheckDetails'));return false;}
    finally{busy.current=false;setWorking(false);}
  }
  async function review(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(await refreshQuote()){
      if(stage==='details'&&window.matchMedia('(max-width: 1023px)').matches){history.pushState({...history.state,alminaCheckoutStage:'payment'},'','#payment');}
      setStage('payment');track('checkout_payment_step');setReviewFocusRequest(value => value + 1);
    }
  }
  function changePayment(value:string){
    setPaymentMethod(value);if(value==='stripe')setVoucherCode('');setReviewed(null);
    if(stage==='payment')queueMicrotask(()=>{void refreshQuote(value);});
  }
  function fieldState(name:DetailField){return {'aria-invalid':!!fieldErrors[name],'aria-describedby':fieldErrors[name]?`checkout-error-${name}`:undefined};}
  function fieldIssue(name:DetailField){return fieldErrors[name]?<p id={`checkout-error-${name}`} className="field-error">{fieldErrors[name]}</p>:null;}
  async function place() {
    if (busy.current || locating || (!reviewed && !attempt)) return;
    primeAudio(); // inside the tap, so the success chime may play once the order is confirmed
    busy.current = true; setWorking(true); setError('');
    let submitted = false;
    let stripeSubmission=attempt?.customer.payment==='stripe';
    try {
      let input = attempt;
      if (!input) {
        const current = intent();
        if (JSON.stringify(current) !== JSON.stringify({ customer: reviewed!.customer, items: reviewed!.items, ...(reviewed!.voucherCode?{voucherCode:reviewed!.voucherCode}:{} ), ...(reviewed!.couponCode ? { couponCode: reviewed!.couponCode } : {}) })) {
          setReviewed(null); throw new InputError('CART_CHANGED');
        }
        const attribution=searchAttributions().filter(row=>current.items.some(item=>item.productId===row.productId));
        const marketingAttribution = orderSource(), metaSignal = metaSignalForOrder();
        const note = noteWithInstructions(current.customer.note, instructions, offeredInstructions({ paidOnline: current.customer.payment === 'stripe', hasPin: !!current.customer.coordinates }));
        input = { ...current,customer:{...current.customer,note},...(attribution.length?{searchAttribution:attribution}:{}),...(marketingAttribution?{marketingAttribution}:{}),...(metaSignal?{metaSignal}:{}), ...(optIn.email||optIn.whatsapp?{marketingConsent:optIn}:{}), acceptedQuoteHash: reviewed!.quoteHash, idempotencyKey: crypto.randomUUID() };
        // Persist exact intent before any submission. Failed storage means no order request.
        savePending(input);
        setAttempt(input);
      }
      for(const row of input.searchAttribution??[])reportSearchEvent({searchId:row.searchId,event:'search_checkout',items:[{productId:row.productId,position:row.position}]});
      stripeSubmission=input.customer.payment==='stripe';
      submitted = true;
      if(input.customer.payment==='stripe'){
        const payment=stripeCheckoutDtoSchema.parse(await send('/api/checkout/stripe/start',input));
        window.location.assign(payment.checkoutUrl??'/checkout/stripe');
        return;
      }
      const committed = checkoutDtoSchema.parse(await send('/api/checkout', input));
      if (committed.createdAt && committed.status !== 'cancelled') setReviewReceipt({ orderId: committed.orderId, email: input.customer.email, createdAt: committed.createdAt, deliveryCountry: 'AE' });
      if (input.couponCode) saveCoupon('');
      if (!account?.marketingEmail || !account.marketingWhatsapp) track('offers_choice', { offers_place: 'checkout', offers_email: optIn.email, offers_whatsapp: optIn.whatsapp });
      setReceipt({ lines: (reviewed?.quote.lines ?? []).map(line => ({ productId: line.productId, name: line.name, variantLabel: line.variantLabel, quantity: line.quantity, lineTotalMinor: line.lineTotalMinor, image: basket.find(item => item.id === line.productId)?.image ?? '/product-placeholder.svg' })),
        address: `${input.customer.address}, ${input.customer.city}`, payment: input.customer.payment, minutes: reviewed?.quote.delivery?.estimatedMinutes, customerName: input.customer.name, email: input.customer.email });
      setResult(committed); setCelebrating(true); setAttempt(null); setReviewed(null);
      recordCommerceEvent('checkout_confirmed',undefined,purchaseDetails(committed.totals,input.customer.payment,committed.orderId,input.metaSignal?.eventId));
      clearPending(); clearDraft();
      try {
        const purchased = new Map(input.items.map(item => [item.productId, item.quantity]));
        saveCart(storedCart().map(line => ({ id: line.id, quantity: Math.max(0, line.quantity - (purchased.get(line.id) ?? 0)) })).filter(line => line.quantity > 0));
      } catch { /* Committed order remains successful; cart storage cannot undo it. */ }
    } catch (failure) {
      recordCommerceEvent('checkout_failed',undefined,failureDetails(failure));track('checkout_failed',failureDetails(failure));
      if (failure instanceof CheckoutFailure && failure.definite && (!stripeSubmission||['COUPON_UNAVAILABLE','COUPON_NOT_APPLICABLE','COUPON_MINIMUM','COUPON_COMBINATION','COUPON_PAYMENT_MINIMUM','COUPON_SIGN_IN_REQUIRED','COUPON_ALREADY_USED','RATE_LIMITED','PRICE_CHANGED','INSUFFICIENT_STOCK','PRODUCT_UNAVAILABLE','MINIMUM_ORDER','INVALID_TRANSITION','COMMERCE_UNAVAILABLE'].includes(failure.code))) {
        clearPending();
        setAttempt(null); setReviewed(null);
        setError(couponIssue(failure.code) || errors[failure.code] || t(locale, 'checkoutErrorRejected'));
      } else setError(submitted ? t(locale, 'checkoutErrorUncertain')
        : failure instanceof InputError ? inputs[failure.code] : t(locale, 'checkoutErrorNotSaved'));
    } finally { busy.current = false; setWorking(false); }
  }
  const stripeAttempt=(attempt??reviewed)?.customer.payment==='stripe';
  const stripeOptionVisible=stripeEnabled||attempt?.customer.payment==='stripe';
  const total:Quote|undefined=reviewed?.quote;
  const selectedPayment=attempt?.customer.payment??paymentMethod;
  const canPay=stage==='payment'&&!!(reviewed||attempt);
  const labels:Record<DetailField,string>={name:t(locale,'checkoutName'),mobile:t(locale,'checkoutMobile'),whatsapp:ar?'رقم واتساب':'WhatsApp number',email:t(locale,'checkoutEmail'),emirate:t(locale,'checkoutEmirate'),city:t(locale,'checkoutCity'),address:t(locale,'checkoutStreet'),buildingname:t(locale,'checkoutBuilding'),coordinates:ar?'موقع التوصيل':'Delivery location'};
  const fieldIds:Record<DetailField,string>={name:'checkout-form-field-1',mobile:'checkout-form-field-2',whatsapp:'checkout-form-whatsapp',email:'checkout-form-field-3',emirate:'checkout-form-field-5',city:'checkout-form-field-6',address:'checkout-form-field-7',buildingname:'checkout-form-field-8',coordinates:'checkout-location'};
  const deliveryCustomer=attempt?.customer??reviewed?.customer;
  const offered=offeredInstructions({paidOnline:selectedPayment==='stripe',hasPin:!!(deliveryCustomer?deliveryCustomer.coordinates:coordinates)});
  function primaryAction(className:string,totalLabel?:string,totalValue?:ReactNode){
    const payLabel=!canPay?'':stripeAttempt
      ? stripeTestMode?(ar?(attempt?'متابعة الدفع التجريبي':'المتابعة إلى الدفع التجريبي'):(attempt?'Resume test payment':'Continue to test payment'))
        : attempt?(ar?'متابعة الدفع الآمن':'Resume secure payment'):(ar?`ادفع ${formatted(total!.totalMinor)}`:`Pay ${formatted(total!.totalMinor)}`)
      : attempt?t(locale,'checkoutRetryPending'):tf(locale,'checkoutPlaceOrder',{total:formatted(total!.totalMinor)});
    const name=working?(attempt?t(locale,'checkoutConfirming'):t(locale,'checkoutChecking')):canPay?payLabel:t(locale,'checkoutReview');
    const content=working?<><span className="checkout-loader" aria-hidden="true" />{name}</>:canPay?<>{totalValue&&!stripeAttempt&&!attempt?(ar?'تقديم الطلب':'Place order'):payLabel}<ChevronRightIcon className="pay-chevron rtl:rotate-180" aria-hidden="true"/></>:<><span>{name}</span><ChevronRightIcon className="pay-chevron rtl:rotate-180" aria-hidden="true"/></>;
    return <Button type={canPay?'button':'submit'} form="checkout-details" className={`${className}${totalValue?' pay-button':''}`} aria-label={totalValue?name:undefined} disabled={working||locating||error===t(locale,'checkoutRecoverError')} onClick={canPay?()=>{void place();}:undefined}>
      {totalValue?<><span className="pay-button-total" aria-hidden="true"><strong>{totalValue}</strong><small>{totalLabel}</small></span><span className="pay-button-label">{content}</span></>:content}
    </Button>;
  }
  const couponField = !attempt && <CouponField locale={locale} code={couponNeedsSignIn ? '' : couponCode} disabled={working || locating} error={couponRefusal} saleOnly={onlyOffers(basket)}
    signIn={couponNeedsSignIn ? { code: couponCode, onSignIn: keepForSignIn } : undefined}
    onApply={code => {
      if (couponNeedsSignIn) { setCouponCode(code); saveCoupon(code); setError(''); return; }
      if (voucherCode.trim() && paymentMethod !== 'stripe') {
        setError(couponError('COUPON_COMBINATION', locale));
        return;
      }
      void refreshQuote(undefined, code).then(applied => {
        if (applied) { setCouponCode(code); saveCoupon(code); }
      });
    }}
    onRemove={() => {
      setCouponCode(''); saveCoupon(''); setReviewed(null); setError(''); setCouponRefusal('');
      if (stage === 'payment') void refreshQuote(undefined, '');
    }} />;
  const itemsEstimateMinor=basket.length&&basket.every(item=>item.price!==null)?Math.round(basket.reduce((sum,item)=>sum+(item.price??0)*item.quantity,0)*100):null;
  const contactReady=!!account&&(attempt||draft?!!contact.name&&!!numbers.mobile&&!!contact.email:!!account.name&&!!account.mobile&&!!account.email);
  const cartFixable=!!error&&[errors.INSUFFICIENT_STOCK,errors.PRODUCT_UNAVAILABLE,errors.MINIMUM_ORDER].includes(error);
  const contactErrors=!!(fieldErrors.name||fieldErrors.mobile||fieldErrors.whatsapp||fieldErrors.email);
  const showContactRow=contactReady&&!contactEditing&&!contactErrors;
  const hasPlace=!!(coordinates&&delivery.address);
  const detailsFolded=hasPlace&&placeComplete&&!detailsOpen&&!fieldErrors.buildingname;
  const addressErrors=!!(fieldErrors.emirate||fieldErrors.city||fieldErrors.address);
  // A section opened to show a mistake stays open. The first key pressed clears the message; folding then would hide the field
  // being typed in, and a phone closes its keyboard.
  if(contactErrors&&!contactEditing)setContactEditing(true);
  if(addressErrors&&!manualOpen)setManualOpen(true);
  if(fieldErrors.buildingname&&!detailsOpen)setDetailsOpen(true);
  // A pin set any way clears its message at once.
  const pinIssue=coordinates?undefined:fieldErrors.coordinates;
  // The delivery areas themselves need the spot, so there is no way round it.
  const needsPin=pinIssue===pinNeeded(locale);
  const manualVisible=manualOpen||!hasPlace||addressErrors;
  // Fields the customer is working in stay where they are: a pin dropped on the map or typing after one must not move them.
  const manualOnTop=!hasPlace||manualOpen;
  const pointLabel=savedPoint()?.label;
  const labelNames=ar?{Home:'المنزل',Work:'العمل',Other:'أخرى'}:{Home:'Home',Work:'Work',Other:'Other'};
  function basketLines(){
    return <ul className="m-0 list-none p-0">{basket.map(item=><li key={item.id} className="flex items-center gap-3 py-3">
      <ProductImage locale={locale} src={item.image} alt="" width={52} height={52} sizes="52px" className="size-13 shrink-0 rounded-xl object-contain" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium leading-5">{item.name}</span>{item.variantLabel?<span className="block text-xs">{item.variantLabel}</span>:null}<span className="mt-1 block text-xs">{tf(locale,'checkoutQty',{count:item.quantity})}</span></span>
      {item.price!==null?<span className="text-sm font-medium tabular-nums"><CurrencyAmount value={item.price} locale={locale} />{item.formerPrice!==null?<del className="block text-end text-xs font-normal text-muted"><CurrencyAmount value={item.formerPrice} locale={locale} /></del>:null}<span className="block text-end text-xs font-normal">{ar?'للقطعة':'each'}</span></span>:null}
    </li>)}</ul>;
  }
  if(ready&&recoveryBlocked)return <section className="checkout-flow mx-auto max-w-xl rounded-2xl bg-white" aria-labelledby="checkout-recovery-heading"><div className="p-6"><h1 id="checkout-recovery-heading" className="text-2xl">{ar?'تحقق من طلبك السابق':'Check your previous order'}</h1><p role="alert">{error}</p><div className="flex flex-wrap gap-3"><Button type="button" onClick={()=>window.location.reload()}>{ar?'تحقق مجدداً':'Check again'}</Button><Link href="/contact" className="button button-secondary">{t(locale,'checkoutContactPharmacyShort')}</Link></div></div></section>;
  if(!ready||!accountChecked)return <CheckoutSkeleton locale={locale}/>;
  // Card on delivery is still to be paid; only an online card payment is already settled.
  const receiptPayment=receipt?.payment==='stripe'?(ar?'مدفوع بالبطاقة':'Paid by card'):receipt?.payment==='card'?(ar?'الدفع بالبطاقة عند الاستلام':'Pay by card on delivery'):(ar?'الدفع نقداً عند الاستلام':'Pay cash on delivery');
  if(result)return <>{celebrating?<OrderPlacedCelebration locale={locale} orderId={result.orderId} onDone={endCelebration}/>:null}<GoogleCustomerReviews config={googleReviews??{merchantId:5884188879,deliveryBusinessDays:6,survey:false,widget:false}} receipt={reviewReceipt} locale={locale} nonce={nonce}/><section className="checkout-flow checkout-completion mx-auto max-w-2xl" aria-labelledby="order-confirmation">
    <CheckoutProgress stage="complete" locale={locale}/><div className="checkout-confirmation-panel grid gap-6">
      <div><ConfirmationMark/><h1 ref={confirmation} tabIndex={-1} className="mb-2 text-2xl font-semibold outline-none sm:text-3xl" id="order-confirmation">{t(locale,'checkoutOrderReceived')}</h1><p className="m-0 text-sm leading-6">{t(locale,'checkoutThankYou')}</p></div>
      <ol className="pf-tracker" aria-label={ar?'حالة الطلب':'Order status'}>
        <li data-done="true" data-current="true"><span className="pf-tracker-dot"><CheckIcon weight="bold" aria-hidden="true"/></span>{ar?'تم استلام الطلب':'Order placed'}</li>
        <li><span className="pf-tracker-dot"><ShieldCheckIcon aria-hidden="true"/></span>{ar?'تأكيد الصيدلية':'Pharmacy confirms'}</li>
        <li><span className="pf-tracker-dot"><RiderIcon className="qc-row-icon-directional" aria-hidden="true"/></span>{ar?'في الطريق':'On the way'}</li>
      </ol>
      <dl className="grid grid-cols-2 gap-5 rounded-xl p-5 text-start"><div><dt className="mb-1 text-xs">{t(locale,'checkoutOrderNumber')}</dt><dd className="m-0 break-words text-lg font-semibold">{result.orderId}</dd></div><div className="text-end"><dt className="mb-1 text-xs">{t(locale,'checkoutOrderTotal')}</dt><dd className="m-0 text-lg font-semibold tabular-nums">{amount(result.totals.totalMinor)}</dd></div>{result.totals.coupon && <div className="col-span-2"><dt className="text-xs">{ar ? 'خصم الرمز' : 'Coupon discount'} <bdi dir="ltr">({result.totals.coupon.code})</bdi></dt><dd className="m-0 text-sm">−{amount(result.totals.coupon.discountMinor)}</dd></div>}</dl>
      {receipt?<div className="grid gap-4 text-start">
        <ul className="pf-receipt-lines">{receipt.lines.map(line=><li key={line.productId}><span className="pf-thumb"><ProductImage locale={locale} src={line.image} alt="" width={48} height={48} sizes="48px" className="size-full object-contain p-1"/></span><span className="min-w-0"><span className="block font-medium">{line.name}</span><span className="pf-muted block">{tf(locale,'checkoutQty',{count:line.quantity})}</span></span><strong className="tabular-nums">{amount(line.lineTotalMinor)}</strong></li>)}</ul>
        <div className="qc-place"><MapPinIcon className="qc-row-icon" aria-hidden="true" /><div className="qc-place-text"><p className="qc-place-title"><span>{ar?'التوصيل إلى':'Delivering to'}</span> <strong>{receipt.customerName}</strong></p><p className="qc-place-address">{receipt.address}</p>{receipt.minutes?<p className="pf-muted">{ar?`الوقت التقديري ${receipt.minutes} دقيقة`:`Estimated ${receipt.minutes} minutes`} · {receiptPayment}</p>:<p className="pf-muted">{receiptPayment}</p>}</div></div>
      </div>:null}
      <div className="flex items-center gap-4 text-start"><RiderIcon className="qc-row-icon qc-row-icon-directional" aria-hidden="true"/><div><h2 className="mb-1 text-base font-semibold">{t(locale,'checkoutNextTitle')}</h2><p className="m-0 text-sm leading-6">{t(locale,'checkoutNextBody')}</p></div></div>
      {account?<AfterOrderOffers locale={locale} email={account.marketingEmail===true||optIn.email} whatsapp={account.marketingWhatsapp===true||optIn.whatsapp} number={account.whatsapp??account.mobile??''}/>:null}
      {!account&&receipt?.email?<div className="checkout-follow"><div><h2>{ar?'تابع طلبك':'Follow your order'}</h2><p>{ar?<>سجّل الدخول باستخدام <bdi>{receipt.email}</bdi> لمتابعة حالة الطلب وإعادة الشراء لاحقاً.</>:<>Sign in with <bdi>{receipt.email}</bdi> to see its status and buy again later.</>}</p></div><Link className="confirm-secondary" href={`/account/orders/${result.orderId}`}>{ar?'تسجيل الدخول والمتابعة':'Sign in to track'}</Link></div>:null}
      <div className="flex flex-col gap-2 sm:flex-row">{account?<><Link className="button min-h-12 flex-1 text-sm" href={`/account/orders/${result.orderId}`}>{ar?'تتبع طلبك':'Track your order'}<Icon name="arrow"/></Link><Link className="confirm-secondary" href="/products">{t(locale,'checkoutContinueShopping')}</Link></>:<Link className="button min-h-12 flex-1 text-sm" href="/products">{t(locale,'checkoutContinueShopping')}<Icon name="arrow"/></Link>}<Link className="confirm-secondary" href="/contact">{t(locale,'checkoutContactPharmacyShort')}</Link></div>
    </div>
  </section></>;
  if(basketReady&&!basketCount&&!attempt&&!error)return <section className="checkout-flow purchase-empty"><EmptyCart locale={locale} heading="h1"/></section>;
  // Address fields: open under a divider until a place is chosen, then behind "Edit address details".
  const manualFields=<>
                <div className="grid gap-5 py-3">
                  {manualVisible?<DeliveryPinPicker value={coordinates} geolocate={false} locale={locale} disabled={working||locating||!!attempt} onChange={point=>{setDevicePin(false);pinFilledEmirate.current=false;setManualOpen(true);setCoordinates(point);setMaplink(point?`https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`:'');setReviewed(null);}} onAddress={address=>{pinFilledEmirate.current=true;setDelivery({address:address.address,emirate:address.emirate,city:address.city});setReviewed(null);}} />:null}
                  {maplink?<div className="checkout-pin-meta"><a href={maplink} target="_blank" rel="noopener noreferrer" aria-label={t(locale,'checkoutCheckPinAria')}>{t(locale,'checkoutViewPin')}</a>{!coordinates?<button type="button" onClick={()=>{setMaplink('');setCoordinates(null);say(t(locale,'checkoutPinRemoved'));setReviewed(null);}}>{t(locale,'checkoutRemovePin')}</button>:null}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">{t(locale,'checkoutOsmCredit')}</a></div>:null}
                  <div className="checkout-address-grid grid gap-5 sm:grid-cols-2"><Field><FieldLabel htmlFor={fieldIds.emirate}>{labels.emirate}</FieldLabel><NativeSelect id={fieldIds.emirate} name="emirate" value={delivery.emirate} disabled={locating} onChange={event=>editDelivery('emirate',event.target.value)} required autoComplete="address-level1" {...fieldState('emirate')}>{emirates.map(value=><option key={value} value={value}>{emirateLabel(locale,value)}</option>)}</NativeSelect>{fieldIssue('emirate')}</Field>
                    <Field><FieldLabel htmlFor={fieldIds.city}>{labels.city}</FieldLabel><Input id={fieldIds.city} name="city" value={delivery.city} disabled={locating} onChange={event=>editDelivery('city',event.target.value)} required maxLength={200} autoComplete="address-level2" list={delivery.emirate==='Ras al-Khaimah'?'checkout-rak-areas':undefined} placeholder={t(locale,'checkoutCityPlaceholder')} {...fieldState('city')}/>{delivery.emirate==='Ras al-Khaimah'?<datalist id="checkout-rak-areas">{rakDeliveryAreas.map(area=><option key={area.id} value={area.name}/>)}</datalist>:null}{fieldIssue('city')}</Field>
                    <Field className="col-span-2"><FieldLabel htmlFor={fieldIds.address}>{labels.address}</FieldLabel><Input id={fieldIds.address} name="address" value={delivery.address} disabled={locating} onChange={event=>editDelivery('address',event.target.value)} required maxLength={1000} autoComplete="street-address" placeholder={t(locale,'checkoutStreetPlaceholder')} {...fieldState('address')}/>{fieldIssue('address')}</Field></div>
                </div></>;
  return <section className="checkout-flow" data-stage={stage} data-keyboard={keyboardOpen} aria-label={t(locale,'checkoutPlaceOrderAria')}>
    <div className="checkout-topbar"><Link className="inline-flex min-h-11 items-center gap-2 text-sm font-medium" href="/cart" aria-label={ar?'العودة إلى السلة':'Back to cart'}><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden="true"/><span className="hidden sm:inline">{ar?'العودة إلى السلة':'Back to cart'}</span></Link><h1 className="m-0 text-xl font-semibold sm:text-2xl">{t(locale,'checkoutTitle')}</h1><SecureCheckoutLabel locale={locale}/></div>
    <CheckoutProgress stage={stage} locale={locale}/>
    {stage==='details'?<section className="pf-card pf-narrow-only mb-4" aria-labelledby="pf-order-heading"><h2 id="pf-order-heading" className="pf-card-title">{ar?'طلبك':'Your order'}<span className="pf-muted font-normal">{basketCount?itemCountText(locale,basketCount,'item'):''}</span><Link href="/cart" className="pf-link-button inline-flex items-center">{ar?'تعديل':'Edit'}</Link></h2>
      <button type="button" className="checkout-basket" aria-expanded={basketOpen} aria-controls="pf-order-lines" onClick={()=>setBasketOpen(value=>!value)}>
        <span className="checkout-basket-thumbs">{basketReady?basket.slice(0,4).map(item=><span key={item.id} className="pf-thumb"><ProductImage locale={locale} src={item.image} alt={item.name} width={44} height={44} sizes="44px" className="size-full object-contain p-1"/></span>):<span className="pf-thumb skeleton"/>}{basket.length>4?<span className="checkout-basket-more">+{basket.length-4}</span>:null}</span>
        <span className="checkout-basket-total">{itemsEstimateMinor!==null?amount(itemsEstimateMinor):null}<small>{basketOpen?(ar?'إخفاء المنتجات':'Hide items'):(ar?'عرض المنتجات':'Show items')}</small></span><ChevronDownIcon className="checkout-basket-chevron" aria-hidden="true"/>
      </button>
      <div id="pf-order-lines" hidden={!basketOpen}><ul className="pf-lines m-0 list-none p-0">{basket.map(item=><li key={item.id} className="pf-line">
        <span className="pf-thumb"><ProductImage locale={locale} src={item.image} alt="" width={64} height={64} sizes="64px" className="size-full object-contain p-1"/></span>
        <span className="min-w-0"><span className="pf-line-name block">{item.name}</span>{item.variantLabel?<span className="pf-muted block">{item.variantLabel}</span>:null}<span className="pf-muted block">{tf(locale,'checkoutQty',{count:item.quantity})}</span></span>
        {item.price!==null?<span className="pf-line-total">{amount(Math.round(item.price*item.quantity*100))}</span>:null}</li>)}</ul>
      {itemsEstimateMinor!==null?<dl className="pf-bill"><dt>{ar?'إجمالي المنتجات':'Item total'}</dt><dd>{amount(itemsEstimateMinor)}</dd><dt>{t(locale,'checkoutDelivery')}</dt><dd className="pf-muted">{ar?'عند المراجعة':'Shown at review'}</dd></dl>:null}
      </div>
    </section>:null}
    <div className="checkout-grid grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
      <form id="checkout-details" ref={attachForm} noValidate aria-busy={working} onSubmit={review} onBlurCapture={event=>validateField(event.target)} onChange={event=>{if(attempt)return;/* Offer opt-ins are not part of the order, so ticking one never asks for a new review. */if(event.target instanceof Element&&event.target.closest('.checkout-offers'))return;setReviewed(null);}} className="checkout-form min-w-0">
        {error?<div ref={feedback} tabIndex={-1} role="alert" className="checkout-notice outline-none"><ExclamationTriangleIcon className="size-5 shrink-0" aria-hidden="true"/><span>{error}{cartFixable?<Link href="/cart" className="checkout-notice-link">{ar?'تعديل السلة':'Update cart'}</Link>:null}</span></div>:null}
        <fieldset disabled={working||!!attempt} className="m-0 min-w-0 border-0 p-0">
          <legend className="sr-only">{t(locale,'checkoutLegend')}</legend>
          <div className="checkout-details-stage">
            <div className="checkout-form-heading px-1 pb-5 lg:px-7 lg:pt-7"><h2 ref={stage==='details'?stepHeading:undefined} tabIndex={-1} className="mb-2 scroll-mt-24 text-xl font-semibold outline-none">{t(locale,'checkoutContactDeliveryTitle')}</h2><p className="sr-only">{ar?'الحقول مطلوبة ما لم يُذكر أنها اختيارية.':'Required unless marked optional.'}</p></div>
            {!account&&!attempt?<p className="checkout-signin"><UserCircleIcon className="qc-row-icon" aria-hidden="true"/><span>{ar?'لديك حساب؟ استخدم تفاصيلك المحفوظة.':'Have an account? Use your saved details.'}</span><Link href="/account?checkout=1" onClick={keepForSignIn}>{ar?'تسجيل الدخول':'Sign in'}</Link></p>:null}
            <section className="checkout-form-section" aria-labelledby="delivery-details-heading"><h3 id="delivery-details-heading" className="mb-3 text-base font-semibold">{t(locale,'checkoutDeliveryAddress')}</h3>
              {savedAddresses.length&&!hasPlace?<div className="pf-saved mb-3" role="group" aria-label={t(locale,'checkoutSavedAddress')}>{savedAddresses.map(address=><button key={address.id} type="button" className="pf-saved-item" aria-pressed={selectedSaved===address.id} disabled={working||locating||!!attempt} onClick={()=>applySavedAddress(address.id)}><strong>{address.label}{address.isDefault?` · ${t(locale,'checkoutDefault')}`:''}</strong><span>{address.city}, {address.address}</span></button>)}</div>:null}
              {hasPlace?<div className="qc-place mb-2"><MapPinIcon className="qc-row-icon" aria-hidden="true" /><div className="qc-place-text"><p className="qc-place-title"><span>{ar?'التوصيل إلى':'Delivering to'}</span> <strong>{pointLabel?labelNames[pointLabel]:delivery.city}</strong></p><p className="qc-place-address">{addressDetails?`${addressDetails} · `:''}{pointLabel?`${delivery.city} · `:''}{delivery.address}</p></div><button type="button" className="pf-link-button" disabled={working||locating||!!attempt} onClick={()=>{pinOnly.current=false;openDelivery();}}>{ar?'تغيير':'Change'}</button></div>
              :<div className="qc-choices mb-2">
                <button data-location-action type="button" className="qc-choice" disabled={locating} onClick={locate} aria-busy={locating} aria-label={locating?t(locale,'checkoutLocating'):t(locale,'checkoutUseLocation')}><CrosshairIcon className={`qc-row-icon${locating?" qc-pulse":""}`} aria-hidden="true"/><span className="qc-choice-text"><strong>{locating?t(locale,'checkoutLocating'):t(locale,'checkoutUseLocation')}</strong><small>{ar?'يعبّئ عنوانك، ويُشارك مع فريقنا ليصلك طلبك.':'Fills in your address. Shared with our team so your order reaches you.'}</small></span><ChevronRightIcon className="qc-choice-chevron rtl:rotate-180" aria-hidden="true"/></button>
                <button type="button" className="qc-choice" disabled={locating||working} onClick={()=>{pinOnly.current=false;openDelivery();}}><MapIcon className="qc-row-icon" aria-hidden="true"/><span className="qc-choice-text"><strong>{ar?'اختيار على الخريطة':'Choose on map'}</strong><small>{ar?'حرّك الخريطة إلى مبناك.':'Move the map to your building.'}</small></span><ChevronRightIcon className="qc-choice-chevron rtl:rotate-180" aria-hidden="true"/></button></div>}
              {devicePin&&coordinates&&!attempt&&!locating?<button type="button" className="checkout-unfold" disabled={working||locating} onClick={askForPin}>{ar?'هل الدبوس على المبنى الصحيح؟ تحقق على الخريطة':'Is the pin on the right building? Check on the map'}</button>:null}
              {pinIssue?<p id="checkout-error-coordinates" role="alert" className="field-error mb-2">{pinIssue}</p>:null}
              {locationMessage?<div role="status" data-tone={locationTone} className="checkout-location-status">{locationTone==='success'?<CheckCircleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true"/>:locationTone==='info'?(locating?<ArrowPathIcon className="mt-0.5 size-5 shrink-0 motion-safe:animate-spin" aria-hidden="true"/>:<Icon name="pin"/>):<ExclamationTriangleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true"/>}<span className="min-w-0">{locationMessage}{locationTone==='error'?<span className="mt-1 block text-xs">{ar?'حدّد موقعك على الخريطة بدلاً من ذلك.':'Choose your location on the map instead.'}</span>:null}{locationGuidance?<ol className="m-0 mt-2 grid list-decimal gap-1 ps-5 text-[13px] leading-5">{locationGuidance.steps.map(step=><li key={step}>{step}</li>)}</ol>:null}</span></div>:null}
              {!coordinates&&!attempt&&pinHelp?<p role="status" className="mb-2 text-sm leading-6">{ar?'لا بأس. اكتب عنوانك كاملاً، وسنؤكد الموقع معك عبر واتساب أو الهاتف قبل التوصيل.':'No problem. Type your full address and we’ll confirm the spot with you on WhatsApp or by phone before delivery.'}</p>
                :!coordinates&&!attempt&&!needsPin&&(pinIssue||locationTone==='error'&&locationMessage)?<button type="button" className="checkout-unfold" disabled={working||locating} onClick={()=>{setPinHelp(true);setFieldErrors(previous=>{const next={...previous};delete next.coordinates;return next;});}}>{ar?'لا أستطيع تحديد موقعي':'I can’t set my location'}</button>:null}
              <input type="hidden" name="maplink" value={maplink}/>
              {manualOnTop?<div className="checkout-manual mb-5">{!hasPlace?<p className="checkout-or" aria-hidden="true">{ar?'ثم أضف عنوانك':'Then add your address'}</p>:null}{manualFields}</div>:null}
              {detailsFolded?<button type="button" className="checkout-unfold" disabled={working||!!attempt} onClick={()=>{setDetailsOpen(true);requestAnimationFrame(()=>document.getElementById('checkout-form-field-8')?.focus());}}>{ar?'تعديل المبنى أو الشقة أو الملاحظة':'Edit building, flat or note'}</button>:null}
              <div className={detailsFolded?'hidden':'grid grid-cols-2 gap-4'}>
                <Field className="col-span-2 sm:col-span-1"><FieldLabel htmlFor="checkout-form-field-8">{t(locale,'checkoutBuilding')}</FieldLabel><Input id="checkout-form-field-8" name="buildingname" defaultValue={attempt?.customer.buildingname??draft?.buildingname} required maxLength={200} autoComplete="address-line2" placeholder={t(locale,'checkoutBuildingPlaceholder')} {...fieldState('buildingname')}/>{fieldIssue('buildingname')}</Field>
                <Field className="col-span-2 sm:col-span-1"><FieldLabel htmlFor="checkout-form-field-9">{t(locale,'checkoutFlat')}</FieldLabel><Input id="checkout-form-field-9" name="flatno" defaultValue={attempt?.customer.flatno??draft?.flatno} maxLength={200} placeholder={t(locale,'checkoutFlatPlaceholder')}/></Field>
                <Field className="col-span-2"><FieldLabel htmlFor="checkout-form-field-10">{t(locale,'checkoutNote')}</FieldLabel><Input id="checkout-form-field-10" name="note" defaultValue={attempt?splitInstructions(attempt.customer.note).note:draft?.note} maxLength={1000} placeholder={t(locale,'checkoutNotePlaceholder')}/></Field>
              </div>
              {!manualOnTop?<div className={manualVisible?'checkout-manual':'hidden'}>{manualFields}</div>:null}
            </section>
            <section className="checkout-form-section" aria-labelledby="contact-details-heading"><h3 id="contact-details-heading" className="mb-3 text-base font-semibold">{t(locale,'checkoutContactDetails')}</h3>
              {showContactRow?<div className="pf-contact"><UserCircleIcon className="qc-row-icon" aria-hidden="true"/><div className="pf-contact-text"><strong>{contact.name||account?.name}</strong><span className="pf-muted block"><bdi dir="ltr">{formatPhone(numbers.mobile||account?.mobile||'')}</bdi>{numbers.whatsapp?<> · WhatsApp <bdi dir="ltr">{formatPhone(numbers.whatsapp)}</bdi></>:null} · {contact.email||account?.email}</span></div><button type="button" className="pf-link-button" disabled={working||!!attempt} onClick={()=>setContactEditing(true)}>{ar?'تعديل':'Edit'}</button></div>:null}
              <div className={showContactRow?'hidden':'grid items-start gap-5 sm:grid-cols-2'}>
                <Field><FieldLabel htmlFor={fieldIds.name}>{labels.name}</FieldLabel><Input id={fieldIds.name} name="name" defaultValue={attempt?.customer.name??draft?.name??account?.name} required maxLength={200} autoComplete="name" placeholder={t(locale,'checkoutNamePlaceholder')} {...fieldState('name')}/>{fieldIssue('name')}</Field>
                <ContactNumbers id="checkout-numbers" ids={{mobile:fieldIds.mobile,whatsapp:fieldIds.whatsapp}} label={labels.mobile} locale={locale} value={numbers} disabled={working||!!attempt}
                  errors={{mobile:fieldErrors.mobile,whatsapp:fieldErrors.whatsapp}} errorIds={{mobile:'checkout-error-mobile',whatsapp:'checkout-error-whatsapp'}}
                  onChange={next=>{setContactEditing(true);setNumbers(next);setReviewed(null);setFieldErrors(previous=>{const rest={...previous};delete rest.mobile;delete rest.whatsapp;return rest;});}}/>
                <Field className="sm:col-span-2"><FieldLabel htmlFor={fieldIds.email}>{labels.email}</FieldLabel><Input id={fieldIds.email} name="email" defaultValue={attempt?.customer.email??account?.email??draft?.email} required type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" maxLength={254} autoComplete="email" placeholder={t(locale,'checkoutEmailPlaceholder')} {...fieldState('email')}/>{fieldIssue('email')}</Field>
                {contactReady&&contactEditing?<div className="sm:col-span-2">{/* Pressing Done must not leave the field first: its message would push this button out from under the press. */}<Button type="button" variant="outline" onMouseDown={event=>event.preventDefault()} onClick={closeContact}>{ar?'تم':'Done'}</Button></div>:null}
              </div>
              {stage === 'details' && couponCode && couponField}
            </section>
          </div>
          <div className="checkout-payment-stage">
            <div className="mb-5 flex items-center justify-between gap-3 lg:hidden"><h2 ref={stage==='payment'?stepHeading:undefined} tabIndex={-1} className="m-0 scroll-mt-24 text-xl font-semibold outline-none">{ar?'المراجعة والدفع':'Review & payment'}</h2><button type="button" disabled={working||!!attempt} className="pf-link-button" onClick={()=>focusDetails()}>{ar?'رجوع':'Back'}</button></div>
            {deliveryCustomer?<div className="qc-place mb-4 lg:hidden"><MapPinIcon className="qc-row-icon" aria-hidden="true" /><div className="qc-place-text"><p className="qc-place-title"><span>{ar?'التوصيل إلى':'Delivering to'}</span> <strong>{deliveryCustomer.name}</strong></p><p className="qc-place-address">{deliveryCustomer.address}, {deliveryCustomer.city}, {emirateLabel(locale,deliveryCustomer.emirate)}</p></div><button type="button" disabled={working||!!attempt} className="pf-link-button" onClick={()=>focusDetails()}>{ar?'تغيير':'Change'}</button></div>:null}
            <section className="checkout-payment-section" aria-labelledby="payment-details-heading"><h3 className="sr-only" id="payment-details-heading">{t(locale,'checkoutPayment')}</h3><PaymentChoices locale={locale} value={selectedPayment} online={stripeOptionVisible} testMode={stripeTestMode} legacyCard={attempt?.customer.payment==='card'} onChange={changePayment}/>
              {selectedPayment==='stripe'?<p className="mt-4 flex items-start gap-2 text-xs leading-5"><LockClosedIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true"/>{stripeTestMode?(ar?'استخدم بطاقة اختبار؛ لن يتم تحصيل أموال حقيقية.':'Use a test card; no money will be charged.'):(ar?'ستنتقل إلى صفحة آمنة لإتمام الدفع. قد يطلب مصرفك تأكيد العملية.':'You’ll continue to a secure payment page. Your bank may ask you to verify the payment.')}</p>:null}
              {offered.length?<div className="mt-6" role="group" aria-labelledby="delivery-instructions-heading"><h3 id="delivery-instructions-heading" className="mb-3 text-base font-semibold">{ar?'تعليمات التوصيل (اختياري)':'Delivery instructions (optional)'}</h3>
                <div className="checkout-instructions">{offered.map(item=>{const on=instructions.includes(item.id);const Glyph=instructionIcons[item.id];return <button key={item.id} type="button" className="checkout-instruction" aria-pressed={on} onClick={()=>setInstructions(current=>on?current.filter(id=>id!==item.id):[...current,item.id])}><Glyph aria-hidden="true"/><span>{ar?item.ar:item.en}</span></button>;})}</div></div>:null}
              {stage === 'payment' && couponField}
              {selectedPayment!=='stripe'&&!couponCode?<details className="checkout-optional mt-5"><summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium">{ar?'هل لديك قسيمة مكافآت؟':'Have a reward voucher?'}<ChevronDownIcon className="size-4" aria-hidden="true"/></summary><Field className="py-3"><FieldLabel htmlFor="checkout-form-field-12">{t(locale,'checkoutVoucher')}</FieldLabel><div className="flex gap-2"><Input id="checkout-form-field-12" value={voucherCode} maxLength={27} placeholder="AM-…" onChange={event=>setVoucherCode(event.target.value.toUpperCase())} autoComplete="off"/><Button type="submit" variant="outline" disabled={working||!!attempt}>{ar?'تطبيق':'Apply'}</Button></div><FieldDescription>{t(locale,'checkoutVoucherHint')}</FieldDescription></Field></details>:null}
              {(()=>{const offerEmail=!account?.marketingEmail,offerWhatsapp=!account?.marketingWhatsapp;const mobile=formatPhone(reviewed?.customer.whatsapp??reviewed?.customer.mobile??'');if(!offerEmail&&!offerWhatsapp)return null;return <fieldset className="checkout-offers mt-5 grid gap-3 border-0 p-0" disabled={working||!!attempt}>
                <legend className="float-left mb-1 w-full p-0 text-sm font-semibold">{consent.optionalHeading}</legend>
                <p className="m-0 text-xs leading-5">{consent.checkoutLead}</p>
                {offerEmail?<Field orientation="horizontal" className="items-start"><Checkbox id="checkout-offers-email" className="mt-0.5" checked={optIn.email} onCheckedChange={value=>setOptIn(current=>({...current,email:value===true}))} aria-describedby="checkout-offers-email-help"/><div className="grid gap-0.5"><FieldLabel htmlFor="checkout-offers-email" className="cursor-pointer">{consent.emailLabel}</FieldLabel><FieldDescription id="checkout-offers-email-help" className="text-xs">{consent.emailHelp}</FieldDescription></div></Field>:null}
                {offerWhatsapp?<Field orientation="horizontal" className="items-start"><Checkbox id="checkout-offers-whatsapp" className="mt-0.5" checked={optIn.whatsapp} onCheckedChange={value=>setOptIn(current=>({...current,whatsapp:value===true}))} aria-describedby="checkout-offers-whatsapp-help"/><div className="grid gap-0.5"><FieldLabel htmlFor="checkout-offers-whatsapp" className="cursor-pointer">{consent.whatsappLabel}</FieldLabel><FieldDescription id="checkout-offers-whatsapp-help" className="text-xs">{consent.checkoutWhatsappHelp(mobile)}</FieldDescription></div></Field>:null}
              </fieldset>;})()}
            </section>
          </div>
        </fieldset>
        <div className="checkout-details-help px-5 pb-4 lg:hidden"><Link className="inline-flex min-h-11 items-center text-sm font-medium" href="/contact">{ar?'تحتاج مساعدة؟':'Need help with your order?'}</Link></div>
      </form>
      <aside className={`checkout-order-panel min-w-0 rounded-2xl  p-5 lg:sticky lg:top-6 lg:p-6 ${stage==='details'?'hidden lg:block':''}`} aria-labelledby="checkout-summary">
        <div className="mb-2 flex items-center justify-between gap-3"><h2 ref={summary} tabIndex={-1} className="m-0 scroll-mt-24 text-lg font-semibold outline-none" id="checkout-summary">{t(locale,'checkoutOrderSummary')}</h2><button type="button" aria-expanded={orderExpanded} aria-controls="checkout-order-items" className="pf-link-button inline-flex items-center gap-1 lg:hidden" onClick={()=>setOrderExpanded(value=>!value)}>{orderExpanded?(ar?'إخفاء':'Hide'):(ar?'عرض التفاصيل':'Details')}<ChevronDownIcon className="size-4" aria-hidden="true"/></button><Link href="/cart" className="hidden min-h-11 items-center text-sm font-medium lg:inline-flex">{ar?'تعديل':'Edit'}</Link></div>
        <div id="checkout-order-items" className={orderExpanded?'':'hidden lg:block'}>{total?<ul className="m-0 list-none p-0">{total.lines.map(line=><li key={line.productId} className="flex items-start gap-3 py-3"><ProductImage locale={locale} src={basket.find(item=>item.id===line.productId)?.image??'/product-placeholder.svg'} alt="" width={56} height={56} sizes="56px" className="size-14 shrink-0 rounded-lg object-contain"/><span className="min-w-0 flex-1 text-sm font-medium leading-5">{line.name}{line.variantLabel?<span className="block text-xs">{line.variantLabel}</span>:null}<span className="mt-1 block text-xs font-normal">{tf(locale,'checkoutQty',{count:line.quantity})}</span></span><strong className="shrink-0 text-sm tabular-nums">{amount(line.lineTotalMinor)}</strong></li>)}</ul>:basketLines()}</div>
        {total?.delivery?<p className="my-3 text-sm">{ar?'وقت التوصيل التقديري':'Estimated delivery'}: {total.delivery.estimatedMinutes} {ar?'دقيقة':'minutes'} · {total.delivery.branchName}</p>:null}
        {total?<dl className="checkout-bill my-5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 text-sm tabular-nums"><dt>{t(locale,'checkoutItems')}</dt><dd className="m-0 text-end">{amount(total.subtotalMinor)}</dd>{total.coupon && <><dt>{ar ? 'خصم الرمز' : 'Coupon discount'} <bdi dir="ltr">({total.coupon.code})</bdi></dt><dd className="m-0 text-end">−{amount(total.coupon.discountMinor)}</dd></>}{total.voucher?<><dt>{t(locale,'checkoutRewardVoucher')}</dt><dd className="m-0 text-end">−{amount(total.voucher.discountMinor)}</dd></>:null}<dt>{t(locale,'checkoutDelivery')}</dt><dd className={total.deliveryFeeMinor?'m-0 text-end':'m-0 text-end font-semibold text-save!'}>{total.deliveryFeeMinor?amount(total.deliveryFeeMinor):(ar?'مجاني':'FREE')}</dd><dt>{total.vatMode==='inclusive'?t(locale,'checkoutVatIncluded'):t(locale,'checkoutVat')}</dt><dd className="m-0 text-end">{amount(total.taxMinor)}</dd><dt className="pt-4 text-lg font-semibold">{t(locale,'checkoutTotal')}</dt><dd className="m-0 pt-4 text-end text-lg font-semibold">{amount(total.totalMinor)}</dd></dl>:<p className="my-5 min-h-18 text-sm leading-6" role="status">{working?t(locale,'checkoutChecking'):basketError|| (ar?'أضف تفاصيل التوصيل لتأكيد الإجمالي ورسوم التوصيل.':'Add your delivery details to confirm the total and delivery charge.')}</p>}
        <div className="hidden lg:block">{primaryAction('w-full min-h-12') }<p className="mt-3 text-center text-xs leading-5">{t(locale,'checkoutFinalTotalNote')}</p></div>
        {attempt?<p role="status" className="mt-4 text-sm leading-6">{t(locale,'checkoutPendingNotice')}</p>:null}
        <div className="mt-5 flex flex-wrap gap-x-4 text-xs"><Link className="inline-flex min-h-11 items-center" href="/shipping">{ar?'التوصيل':'Delivery'}</Link><Link className="inline-flex min-h-11 items-center" href="/privacy">{ar?'الخصوصية':'Privacy'}</Link><Link className="inline-flex min-h-11 items-center" href="/returns">{ar?'الإرجاع':'Returns'}</Link><Link className="inline-flex min-h-11 items-center" href="/contact">{ar?'تحتاج مساعدة؟':'Need help?'}</Link></div>
      </aside>
    </div>
    <div className="checkout-mobile-action lg:hidden">{primaryAction('w-full min-h-12',total?t(locale,'checkoutTotal'):(ar?'إجمالي المنتجات':'Item total'),total?<CurrencyAmount value={total.totalMinor/100} locale={locale}/>:(itemsEstimateMinor!==null?<CurrencyAmount value={itemsEstimateMinor/100} locale={locale}/>:'—'))}<p className="mt-2 mb-0 text-center text-xs leading-5">{stage==='details'?(ar?'تُضاف رسوم التوصيل عند المراجعة.':'Delivery is added when you review your order.'):t(locale,'checkoutFinalTotalNote')}</p></div>
  </section>;
}
