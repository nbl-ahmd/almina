// Temporary, dated acceptance of known domutils advisories, approved by the owner
// on 2026-12-23. This is NOT a mitigation: the vulnerable code stays installed.
//
// mjml (marketing email templates) reaches domutils 2.x and 3.x through cheerio,
// juice and posthtml. The only patched releases are 4.x, which those parents
// cannot load: forcing 4.1.2 stops mjml from rendering. The advisories are
// denial of service from crafted or deeply nested documents. Remove this file
// once mjml ships a compatible dependency chain.
export const expires = '2027-01-22T00:00:00Z';

export const advisories = [
  'GHSA-42h4-gpjh-8xhf',
  'GHSA-qx47-vpjg-465w',
  'GHSA-f3vc-4w2g-4762',
  'GHSA-5pwf-qwq7-cwxj',
  'GHSA-pvqx-4ghw-x6gp',
  'GHSA-67qx-9g9r-35qr',
].map(id => `https://github.com/advisories/${id}`);

// Only the copies under the mjml chain. Any other copy, including the one used by
// sanitize-html, must be a patched release.
const copies = ['node_modules/domutils', 'node_modules/posthtml-parser/node_modules/domutils'];

// A new domutils advisory, a new installed copy or the expiry date all make the
// gate fail again. The raw npm audit report stays unchanged.
export function acceptedDomutils(name, entry, now = Date.now()) {
  return name === 'domutils' && now < Date.parse(expires) &&
    Array.isArray(entry?.nodes) && entry.nodes.length > 0 && entry.nodes.every(node => copies.includes(node)) &&
    Array.isArray(entry.via) && entry.via.length > 0 &&
    entry.via.every(via => typeof via === 'object' && advisories.includes(via.url));
}
