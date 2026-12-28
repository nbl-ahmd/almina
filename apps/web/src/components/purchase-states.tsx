import Link from './app-link';
import { t, type Locale } from '../lib/i18n';

/** Grey shapes in the size and place of the real cart, so nothing jumps when it arrives. */
export function CartSkeleton({ locale, title = true }: { locale: Locale; title?: boolean }) {
  return <div className="purchase-body purchase-skeleton">
    {title ? <h1 className="sr-only">{t(locale, 'cartPageTitle')}</h1> : null}
    <p role="status" className="sr-only">{t(locale, 'cartLoading')}</p>
    <div aria-hidden="true">
      <div className="cart-active-heading"><span className="skeleton size-11 rounded-full" /><span className="skeleton h-6 w-28" /></div>
      <div className="cart-layout grid items-start gap-5 lg:gap-8">
        <div className="pf-card py-1">{[0, 1].map(row => <div key={row} className="purchase-skeleton-line"><span className="skeleton size-16 rounded-xl" /><span className="grid flex-1 gap-2"><span className="skeleton h-4 w-3/4" /><span className="skeleton h-4 w-1/3" /></span></div>)}</div>
        <div className="cart-summary pf-card"><span className="skeleton h-6 w-1/2" /><span className="skeleton h-4 w-full" /><span className="skeleton h-4 w-full" /><span className="skeleton h-12 w-full rounded-full" /></div>
      </div>
    </div>
  </div>;
}

export function CheckoutSkeleton({ locale }: { locale: Locale }) {
  const card = (rows: number) => <div className="purchase-skeleton-card"><span className="skeleton h-5 w-2/5" />{Array.from({ length: rows }, (_, row) => <span key={row} className="skeleton h-12 w-full rounded-xl" />)}</div>;
  return <div className="checkout-flow purchase-body purchase-skeleton">
    <h1 className="sr-only">{t(locale, 'checkoutTitle')}</h1>
    <p role="status" className="sr-only">{t(locale, 'checkoutLoading')}</p>
    <div aria-hidden="true">
      <div className="checkout-topbar"><span className="skeleton size-11 rounded-full" /><span className="skeleton h-6 w-28" /><span className="size-11" /></div>
      <div className="checkout-progress"><span className="skeleton h-7 w-full rounded-full" /></div>
      <div className="checkout-grid grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10"><div className="grid gap-2">{card(4)}{card(3)}</div><div className="hidden lg:block">{card(3)}</div></div>
    </div>
  </div>;
}

export function EmptyCart({ locale, heading = 'h2' }: { locale: Locale; heading?: 'h1' | 'h2' }) {
  const Heading = heading;
  return <div className="cart-empty">
    {/* eslint-disable-next-line @next/next/no-img-element -- static SVG scene */}
    <img src="/design/art/empty-bag.svg" alt="" width={200} height={160} className="cart-empty-art" />
    <Heading>{t(locale, 'cartEmptyTitle')}</Heading>
    <p>{t(locale, 'cartEmptyBody')}</p>
    <div className="cart-empty-actions"><Link className="button" href="/products">{t(locale, 'cartStartShopping')}</Link><Link className="cart-empty-link" href="/offers">{t(locale, 'cartViewOffers')}</Link></div>
  </div>;
}
