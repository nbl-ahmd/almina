# Storefront tokens

Source of truth: `apps/web/src/app/(storefront)/storefront-tokens.css`. Names are `--qc-<role>`. Contrast is WCAG relative luminance on
opaque sRGB.

## Colour

| Token | Value | Sampled from / role |
|---|---|---|
| `bg` | #F2F3F7 | Canvas behind the white cards of cart, checkout and account |
| `surface` | #FFFFFF | Sections, tiles, sheets, bars |
| `well` | #F5F6F8 | Product and category photo tiles, search, quiet buttons |
| `line` | #E8E9ED | Placeholder bars, unfilled progress. Not for dividers (DESIGN.md › Lines) |
| `line-strong` | #D4D5D9 | Outline of fields, unselected choices and secondary buttons |
| `control` | #8B8D97 | Field hover boundary (3.4:1 on white) |
| `ink` | #1C1C1E | Headings, names, prices (1mg #333436, deepened) |
| `ink-2` | #3D4152 | Body copy (Swiggy) |
| `muted` | #686B78 | Secondary text — 5.3:1 on white, 4.8:1 on `bg` |
| `action` | #DA3729 | 1mg action coral #FF5443 at 4.6:1 with white — all purchase fills |
| `action-hover` / `action-pressed` | #C42F22 / #A8261B | Fill states |
| `action-text` | #C42F22 | Coral words — 5.6:1 on white, 5.2:1 on `bg` |
| `action-tint` | #FFF1EE | Selected chips and choice cards |
| `brand` | #FF5443 | Pins and icons only — never under white text (3.2:1) |
| `price` / `price-tint` | #1F4E96 / #EBF2FC | Regular price on cards; the product's own category tag (owner's request, 3 Dec) — over 6:1 |
| `extra` / `extra-tint` | #5D4B8C / #F3F0FB | A product card's extra category tags (owner's request, 3 Dec) — over 6:1 |
| `save` / `save-tint` | #1B7A3E / #E3F9EC | 1mg "₹288 saved" strip — 4.9:1 |
| `save-ink` | #0F5A33 | Words on the savings band; 6.8:1 or better at both ends |
| `save-strong` | #0E8045 | Zomato pay green — completed steps, 5.0:1 with white |
| `deal` | #CFFF00 | Talabat "Save 33%" lime — always with `ink` text (14.6:1) |
| `info` / `info-tint` | #0B6E6E / #E4F4F3 | Al Mina teal — delivery info, focus ring |
| `warning` / `warning-tint` | #7A4A00 / #FFF4D6 | 1mg yellow notices |
| `danger` / `danger-tint` | #B3261E / #FDECEA | Errors |
| `scrim` | ink at 50% | Sheet backdrop |

## The one gradient

Savings band: 100deg, #C9F3D8 → #E4F7D9 55% → #FFF0BD, words in `save-ink`. It flips direction in Arabic. Everything else is a flat fill. The tints
staff pick for homepage sections are the `--qc-section-*` tokens.

## Type (Manrope; Noto Sans Arabic for Arabic)

| Role | Phone | Desktop | Weight |
|---|---|---|---|
| Page title (h1) | 24 | 32 | 800 |
| Section title | 20 | 24 | 800 |
| Sheet / card title | 18–20 | 20 | 800 |
| Product name (tile) | 14 | 15 | 600 |
| Price (tile) | 15 | 16 | 800, tabular |
| Body | 15 | 16 | 500 |
| Label, button | 14–16 | 15–16 | 700 |
| Support | 12–13 | 13 | 500–600 |
| Sticker / micro | 11 | 11 | 800 |

Inputs are always 16px. Arabic line height ≥ 1.6, natural tracking.

## Radius, space, elevation, layers

| Group | Values |
|---|---|
| Radius | `xs` 4 (stickers) · `sm` 8 (chips, steppers, small buttons, thumbnails) · `md` 12 (buttons, fields, search, pay bar) · `lg` 16 (cards, photo wells) · `xl` 24 (sheet tops) · `pill` (count badges, switches, progress bars, dots only) |
| Space | 8-point grid: 8, 16, 24, 32, 40, 48. Half steps inside a component: 4 between a pair of texts, 12 as padding in a small control. Gutter 16 / 24 (≥600) / 32 (≥900). Section gap 32 / 48 (≥900) |
| Control heights | 48 (buttons, fields, search) · 40 (chips, small buttons) · 32 (compact stepper, with a 44px press area) · 56 (pay bar) |
| Elevation | `e-1` 0 1 2 ink 6% · `e-2` 0 4 12 ink 8% (the "+" on a photo, floating bars) · `e-3` 0 12 32 ink 14% (sheets, menus) · `e-bar` 0 −4 16 ink 8% (bottom bars) |
| Layers | sticky 20 · popover 30 · scrim 40 · modal 50 · toast 60 · skip link 70 |

## Motion

| Token | Value | Use |
|---|---|---|
| `t-tap` | 160ms | Press scale: .97 for buttons and chips, .99 for wide cards, .92 for icon buttons |
| `t-fast` | 160ms | Colour, popovers, count change |
| `t-base` | 220ms | "+" to count, floating bars, dialogs |
| `t-sheet` / `t-exit` | 300ms / 200ms | Sheets in / out |
| `ease-out` | cubic-bezier(.23,1,.32,1) | Entries and responses |
| `ease-drawer` | cubic-bezier(.32,.72,0,1) | Sheets (iOS drawer) |

Only `transform` and `opacity` animate, plus the fill of a native `<progress>`. Hover effects only on fine pointers. `prefers-reduced-motion` removes movement; sheets and their scrim keep a 160ms opacity fade.
