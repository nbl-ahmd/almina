'use client';
import { formatPhone } from '@almina/contracts/phone';
import { CustomerContactForm } from './customer-contact';
import { useState, useEffect } from 'react';
import { useAccountCopy } from './account-locale';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Field, FieldLabel, FieldDescription } from './ui/field';
import { consentCopy } from '../lib/account/consent-copy';
import Link from './app-link';
import { CustomerRewards } from './customer-rewards';
import { CustomerAddressBook } from './customer-address-book';
import { CustomerReminders } from './customer-reminders';
import { accountRequest } from './customer-sign-in';
import { ChevronRightIcon } from './storefront-icons';
import { ServiceIcon, type ServiceIconName } from './service-icon';
import { CheckoutSkeleton } from './purchase-states';
import { AccountGate, useAccountSession, type AccountState } from './account/account-session';
import { OrderCard } from './account/order-card';
import { OrdersSkeleton } from './account/account-skeleton';
import { useOrderProducts } from './account/use-order-products';

/** Offer opt-ins. Each toggle saves both channels, as the API expects; a failed save puts the box back as the server has it. */
function MarketingPreferences({ user, setUser, setMessage }: Pick<AccountState, 'user' | 'setUser' | 'setMessage'>) {
  const { a, locale } = useAccountCopy(), consent = consentCopy(locale);
  const [saving, setSaving] = useState(false);
  function save(next: { marketingEmail: boolean; marketingWhatsapp: boolean }) {
    if (saving) return; setSaving(true);
    // Optimistic: the box answers the tap at once and returns to the saved choice if the server refuses.
    const previous = current;
    setUser(value => value?.id === user.id ? { ...value, ...next } : value);
    void accountRequest('preferences', next).then(() => setMessage(consent.saved))
      .catch(() => { setUser(value => value?.id === user.id ? { ...value, ...previous } : value); setMessage(consent.saveFailed); }).finally(() => setSaving(false));
  }
  const current = { marketingEmail: user.marketingEmail === true, marketingWhatsapp: user.marketingWhatsapp === true };
  const mobile = formatPhone((user.whatsapp ?? user.mobile)?.trim() ?? '');
  return <section className="account-card" aria-labelledby="account-preferences"><h2 id="account-preferences" className="account-heading">{a('Your communication preferences')}</h2><p className="m-0 text-sm">{consent.settingsLead}</p>
    <Field orientation="horizontal" className="min-h-11 items-start"><Checkbox id="account-marketing-email" className="mt-0.5 w-5" checked={current.marketingEmail} disabled={saving} aria-describedby="account-marketing-email-help" onCheckedChange={value => save({ ...current, marketingEmail: value === true })} /><div className="grid flex-1 gap-0.5"><FieldLabel htmlFor="account-marketing-email" className="cursor-pointer">{consent.emailLabel}</FieldLabel><FieldDescription id="account-marketing-email-help" className="text-xs">{consent.settingsEmailHelp(user.email)}</FieldDescription></div></Field>
    <Field orientation="horizontal" className="min-h-11 items-start"><Checkbox id="account-marketing-whatsapp" className="mt-0.5 w-5" checked={current.marketingWhatsapp} disabled={saving || (!mobile && !current.marketingWhatsapp)} aria-describedby="account-marketing-whatsapp-help" onCheckedChange={value => save({ ...current, marketingWhatsapp: value === true })} /><div className="grid flex-1 gap-0.5"><FieldLabel htmlFor="account-marketing-whatsapp" className="cursor-pointer">{consent.whatsappLabel}</FieldLabel><FieldDescription id="account-marketing-whatsapp-help" className="text-xs">{mobile ? <>{consent.settingsWhatsappHelp(mobile)} {consent.whatsappRebind}</> : consent.whatsappNeedsMobile}</FieldDescription></div></Field>
  </section>;
}

/** Account home (Swiggy / Flipkart account screens): who is signed in, four shortcuts, the latest orders, then saved details. */
function AccountHome({ user, setUser, orders, ordersFailed, signOut, busy, message, setMessage, cloudName }: AccountState & { cloudName?: string | undefined }) {
  const { a, locale } = useAccountCopy();
  const [editingContact,setEditingContact]=useState(false);
  const recent = (orders ?? []).slice(0, 3);
  const products = useOrderProducts(recent);
  if(editingContact)return <CustomerContactForm customer={user} onCancel={()=>setEditingContact(false)} onSaved={async contact=>{setUser(current=>current?{...current,...contact}:current);setEditingContact(false);}}/>;
  const tiles: { href: string; label: string; icon: ServiceIconName }[] = [
    { href: '/account/orders', label: 'Orders', icon: 'orders' },
    { href: '/saved', label: 'Saved products', icon: 'saved' },
    { href: '#addresses', label: 'Addresses', icon: 'address' },
    { href: '/contact', label: 'Help', icon: 'help' },
  ];
  return <div className="account-column">
    <header className="account-card account-profile">
      <span className="account-avatar" aria-hidden="true">{(user.name||user.email).slice(0, 1).toUpperCase()}</span>
      <div className="min-w-0"><h1 className="account-title">{a('Your Al Mina account')}</h1><p className="m-0 text-sm">{user.name} · <bdi dir="ltr">{formatPhone(user.mobile??'')}</bdi>{user.whatsapp?<> · WhatsApp <bdi dir="ltr">{formatPhone(user.whatsapp)}</bdi></>:null}</p><p className="m-0 break-all text-sm">{a('Signed in as ')}<bdi>{user.email}</bdi></p></div>
      <Button type="button" variant="ghost" className="col-start-2 -ms-6 justify-self-start" onClick={()=>setEditingContact(true)}>{locale==='ar'?'تعديل تفاصيل التواصل':'Edit contact details'}</Button>
    </header>
    {message ? <p role="status" className="account-card text-sm">{a(message)}</p> : null}
    <nav className="account-tiles" aria-label={a('Account shortcuts')}>{tiles.map(tile => { const content = <><ServiceIcon name={tile.icon} /><span>{a(tile.label)}</span></>; return tile.href.startsWith('#') ? <a key={tile.href} href={tile.href}>{content}</a> : <Link key={tile.href} href={tile.href}>{content}</Link>; })}</nav>

    <section aria-labelledby="account-orders" className="account-orders">
      <div className="account-section-head"><h2 id="account-orders" className="account-heading">{a('Recent orders')}</h2>{recent.length ? <Link href="/account/orders">{a('View all orders')}<ChevronRightIcon className="size-4 rtl:rotate-180" aria-hidden="true" /></Link> : null}</div>
      {ordersFailed ? <p role="alert" className="account-card m-0 text-sm">{a('Your account is signed in, but orders could not load. Please refresh to try again.')}</p>
        : orders === null ? <OrdersSkeleton label={a('Loading your orders…')} />
          : recent.length ? <div className="order-list">{recent.map(order => <OrderCard key={order.orderId} order={order} products={products} cloudName={cloudName} />)}</div>
            : <p className="account-card m-0 text-sm">{a('No matching online orders yet. Purchases made using your verified email will appear here.')}</p>}
    </section>

    <CustomerRewards />
    <div id="addresses" className="scroll-mt-24"><CustomerAddressBook /></div>
    <CustomerReminders />
    <MarketingPreferences user={user} setUser={setUser} setMessage={setMessage} />
    <Link className="button button-secondary text-sm" href="/products">{a('Keep shopping')}</Link>
    <Button variant="outline" size="default" type="button" className="account-signout" disabled={busy} onClick={signOut}>{a('Sign out')}</Button>
  </div>;
}
export function CustomerAccount({ nonce, cloudName, checkout = false, guest }: { guest?: boolean | undefined; checkout?: boolean; nonce?: string | undefined; cloudName?: string | undefined }) {
  const { locale } = useAccountCopy();
  const { account, ...session } = useAccountSession({history:!checkout,guest});
  const canCheckout=!!account?.user.name?.trim()&&!!account?.user.mobile?.trim();
  useEffect(()=>{if(checkout&&canCheckout)window.location.replace('/checkout');},[checkout,canCheckout]);
  if(checkout&&canCheckout)return <CheckoutSkeleton locale={locale}/>;
  if(account&&(!account.user.name?.trim()||!account.user.mobile?.trim()))return <CustomerContactForm customer={account.user} onSaved={async contact=>{account.setUser(current=>current?{...current,...contact}:current);}}/>;
  return account ? <AccountHome key={account.user.id} {...account} cloudName={cloudName} /> : <AccountGate {...session} nonce={nonce} checkout={checkout} />;
}
