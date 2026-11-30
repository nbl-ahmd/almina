type CatalogFailure = 'connection' | 'missing-route' | 'http' | 'format';
const developmentHints: Record<CatalogFailure, string> = {
  connection: 'Cannot reach the catalog API. Start the full compatibility API with npm run dev:api and check API_ORIGIN / LEGACY_API_ORIGIN.',
  'missing-route': 'The configured API does not serve this catalog route. Start the full compatibility API with npm run dev:api; the foundation API serves /api/v1 only.',
  http: 'The catalog API returned an unsuccessful response. Check that its local database is enabled and available.',
  format: 'The catalog API returned an unexpected response format. LEGACY_API_ORIGIN must serve the compatibility catalog routes.',
};
export class CatalogUnavailable extends Error {
  /** `reason` and `status` appear beside the error in server logs; browsers only ever receive the digest. */
  readonly reason: CatalogFailure;
  declare readonly status?: number;
  constructor(reason: CatalogFailure = 'format', development = false, status?: number) {
    super(`Catalog service unavailable${development ? `. ${developmentHints[reason]}` : ''}`);
    this.name = 'CatalogUnavailable';
    this.reason = reason;
    if (status !== undefined) this.status = status;
  }
}
export async function readCatalogResponse(response: Response, allowMissing: boolean, development: boolean): Promise<unknown> {
  if (response.status === 404) {
    if (allowMissing) return null;
    throw new CatalogUnavailable('missing-route', development, response.status);
  }
  if (!response.ok) throw new CatalogUnavailable('http', development, response.status);
  try { return await response.json() as unknown; }
  catch { throw new CatalogUnavailable('format', development, response.status); }
}
export function catalogArray(value: unknown, development: boolean): unknown[] {
  if (!Array.isArray(value)) throw new CatalogUnavailable('format', development);
  return value;
}
