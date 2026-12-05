import type { CouponCategoryOption } from '@almina/contracts';

export type CategorySelection = { mainCategoryIds: string[]; categoryIds: string[]; subcategoryIds: string[] };
export const categoryKeys = { main: 'mainCategoryIds', section: 'categoryIds', subcategory: 'subcategoryIds' } as const;
/** The most ids a saved rule holds at each level (see the coupon contract). */
export const categoryLimits = { main: 30, section: 100, subcategory: 100 } as const;
export const noCategories = (): CategorySelection => ({ mainCategoryIds: [], categoryIds: [], subcategoryIds: [] });

export const isChosen = (value: CategorySelection, option: CouponCategoryOption) => value[categoryKeys[option.level]].includes(option.id);

/** Nearest first. */
export function ancestors(option: CouponCategoryOption, byId: ReadonlyMap<string, CouponCategoryOption>) {
  const found: CouponCategoryOption[] = [];
  for (let parent = option.parent ? byId.get(option.parent) : undefined; parent && found.length < 2; parent = parent.parent ? byId.get(parent.parent) : undefined) found.push(parent);
  return found;
}

export function descendants(id: string, options: CouponCategoryOption[]): CouponCategoryOption[] {
  return options.filter(option => option.parent === id).flatMap(child => [child, ...descendants(child.id, options)]);
}

function without(value: CategorySelection, rows: CouponCategoryOption[]): CategorySelection {
  const gone = new Set(rows.map(row => row.id));
  return { mainCategoryIds: value.mainCategoryIds.filter(id => !gone.has(id)), categoryIds: value.categoryIds.filter(id => !gone.has(id)), subcategoryIds: value.subcategoryIds.filter(id => !gone.has(id)) };
}

function add(value: CategorySelection, option: CouponCategoryOption): CategorySelection | null {
  const key = categoryKeys[option.level];
  if (value[key].includes(option.id)) return value;
  return value[key].length >= categoryLimits[option.level] ? null : { ...value, [key]: [...value[key], option.id] };
}

export type CategoryChange = { value: CategorySelection; excluded: CategorySelection; full: boolean };

/** Ticks or unticks one row. `excluded` is given only by the included-categories list: unticking something covered by a
 *  chosen parent then leaves it out, so staff can take everything and remove what they do not want.
 *  A left-out entry is only removed when staff act on it: ticking that row, or ticking a mixed parent (`everything`). */
export function toggleCategory(options: CouponCategoryOption[], value: CategorySelection, excluded: CategorySelection | null, option: CouponCategoryOption, on: boolean, everything = false): CategoryChange {
  const byId = new Map(options.map(row => [row.id, row]));
  const kept = excluded ?? noCategories();
  const below = descendants(option.id, options);
  const covered = ancestors(option, byId).some(parent => isChosen(value, parent));
  if (on) {
    const restored = excluded ? without(kept, everything ? [option, ...below] : [option]) : kept;
    if (covered) return { value, excluded: restored, full: false };
    const next = add(without(value, below), option);
    return next ? { value: next, excluded: restored, full: false } : { value, excluded: kept, full: true };
  }
  if (covered && excluded) {
    const next = add(without(kept, below), option);
    return next ? { value: without(value, [option, ...below]), excluded: next, full: false } : { value, excluded: kept, full: true };
  }
  // Left-out entries stay: they may have been set in the Exclusions section, and they only narrow the discount.
  return { value: without(value, [option, ...below]), excluded: kept, full: false };
}

/** Every top-level category. Anything already left out stays left out. */
export function selectAllCategories(options: CouponCategoryOption[]) {
  const ids = new Set(options.map(option => option.id));
  let value = noCategories(), full = false;
  for (const option of options.filter(row => !row.parent || !ids.has(row.parent))) {
    const next = add(value, option);
    if (next) value = next; else full = true;
  }
  return { value, full };
}
