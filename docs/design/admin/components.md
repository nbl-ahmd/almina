# Admin components

All components live in `apps/web/src/components/admin/`. New patterns go through `ui.tsx` so screens do not restyle them.

## Shell
- **Sidebar**: white 16px surface, 260px wide. Group label, then items (icon + label). Active item is a mint pill. Footer holds "View storefront" and the account chip. Collapses to the mobile sheet below 1024px.
- **Topbar**: separate white surface. Left: breadcrumb. Centre: global search with `Ctrl K` hint. Right: alert bell with unread badge, sound toggle, account menu.
- **Mobile**: bottom tab bar with four primary destinations plus More. Unchanged model.

## Metric card
Label (13, muted), figure (28, tabular), change chip, caption "vs previous period". Optional 36px tinted icon chip at top right (ref 1, 4). Four across at 1200px+, two across at tablet, stacked on phone. A metric with no baseline says so instead of showing a chip.

## Buttons
Primary capsule forest, secondary capsule white with hairline, quiet text button, danger capsule red text on soft red. 40px high, 44px on touch. Icon buttons 40px circle. Loading shows text change, never a spinner alone.

## Fields
Filled soft-grey, 12px radius, 44px high, label above, helper text below, error text with an icon. Focus is a 2px forest ring. Selects match. Search fields carry a leading icon.

## Chips and tabs
Filter chips: capsule, soft fill, selected = forest fill white text. Used for order status and inventory views. Section tabs inside a page stay underlined with arrow-key support.

## Status pill
Capsule, dot plus text: Live/Dispatched green, Pending amber, Confirmed teal, Packed blue, Cancelled/Refunded grey, Failed red. Text is never omitted.

## Price with VAT
In the product editor the **VAT applies** switch (`SwitchRow`, with the rate in its title) sits at the top of "Price &
stock", above the price. Off: one "Price (AED)" field. On: three fields read as a sum, left to right on desktop and
stacked on phone: "Price before VAT", "VAT amount" (read only, soft fill), "Price incl. VAT". The saved price is the one
customers pay; either editable field updates the others, and turning the switch never changes the price. A changed
switch shows an amber line saying what customers will still pay. Lists show `incl. VAT 0.95` or `No VAT` as a muted,
tabular caption under the price. Never type a rate into a screen: it comes from the commerce policy.

## Rule editor (coupons)
List on the left, form on the right from 1280px, stacked below. The form is grouped: discount, Which products,
Exclusions, Limits and dates, What customers see, then a **Summary** in plain sentences directly above Enable and Save.
Include and exclude use the same two controls: the category tree picker (search, indented main category › section ›
subcategory, selected paths as removable chips, children of a chosen parent shown as covered) and the product search
picker without ordering buttons. Optional lists are disclosures that show their count and open when filled. Errors sit
under their field and repeat beside Save. State who is excluded and when a rule is read differently from how it was saved.

## Product text editor
Description, usage, ingredients, warnings and storage use `RichTextField` (`kind: 'richtext'`, with `max`). It is a textarea with a
toolbar (bold, heading, bulleted list, numbered list, Ctrl/Cmd+B) and a Write / Preview switch. The saved value stays plain text
with a small Markdown subset (`**bold**`, `## heading`, `- item`, `1. item`, blank line between paragraphs), defined once in
`packages/contracts/src/rich-text.ts`. The storefront and the preview render it with `RichText` (elements only, never HTML);
JSON-LD, product feeds and one-line warnings use `richTextToPlain`. The textarea stays in the form while the preview shows.

## Data table
- Header row soft fill, 12px uppercase-free labels, 13px.
- Zebra rows on soft fill; hover darkens slightly; the row is a link target when it opens a detail.
- First column may carry a 40px rounded thumbnail.
- Money and counts right-aligned, tabular.
- Row actions: primary text link, then a three-dot menu. Destructive items inside the menu, confirmed.
- Footer: "Showing 26 to 50 of 312", page size select (25, 50, 100), numeric pagination with first, previous, next, last and the current page highlighted. When the total is unknown the footer says "Showing 26 to 50" and offers Previous and Next only when they lead somewhere.
- On phones, rows become stacked cards with labelled values.

## Confirm dialog
One `ConfirmDialog` (Radix Dialog). Title states the action, body states the effect and what is kept, buttons are the action verb and "Cancel". Danger variant for archive, deactivate, close store. Store-wide actions repeat the store state in the title. Focus starts on Cancel.

## Empty and error states
Icon, one-line title, one sentence of help, one action. Errors say what failed and what to try.

## Charts
Straight-segment line or bars, single forest series plus one muted comparison. Hover and keyboard tooltip. Always accompanied by a text summary for screen readers. Donut only for part-of-whole with three segments or fewer and the percentage printed in the centre.

**Category tree.** Main category › section › subcategory, collapsed until opened, with search, Select all, Clear and Expand
all. A ticked parent covers its parts and follows them as the catalogue changes. In the included list, unticking a covered
row records it as left out (shown struck through, with a chip); a partly covered parent shows a mixed checkbox. Product
search keeps its results open for multiple choices, with "Add all shown" and "Remove all"; Enter never saves the form.

