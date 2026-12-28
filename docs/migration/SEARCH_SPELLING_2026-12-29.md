# Search that understands misspellings, joined names and Arabic — 2026-12-29

Status: live since 2026-12-28 20:45 UTC (pull request 289). The rule for unlisted medicines under "Medicine safety" followed on
branch `claude/search-medicine-lookalikes` and is not deployed.

## What was going wrong

The no-result report for December, compared with PostHog, GA4 and the live search endpoint, showed two different problems.

| Searched | Why it found nothing | Now |
| --- | --- | --- |
| `laropochesey suncrren`, `laroche sunscreen` | Name run together or badly misspelled | La Roche-Posay sunscreens |
| `crave pm facial moisturising` | One wrong letter, plus a word ("pm") no product uses | CeraVe Facial Moist Lotion first |
| `pailes cream`, `piles cream` | Misspelled, and products say "hemorrhoid" | Hemorrhoid creams |
| `citrizin` | Three letters off; Atlas allows one or two | Cetirizine |
| `مرطب للوجه`, `مرطب للوجه والشفاه`, `مزيل عرق`, `فرج` | The catalogue is in English only | Moisturizers, deodorants, intimate care |
| `omega3`, `spf50` | Mistaken for a product code | Searched as words when no product has that code |
| `alphagan`, `alphagan p`, `sildenafil`, `fucidin cream`, `dextromethorphan syrup` | **Not in the public catalogue** | Still no results, on purpose |

Brand recognition also stopped at the first 300 brands alphabetically (up to "Max-On"). The shop has 507. The limit is now 1,500.

Atlas typo matching cannot cover these: it needs every word in one field with one edit a word. Loosening it would mix unrelated
products, including other medicines, into ordinary results.

## How it works

1. The typed words are searched first, as before. A search that already works is never rewritten.
2. If nothing was found, or only loose typo matches, `SearchService.rewrite` works out what was meant:
   - `arabic.ts` translates Arabic shopping words, including joined prefixes such as "لل" and "وال".
   - `spelling.ts` corrects words the shop does not use, against `vocabulary.ts`.
3. The corrected words are searched. The page says "Showing results for …" with a link to search only for the original.
4. If there is still nothing, words the shop does not use are dropped, only when a known brand or product type remains, and the
   existing "No exact match" results are shown.

Suggestions while typing use the same steps when they would otherwise be empty.

`vocabulary.ts` reads names, brands, forms, categories and subcategories that shoppers can see, at most every 15 minutes per API
process. New products and brands are therefore understood without anyone maintaining a list. If the read fails, search works as before.

## Medicine safety

A wrong medicine is worse than no result, so:

- About 680 known medicine names, whole or half typed, are never corrected. When one is closer to what was typed than any stocked
  word, nothing is changed.
- A word used only by medicines is offered only when the consonants match (one wrong vowel, "citrizin"), the letters are swapped,
  or a plural "s" differs. One different consonant is a different medicine (betaserc is not betasept).
- When a search names one of them and the shop does not list it, Atlas typo matching is switched off for that search and its
  suggestions (`unlistedMedicine`). Before this, `betaserc` showed Betasept mouthwash and `ultram` showed 42 "Ultra" products,
  and neither reached the no-result report. Medicines the shop lists are searched as before.
- If part of an Arabic search is not understood, only reviewed general-sale products are shown, as "No exact match".
- "fucidin cream" never becomes "any cream".
- Dropped-word results still require reviewed general-sale products.

## Operations

- No database write, index change, new variable or response field. API and web can deploy in either order: an older web build shows
  the correction as "Did you mean".
- Roll back by reverting the commit and redeploying the API.
- `/admin/search` → No-result searches remains the place to spot new gaps. Add everyday words there as synonyms. Words in
  `arabic.ts` and the medicine list in `spelling.ts` are changed in code.
- An extra search runs only for queries that found nothing solid, inside the existing 4.5 second limit.

## Verified

`tests/search-spelling.test.ts` checks the failed queries, every protected medicine name and each half-typed form of it, and that all
1,873 public product names pass through the corrector unchanged.

The medicine rules were measured on 148 further names before those were added to the list: 4 were changed, all to ordinary words
("ultram" to "ultra") and none to another medicine. A medicine missing from the list can therefore still be matched to an ordinary
word now and then. The page always says what it searched and offers the original.

The table above was repeated on the live site after deploying and matched. After the unlisted-medicine rule deploys, `betaserc` and
`ultram` should find nothing, and a listed medicine such as `panadol` should be unchanged.
