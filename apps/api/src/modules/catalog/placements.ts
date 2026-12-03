import { ObjectId, type Document } from 'mongodb';

/** `product.placements` lists a product in places besides its main section (`category`) and subcategory. The three public
 *  filters mean "listed in": the main place or any placement. Both live on one product record, so a product is never
 *  returned twice. A record saved before placements existed has no field and is listed in its main place only. */
type Id = string | ObjectId;
const id = (value: Id) => value instanceof ObjectId ? value : new ObjectId(value);

/** Conditions to AND into a product match. `sections` is the set behind a main category (an empty set matches nothing). */
export function listedIn(filter: { category?: Id | undefined; subcategory?: Id | undefined; sections?: Id[] | undefined }): Document[] {
  const { category, subcategory, sections } = filter, conditions: Document[] = [];
  if (category && subcategory) conditions.push({ $or: [{ category: id(category), subcategory: id(subcategory) },
    { placements: { $elemMatch: { category: id(category), subcategory: id(subcategory) } } }] });
  else if (category) conditions.push({ $or: [{ category: id(category) }, { 'placements.category': id(category) }] });
  else if (subcategory) conditions.push({ $or: [{ subcategory: id(subcategory) }, { 'placements.subcategory': id(subcategory) }] });
  if (sections) { const ids = sections.map(id); conditions.push({ $or: [{ category: { $in: ids } }, { 'placements.category': { $in: ids } }] }); }
  return conditions;
}

/** A stable text key for comparing placement lists regardless of order. */
export const placementKey = (placements: unknown): string => (Array.isArray(placements) ? placements : [])
  .map(item => `${String((item as Document).category)}:${String((item as Document).subcategory ?? '')}`).sort().join('|');
