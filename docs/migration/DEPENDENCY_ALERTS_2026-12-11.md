# Runtime dependency alerts, 11 December 2026

Covers the Dependabot alerts GitHub marked `runtime`. They close only after this reaches `master`.

| Package | From → to | Why installed | How fixed |
| --- | --- | --- | --- |
| `nodemailer` | 10.0.14 → 10.6.6 | API and legacy backend mail | Exact pin in both manifests |
| `ip-address` | 10.7.3 → 10.7.7 | `express-rate-limit` | Lockfiles only |
| `terser` | 5.51.2 → 5.51.4 | `mjml` → HTML minifiers | Lockfile only |
| `glob` | 13.0.6 → 14.0.7 | `mjml` → `mjml-cli`, `js-beautify` | Scoped override (major) |
| `minimatch` | 10.2.6 → 11.0.10 | `glob`, `mjml-cli`, `editorconfig`, `typescript-estree` (dev) | Scoped override (major) |

## Email recipients and the `nodemailer` flaws

Where the Resend provider is configured, sign-in, reminder, review, wholesale and checkout mail does
not go through `nodemailer`; the checks below still apply.

| Path | Recipient from | Check before sending |
| --- | --- | --- |
| Sign-in code, reminders, review requests | Customer | `z.email()` or verified Google token |
| Wholesale invitation | Staff-entered | `z.email()` |
| Staff order alert | Configuration | `z.email()` |
| Order confirmation (checkout) | Customer | `z.email()` at checkout |
| Order confirmation (retained SMTP) and administrative email | Stored order / staff | Local regex in `notifications/email.ts` |

The upgrade fixes the three advisory shapes. The local regex rejects all three examples (whitespace,
`<`, `>`, `;`, `,` and a second `@` are refused), but it is not a full address validator: it still
admits malformed comment, quote and bracket forms that `nodemailer` reads differently from the raw
text, the same on 10.0.14 and 10.6.6. Checkout validates new orders with `z.email()`, so this concerns
only older stored addresses and staff input. It is left unchanged so that those behave as before.
`tests/email-smtp.test.ts` covers the three examples and a successful loopback delivery.

## `glob` and `minimatch` overrides

No release of `mjml` (5.4.1) or `js-beautify` (2.0.3) accepts the patched majors, and `glob` 13 has no
fix for two of its three advisories. Both are reached only from command-line code (`mjml-cli`,
`js-beautify`'s CLI), not from `mjml2html`, which the API calls. Checked against the new versions: the
exports those callers use, `mjml-cli` path expansion, `html-beautify` with EditorConfig, template
rendering and lint.

Remove the overrides once the parents accept these majors. `npm install` did not apply them to the
existing lockfile; the parent entries (`mjml`, `mjml-core`, `mjml-cli`, `js-beautify`, `editorconfig`,
`glob`, `path-scurry`) had to be removed and resolved again.

## Left open

None of the five packages above appears in `npm audit` for either lockfile. Outside this change:

- The development-only alerts (`hono`, `@hono/node-server`, `fast-uri`).
- `npm audit` also reports moderate `css-what` advisories, reached through `mjml`. They predate this
  change and had no open Dependabot alert on 11 December.
