/* eslint-disable @next/next/no-img-element -- small static SVG files; the image optimizer adds nothing to them. */

/** The storefront's drawn artwork (DESIGN.md › Icons and artwork): money saved, coupons, payment methods, and empty or finished screens.
 *  Everything else (rows, buttons, status, help) is a Phosphor icon from storefront-icons. */
export type ArtName = 'card' | 'care' | 'cash' | 'coupon' | 'heart' | 'order' | 'savings' | 'search';

/** Always decorative: the words beside it carry the meaning. `size` is the drawn size in CSS pixels. */
export function Art({ name, size = 40, className = '' }: { name: ArtName; size?: number; className?: string }) {
  return <img src={`/design/art/${name}.svg`} alt="" width={size} height={size} decoding="async" draggable={false} className={`qc-art ${className}`.trim()} data-art={name} />;
}
