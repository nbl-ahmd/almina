/** Where an order's shopper came from. Shared by the storefront and the API, so it stays free of runtime dependencies.
 *  Nothing here may affect pricing, stock, idempotency or whether an order succeeds: invalid input is dropped, never refused. */
export type MarketingAttribution = { source?: string; medium?: string; campaign?: string; referrerDomain?: string };

/** Campaign tags are typed by whoever builds a link: anything shaped like an address, phone number or free text is dropped.
 *  Shared by browser analytics and order attribution. */
export function validCampaignTag(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9 _.~+-]{1,100}$/.test(value) && !/\d{7,}/.test(value) ? value : undefined;
}

/** The form stored on orders: lowercased so that "Google" and "google" report as one source. */
export function campaignTag(value: unknown): string | undefined {
  return validCampaignTag(value)?.trim().toLowerCase() || undefined;
}

/** A host name only: no address, path, port, credentials or IP address. A leading `www.` is dropped. */
export function referringDomain(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 253) return undefined;
  const host = value.toLowerCase().replace(/^www\./, '');
  const labels = host.split('.');
  // A name needs a dot and an alphabetic (or punycode) ending, which also excludes IP addresses and `localhost`.
  if (labels.length < 2 || !labels.every(label => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return undefined;
  if (!/^([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(labels.at(-1)!) || /\d{7,}/.test(host)) return undefined;
  return host;
}

/** Keeps the four allowed fields that pass validation; every other key (`utm_term`, URLs, identifiers) is discarded. */
export function marketingAttribution(value: unknown): MarketingAttribution | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const source = campaignTag(input.source), medium = campaignTag(input.medium), campaign = campaignTag(input.campaign);
  const referrerDomain = referringDomain(input.referrerDomain);
  if (!source && !medium && !campaign && !referrerDomain) return undefined;
  return { ...(source ? { source } : {}), ...(medium ? { medium } : {}), ...(campaign ? { campaign } : {}), ...(referrerDomain ? { referrerDomain } : {}) };
}
