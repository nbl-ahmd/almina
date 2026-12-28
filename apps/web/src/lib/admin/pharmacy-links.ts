import { pharmacyListQuerySchema, type PharmacyListQuery } from '@almina/contracts';

/** The pharmacy list state kept in the address. Anything unreadable falls back to the full first page. */
export function readPharmacyQuery(query: Record<string, unknown>): PharmacyListQuery {
  const pick = (name: keyof typeof pharmacyListQuerySchema.shape) => {
    const value = typeof query[name] === 'string' && query[name].trim() ? query[name].trim() : undefined;
    return value !== undefined && pharmacyListQuerySchema.shape[name].safeParse(value).success ? { [name]: value } : {};
  };
  return pharmacyListQuerySchema.parse({ ...pick('view'), ...pick('q'), ...pick('category'), ...pick('offset') });
}
export function pharmacyParams(query: PharmacyListQuery) {
  return new URLSearchParams([...(query.view !== 'all' ? [['view', query.view]] : []), ...(query.q ? [['q', query.q]] : []),
    ...(query.category ? [['category', query.category]] : []), ...(query.offset ? [['offset', String(query.offset)]] : [])] as [string, string][]);
}
export function pharmacyHref(query: PharmacyListQuery) {
  const text = pharmacyParams(query).toString();
  return `/admin/products${text ? `?${text}` : ''}`;
}
