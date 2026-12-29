/** The whole percentage a sale price takes off, for the "Save" labels on the card, the product page and the cart. Display only.
 *  Rounded down, so the shop never claims more than it gives. The one exception is a sale price that is itself a whole percentage off,
 *  rounded to the nearest fil: half of AED 124.95 sells at 62.48 and is 50%, not 49%. Compared in fils to avoid float drift. */
export function savingPercent(formerPrice: number | null, price: number | null): number {
  if (formerPrice === null || price === null || !Number.isFinite(formerPrice) || !Number.isFinite(price)) return 0;
  const former = Math.round(formerPrice * 100), current = Math.round(price * 100);
  if (former <= 0 || current < 0 || current >= former) return 0;
  const percent = Math.floor((former - current) * 100 / former);
  return percent < 99 && Math.round(former * (99 - percent) / 100) === current ? percent + 1 : percent;
}
