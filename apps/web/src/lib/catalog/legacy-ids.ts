// The previous site's product numbers were reused for different products in this catalogue.
// For these, Search Console shows what the old address was about and it shares nothing with the
// product that holds the number now, so the old address must not lead there.
// Evidence: docs/seo/audit/legacy-product-id-collisions.csv. Add only verified cases.
const reassigned = new Set(['PD5013', 'PD5127', 'PD5213', 'PD5561', 'PD5603', 'PD5688', 'PD5693', 'PD5699', 'PD6320', 'PD6408', 'PD6598', 'PD6689', 'PD6855', 'PD6912']);
export const isReassignedLegacyId = (id: string) => reassigned.has(id);
