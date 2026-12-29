import {
  ArrowReturnIcon, BanknotesIcon, BellIcon, BuildingStorefrontIcon, CareIcon, ChatBubbleLeftRightIcon, CreditCardIcon, GiftIcon, HeartIcon, HomeIcon,
  MapPinIcon, OfferSealIcon, PackageIcon, RiderIcon, ShieldCheckIcon, TicketIcon,
} from './storefront-icons';

const vectors = {
  delivery: [RiderIcon, 'teal'], returns: [ArrowReturnIcon, 'yellow'], shop: [BuildingStorefrontIcon, 'coral'], cash: [BanknotesIcon, 'green'], card: [CreditCardIcon, 'blue'],
  secure: [ShieldCheckIcon, 'green'], offer: [OfferSealIcon, 'yellow'], coupon: [TicketIcon, 'coral'], orders: [PackageIcon, 'yellow'], saved: [HeartIcon, 'coral'],
  address: [MapPinIcon, 'teal'], home: [HomeIcon, 'teal'], reminder: [BellIcon, 'yellow'], reward: [GiftIcon, 'purple'], help: [ChatBubbleLeftRightIcon, 'teal'], care: [CareIcon, 'teal'],
} as const;
export type ServiceIconName = keyof typeof vectors;

/** A small two-colour vector: ink lines over one flat colour (DESIGN.md › Vectors explain, icons operate). It names a service, an offer or an account
 *  row; it is never a button and always sits beside its words. */
export function ServiceIcon({ name, className = '' }: { name: ServiceIconName; className?: string }) {
  const [Vector, tone] = vectors[name];
  return <Vector weight="duotone" aria-hidden="true" data-tone={tone} className={`service-icon ${name === 'delivery' ? 'service-icon-directional ' : ''}${className}`.trim()} />;
}
