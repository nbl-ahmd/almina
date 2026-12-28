/* eslint-disable @next/next/no-img-element -- small static SVG files; the image optimizer adds nothing to them. */

/** The storefront's drawn artwork (DESIGN.md › Icons and artwork). Use it where something means something to the shopper: paying,
 *  saving, delivery, help. Controls such as chevrons, close and search stay Phosphor glyphs from storefront-icons. */
export type ArtName = 'bell' | 'call' | 'card' | 'care' | 'cash' | 'chat' | 'coupon' | 'door' | 'gift' | 'heart' | 'locate' | 'mail' | 'map'
  | 'medicine' | 'order' | 'person' | 'phone' | 'pin' | 'returns' | 'rider' | 'savings' | 'search' | 'shield' | 'star' | 'store' | 'travel';

/** Always decorative: the words beside it carry the meaning. `size` is the drawn size in CSS pixels. */
export function Art({ name, size = 40, className = '' }: { name: ArtName; size?: number; className?: string }) {
  return <img src={`/design/art/${name}.svg`} alt="" width={size} height={size} decoding="async" draggable={false} className={`qc-art ${className}`.trim()} data-art={name} />;
}

/** The picture for where an order stands: received, checked by the pharmacy, packed, on the way, or ended. */
export function orderArt(status: string): ArtName {
  return ({ confirmed: 'shield', packed: 'medicine', dispatched: 'rider', cancelled: 'returns', refunded: 'returns' } as Record<string, ArtName>)[status] ?? 'order';
}

/** The picture for a category without a photo of its own. */
export function categoryArt(name: string): ArtName {
  if (/travel|سفر/i.test(name)) return 'travel';
  if (/medicine|vitamin|supplement|tablet|pain|fever|cold|allerg|دواء|أدوية|فيتامين|مكمل/i.test(name)) return 'medicine';
  return 'care';
}
