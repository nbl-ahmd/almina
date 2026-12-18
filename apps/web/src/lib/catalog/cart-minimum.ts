/** How many AED the basket is short of the shop's minimum order; 0 when it is met or either figure is unknown.
 *  Display only: checkout still enforces the minimum on the server. Compared in fils to avoid float drift. */
export function minimumShortfall(itemsTotal: number | null, minimum: number | undefined): number {
  if (!minimum || itemsTotal === null) return 0;
  const short = Math.round(minimum * 100) - Math.round(itemsTotal * 100);
  return short > 0 ? short / 100 : 0;
}
