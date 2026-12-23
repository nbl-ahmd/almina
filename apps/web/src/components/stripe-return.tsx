'use client';
import {ConfirmationMark,CheckoutProgress} from './checkout-ui';
import {GoogleCustomerReviews} from './google-customer-reviews';
import type {GoogleCommerceConfiguration, ReviewReceipt} from '../lib/google/commerce';
import {readCoupon, saveCoupon} from '../lib/checkout/coupon';
import {clearPending, markPaid, readPending, saveDraft, savePending} from '../lib/checkout/pending';
import {CheckoutFailure, sendCheckoutRequest} from '../lib/checkout/send';
import {storedCart} from '../lib/catalog/browser-cart';
import {reconcilePaidCart} from '../lib/payments/paid-cart';
import {trackCardPurchase} from '../lib/analytics/purchase';
import {useEffect,useState} from 'react';
import {stripeCheckoutDtoSchema,type CheckoutInput} from '@almina/contracts';
import type {z} from 'zod';
import {useRouter} from 'next/navigation';
import Link from './app-link';
import {Button} from './ui/button';
import type {Locale} from '../lib/i18n';
import CheckoutLink from './checkout-link';
import {renderedAsGuest} from '../lib/account/session-hint';
type Payment=z.infer<typeof stripeCheckoutDtoSchema>;
/** `missing`: this tab holds no payment. `unverified`: the outcome is unknown. `not_started`: no payment was ever opened. */
type Problem='missing'|'unverified'|'not_started';
/** Refusals that need the customer to look at the order again before another payment can start. */
const needsReview=new Set(['PRICE_CHANGED','INSUFFICIENT_STOCK','PRODUCT_UNAVAILABLE','MINIMUM_ORDER','INVALID_TRANSITION','IDEMPOTENCY_CONFLICT','COMMERCE_UNAVAILABLE','COUPON_UNAVAILABLE','COUPON_NOT_APPLICABLE','COUPON_MINIMUM','COUPON_COMBINATION','COUPON_PAYMENT_MINIMUM','COUPON_SIGN_IN_REQUIRED','COUPON_ALREADY_USED','DELIVERY_LOCATION_REQUIRED','ADDRESS_NOT_SERVICEABLE']);

function pendingCard():CheckoutInput|null{
  const pending=readPending();
  return pending?.customer.payment==='stripe'?pending:null;
}
function basketMatches(items:CheckoutInput['items']){
  const key=(rows:{id:string;quantity:number}[])=>rows.map(row=>row.id+':'+row.quantity).sort().join();
  try{return key(storedCart())===key(items.map(item=>({id:item.productId,quantity:item.quantity})));}catch{return true;}
}

export function StripeReturn({locale,cancelled,returned=false,testMode=true,googleReviews,nonce}:{locale:Locale;cancelled:boolean;returned?:boolean;testMode?:boolean;googleReviews?:GoogleCommerceConfiguration;nonce?:string | undefined}){
  const router=useRouter();
  const ar=locale==='ar';
  const [reviewReceipt,setReviewReceipt]=useState<ReviewReceipt|null>(null);
  const [payment,setPayment]=useState<Payment|null>(null),[problem,setProblem]=useState<Problem|null>(null),[notice,setNotice]=useState(''),[working,setWorking]=useState(true);
  /** Asks the server, which asks Stripe. Nothing shown here counts as paid until that answer says so. */
  async function check(cancel:boolean):Promise<Payment>{
    const pending=pendingCard();if(!pending)throw new CheckoutFailure('NO_PAYMENT',true);
    const confirmed=stripeCheckoutDtoSchema.parse(await sendCheckoutRequest('/api/checkout/stripe/'+(cancel?'cancel':'status'),{idempotencyKey:pending.idempotencyKey}));
    if(!confirmed.testMode&&confirmed.paymentReceived){try{await reconcilePaidCart(confirmed.orderId,confirmed.totals.lines);}catch{/* Payment success is durable even if browser cart storage fails. */}}
    if (!confirmed.testMode && confirmed.paymentReceived && confirmed.totals.coupon?.code === readCoupon()) saveCoupon('');
    if (!confirmed.testMode && confirmed.state === 'paid' && confirmed.paymentReceived) trackCardPurchase(confirmed.orderId, confirmed.totals, pending.metaSignal?.eventId);
    if (!confirmed.testMode && confirmed.state==='paid' && confirmed.paymentReceived && confirmed.createdAt) setReviewReceipt({orderId:confirmed.orderId,email:pending.customer.email,createdAt:confirmed.createdAt,deliveryCountry:'AE'}); else setReviewReceipt(null);
    if(confirmed.paymentReceived)markPaid(pending);
    setPayment(confirmed);setProblem(null);
    return confirmed;
  }
  function failed(failure:unknown){
    const code=failure instanceof CheckoutFailure?failure.code:'';
    if(code==='NO_PAYMENT'){setPayment(null);setProblem('missing');}
    else if(failure instanceof CheckoutFailure&&failure.status===404){setPayment(null);setProblem('not_started');}
    else setProblem('unverified');
  }
  async function refresh(cancel=false){
    setWorking(true);setNotice('');
    try{await check(cancel);}catch(failure){failed(failure);}
    finally{setWorking(false);}
  }
  useEffect(()=>{let active=true;void Promise.resolve().then(()=>{if(active)void refresh(cancelled);});return()=>{active=false;};},[cancelled]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Leaves this payment behind and returns to checkout with the same details, where prices and stock are checked again. */
  function toCheckout(method:'cash'|'stripe'){
    const pending=pendingCard();if(pending)saveDraft(pending.customer,method);
    // A full page load on purpose: checkout's security policy applies only to a document opened there.
    clearPending();window.location.assign('/checkout'); // eslint-disable-line @next/next/no-location-assign-relative-destination
  }
  async function payAgain(){
    setWorking(true);setNotice('');
    try{
      const pending=pendingCard();if(!pending)throw new CheckoutFailure('NO_PAYMENT',true);
      const changed=!basketMatches(pending.items);
      // An open payment page is reused, so there is never a second one for the same order. If the basket has changed since,
      // that payment is for the old basket: it is closed and confirmed unpaid before checkout starts again.
      if(payment?.state==='awaiting_payment'){
        const latest=await check(changed);
        if(!changed&&latest.state==='awaiting_payment'&&latest.checkoutUrl){window.location.assign(latest.checkoutUrl);return;}
        if(latest.state!=='expired'){setWorking(false);return;}
      }
      if(changed){toCheckout('stripe');return;}
      // A payment that never started keeps its key; an ended one needs a new key. Saved before sending, as at checkout.
      const next=problem==='not_started'?pending:{...pending,idempotencyKey:crypto.randomUUID()};
      savePending(next);
      const started=stripeCheckoutDtoSchema.parse(await sendCheckoutRequest('/api/checkout/stripe/start',next));
      window.location.assign(started.checkoutUrl??'/checkout/stripe');
    }catch(failure){
      if(failure instanceof CheckoutFailure&&failure.definite&&needsReview.has(failure.code)){toCheckout('stripe');return;}
      if(failure instanceof CheckoutFailure&&failure.code==='NO_PAYMENT')failed(failure);
      else setNotice(ar?'تعذّر بدء الدفع. حاول مرة أخرى.':'We couldn’t start the payment. Please try again.');
      setWorking(false);
    }
  }
  async function payCash(){
    setWorking(true);setNotice('');
    try{
      // The card payment is closed and confirmed unpaid first, so the customer can never pay twice.
      if(payment?.state==='awaiting_payment'){
        const closed=await check(true);
        if(closed.paymentReceived||closed.state!=='expired'){setWorking(false);return;}
      }
      toCheckout('cash');
    }catch{setNotice(ar?'تعذّر إلغاء الدفع بالبطاقة. حاول مرة أخرى.':'We couldn’t close the card payment. Please try again.');setWorking(false);}
  }
  const isTest=payment?.testMode??testMode;
  const paid=!!payment&&payment.state==='paid'&&payment.paymentReceived;
  const unpaid=!!payment&&!payment.paymentReceived&&(payment.state==='awaiting_payment'||payment.state==='expired');
  // Stripe sends the customer to the success address only after taking the payment, so a short delay is not a failure.
  const confirming=unpaid&&returned&&payment.state==='awaiting_payment';
  const notCompleted=problem==='not_started'||(!problem&&unpaid&&!confirming);
  const message=problem==='unverified'?(ar?'لم نتمكن من تأكيد الدفع بعد':'We couldn’t confirm your payment yet')
    :problem==='missing'?(ar?'تعذّر العثور على الدفع':'Payment not found')
    :notCompleted?(ar?'لم يكتمل الدفع':'Payment not completed')
    :paid?(isTest?(ar?'نجح الدفع التجريبي':'Test payment successful'):(ar?'تم استلام الدفع':'Payment received'))
    :payment?.state==='refunded'?(isTest?(ar?'تم رد المبلغ التجريبي وأُعيد المخزون':'Test payment refunded — stock released'):(ar?'تم رد المبلغ':'Payment refunded'))
    :['refund_pending','partially_refunded','disputed'].includes(payment?.state??'')?(ar?'الطلب قيد مراجعة الدفع':'Payment review in progress')
    :confirming?(ar?'في انتظار تأكيد الدفع':'Waiting for payment confirmation')
    :(ar?'جارٍ التحقق من الدفع':'Checking your payment');
  const explanation=problem==='unverified'?(ar?'لا تدفع مرة أخرى الآن. تحقق من الحالة بعد لحظات أو تواصل مع الصيدلية.':'Please don’t pay again yet. Check again in a moment, or contact the pharmacy.')
    :problem==='missing'?(ar?'تعذر التحقق من الدفع. أعد المحاولة من المتصفح الذي بدأت منه.':'We could not verify this payment. Retry in the browser where you started checkout.')
    :notCompleted?(ar?'لم نستلم دفعتك، لذلك لم يتم تقديم طلبك. سلتك وبيانات التوصيل محفوظة.':'We haven’t received your payment, so your order has not been placed. Your basket and delivery details are saved.')
    :paid&&!isTest?(ar?'تم استلام طلبك. سيتواصل معك فريق الصيدلية بشأن التوصيل.':'Your order has been received. Our pharmacy team will contact you about delivery.')
    :confirming?(ar?'سيظهر طلبك بعد تأكيد الدفع. لا تدفع مرة أخرى.':'Your order is placed as soon as the payment is confirmed. Please don’t pay again.')
    :payment&&!isTest?(ar?'يمكنك التواصل مع الصيدلية لمتابعة طلبك.':'Contact the pharmacy about your order.'):'';
  // An order number is shown only for a payment that reached the pharmacy.
  const orderPlaced=!!payment&&payment.paymentReceived;
  const money=(minor:number)=>new Intl.NumberFormat(ar?'ar-AE':'en-AE',{style:'currency',currency:'AED'}).format(minor/100);
  return <><GoogleCustomerReviews config={googleReviews??{merchantId:5884188879,deliveryBusinessDays:6,survey:false,widget:false}} receipt={reviewReceipt} nonce={nonce} locale={locale}/><section className={`checkout-flow checkout-payment-result mx-auto max-w-xl rounded-2xl  p-5 sm:p-8 ${paid?'checkout-completion':''}`} aria-labelledby="stripe-title">
    <CheckoutProgress stage={paid?'complete':'payment'} locale={locale}/>{paid?<ConfirmationMark/>:null}
    <h1 id="stripe-title" aria-live="polite" className="mb-3 text-2xl">{message}</h1>
    {explanation?<p className="text-sm" role={problem?'alert':undefined}>{explanation}</p>:null}
    {isTest&&payment?<p className="text-sm">{ar?'لا تُحصّل أموال حقيقية ولا يتم توصيل طلب تجريبي.':'No real money is collected and no test order will be delivered.'}</p>:null}
    {orderPlaced?<p className="text-sm">{isTest?(ar?'مرجع الاختبار: ':'Test reference: '):(ar?'رقم الطلب: ':'Order number: ')}<strong>{payment.orderId}</strong></p>:null}
    {paid&&!isTest?<ul className="payment-result-lines" aria-label={ar?'المنتجات':'Items'}>{payment.totals.lines.map(line=><li key={line.productId}><span><bdi>{line.name}</bdi> <small>× {line.quantity}</small></span><strong>{money(line.lineTotalMinor)}</strong></li>)}</ul>:null}
    {payment&&!isTest?<p className="text-sm font-semibold">{ar?'الإجمالي: ':'Total: '}{money(payment.totals.totalMinor)}</p>:null}
    {payment?.totals.coupon && <p className="text-sm">{ar ? 'خصم الرمز' : 'Coupon discount'} <bdi dir="ltr">({payment.totals.coupon.code})</bdi>{' '}−{money(payment.totals.coupon.discountMinor)}</p>}
    {working?<p role="status" className="text-sm">{ar?'جارٍ التحقق من الدفع…':'Verifying your payment…'}</p>:null}
    {notice?<p role="alert" className="text-sm text-danger">{notice}</p>:null}
    <div className="mt-5 flex flex-wrap gap-3">
      {notCompleted?<>
        <Button disabled={working} onClick={()=>{void payAgain();}}>{ar?'حاول الدفع مرة أخرى':'Try payment again'}</Button>
        <Button variant="outline" disabled={working} onClick={()=>{void payCash();}}>{ar?'الدفع نقداً عند الاستلام':'Pay cash on delivery'}</Button>
        {payment?.state==='awaiting_payment'?<Button variant="outline" disabled={working} onClick={()=>{void refresh();}}>{ar?'التحقق من حالة الدفع':'Check payment status'}</Button>:null}
        <Link className="button button-secondary" href="/cart">{ar?'تعديل السلة':'Change basket'}</Link>
      </>:null}
      {confirming||problem==='unverified'?<>
        <Button disabled={working} onClick={()=>{void refresh();}}>{ar?'التحقق من حالة الدفع':'Check payment status'}</Button>
        {confirming&&payment.checkoutUrl?<a className="button button-secondary" href={payment.checkoutUrl}>{ar?'العودة إلى صفحة الدفع':'Return to the payment page'}</a>:null}
      </>:null}
      {paid&&!isTest?<Link className="button" href={`/account/orders/${payment.orderId}`}>{renderedAsGuest()?(ar?'تسجيل الدخول والمتابعة':'Sign in to track'):(ar?'تتبع طلبك':'Track your order')}</Link>:null}
      {payment&&!unpaid&&!problem?<Button variant={paid&&!isTest?'outline':'default'} onClick={()=>{clearPending();router.push(isTest?'/checkout':'/products');}}>{isTest?(ar?'العودة للدفع':'Back to checkout'):(ar?'متابعة التسوق':'Continue shopping')}</Button>:null}
      {problem==='missing'?<CheckoutLink className="button button-secondary">{ar?'العودة للدفع':'Back to checkout'}</CheckoutLink>:null}
      {!isTest?<Link className="button button-secondary" href="/contact">{ar?'تواصل مع الصيدلية':'Contact pharmacy'}</Link>:null}
    </div>
  </section></>;
}
