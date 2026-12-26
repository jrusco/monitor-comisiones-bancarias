# Issue 190 — Pre-launch compliance audit

**Date:** 2026-12-26
**Site:** `https://cobrocontarjeta.com.ar`
**Checklist:** vault note `raw/20 Things to Ask Claude So Your Site Doesn't Get Sued.md` (2026-12-24)

## Scope and method

- Fetched all 9 live content pages over HTTP on 2026-12-26: all returned HTTP 200.
- `/privacidad/` and `/terminos/` returned HTTP 404 before this change.
- Read the generated HTML, `scripts/`, `data.json`, `input.css`, `_headers`, and asset licenses.
- Ran axe-core on all 12 published HTML pages (9 content, 2 legal, 404) at 320, 390 and 1440 px with all impact levels: 0 violations.
- Ran keyboard checks on home, `/guia/`, `/cambios/`, one provider page, `/privacidad/`, `/terminos/` and `404.html`.
- Ran `node scripts/build-pages.js --check`, `REQUIRE_BROWSER_TESTS=1 node --test`, and `go test ./...`.

**Corrections to the issue text:**

- The live and coded GA4 measurement ID is `G-P3TXD7HDBH`, not `525261028`. The privacy page discloses the real ID.
- The site self-hosts Archivo and IBM Plex Mono with OFL license files, not Figtree.
- The site has 6 provider pages and 8 logo files under `assets/logos/`.

## 20-item audit

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Privacy policy | **Fixed** | Added `/privacidad/` in Argentine Spanish. Identifies Juan (jrusco) as responsible, gives `contacto@cobrocontarjeta.com.ar` for privacy requests, and discloses GA4, Cloudflare logs, AdSense, calculator storage, international transfers, Ley 25.326 rights, and AAIP. |
| 2 | Terms and conditions | **Fixed** | Added `/terminos/`. Covers informational-only scope, no financial/tax/legal advice, weekly verification without real-time guarantee, Apache 2.0 code, nominative trademarks, liability, Argentine law, and `contacto@cobrocontarjeta.com.ar` for corrections. Links to `/privacidad/`. |
| 3 | Cookie policy | **Fixed** | Cookie section inside `/privacidad/` is explicitly non-exhaustive. Lists `_ga`, `_ga_<ID>`, `__gads`, `__gpi`, `__eoi`, `_gcl_au`, `IDE`/`id`, and `__cf_bm` with purpose and duration. Links Google's and Cloudflare's full policies. |
| 4 | Cookie consent | **Evaluated, not added** | Issue #189 keeps an EEA/UK TCF banner out of scope for the Argentina audience. `/privacidad/` states no consent banner or Google Consent Mode is used, explains EEA/UK RGPD rights, and lists browser and Google Ads Settings opt-outs. Revisit if EU/UK traffic becomes significant. |
| 5 | Refund policy | **N/A** | Free tool. No products, checkout, or payments. |
| 6 | Form consent | **N/A** | No contact, newsletter, or checkout forms. Calculator inputs stay in the browser. Contact is through GitHub issues. |
| 7 | Data minimization | **Fixed** | Removed calculator inputs from the GA4 `simulator_use` event in `scripts/app.js`. The browser keeps only `cc:provincia` in local storage. No backend receives calculator inputs. |
| 8 | Analytics tracking | **Fixed in repo; operator check open** | `/privacidad/` discloses GA4 `G-P3TXD7HDBH`, device/browser/approximate location/URL/referrer data, `_ga` cookies, and generic usage events. Calculator inputs are no longer sent to GA4. Consent Mode is not configured. Retention and Google Signals are GA4 admin settings outside this repo. |
| 9 | Third-party embeds | **Pass** | Inventory: GA4 (`googletagmanager.com`, `google-analytics.com`), AdSense (`pagead2.googlesyndication.com`, `googleads.g.doubleclick.net`, `ep1`/`ep2.adtrafficquality.google`), and Cloudflare hosting. Fonts are self-hosted. No social, map, video, or chat embeds. Strict CSP in `_headers` matches the inventory. |
| 10 | Semantic HTML, focus, skip links, ARIA | **Pass** | All 12 HTML pages, including `404.html`, have one `h1`, no heading-level jumps, `header`/`main`/`footer` landmarks, a skip link that targets `#contenido` and stays visible on focus, and visible 3 px focus rings. |
| 11 | Alt text | **Pass** | All 9 home `<img>` tags (8 provider logos, Banco Provincia repeats) use `alt=""` because the provider name sits next to them. All inline SVGs use `aria-hidden="true"`. No informative image lacks a name. |
| 12 | Color contrast | **Pass** | axe-core found 0 violations at all widths. `scripts/contrast.test.js` confirms text pairs are at least 4.5:1 and focus rings at least 3:1. |
| 13 | Keyboard-friendly inputs | **Pass** | Amount input, payment radios, province select, and native `<details>` menus and drawers work with Tab, Enter, and Escape. Existing browser tests cover the province picker and site menu. |
| 14 | Clear labels | **Pass** | axe-core found 0 violations. Buttons, summaries, links, and form controls have accessible names. Footer legal links use `.footer-legal` with 44 px tap targets on home, secondary pages, legal pages, and `404.html`. |
| 15 | No fake reviews or partner badges | **Pass** | Live HTML across all 9 pages has no testimonials, reviews, star ratings, or "official partner" claims. |
| 16 | No unsupported claims | **Pass** | Every provider row links its official source. `/guia/` has 48 sourced footnotes. All 9 live pages show "Verificá siempre las fuentes oficiales". "Menor costo" and "Te quedan" are computed from `data.json`. No "guaranteed" claims. |
| 17 | Operator and contact details | **Fixed** | All pages state "Herramienta independiente, sin afiliación con las entidades mencionadas" and link the GitHub repo. Legal pages identify Juan (jrusco) and give `contacto@cobrocontarjeta.com.ar` for privacy, corrections, and takedown requests. |
| 18 | Image, font, and icon licenses | **Pass** | `LICENSE` is Apache 2.0. Archivo and IBM Plex Mono ship OFL license files in `assets/fonts/`. Provider logos are used nominatively with a no-affiliation disclaimer. No external images or fonts. |
| 19 | Argentine and cross-border law | **Fixed** | `/privacidad/` covers Ley 25.326, AAIP rights, international transfers, and EEA/UK RGPD rights, and states that no consent banner is used. `/terminos/` covers Argentine law and the Ley 24.240 disclaimer for a free informational service. |
| 20 | Other legal risks | **Pass** | No age-restricted content, no regulated financial advice, no email marketing or auto-renewal, and no dark patterns or pre-ticked consent. |

## Changes shipped

- Added `/privacidad/` and `/terminos/` through `scripts/build-pages.js`, cross-linked to each other.
- `/privacidad/` opens with a section index linking its 11 headings.
- Both pages use `noindex, follow`, self-canonical URLs, and only `BreadcrumbList` plus minimal `WebPage` JSON-LD.
- `sitemap.xml` stays at 9 URLs and excludes both legal pages.
- Footer legal links use `.footer-sources.footer-legal` with 44 px targets on every page, including `404.html`. Header and footer navigation columns stay unchanged.
- `404.html` now has the shared skip link and `<main id="contenido" tabindex="-1">`, and `scripts/site-sweep.test.js` includes it in the axe sweep.
- `.skip-link:focus` now clears `clip-path` and `overflow`, so the focused skip link is visible on every page. The sweep checks that on every page and width.
- `scripts/layout.js` accepts a `robots` option, defaulting to the current indexable value.
- `scripts/build-pages.js --check` now fails when generated pages or `sitemap.xml` drift from source.
- `scripts/site-sweep.test.js` now fails on any axe violation, not only serious and critical ones.
- `scripts/legal-pages.test.js` covers page meta, JSON-LD, required disclosures, forbidden wording, sitemap, footer links, 44 px target CSS, `404.html` skip link, build allowlist, and `--check`.

## Operator notes

- GA4 data retention, Google Signals, and Consent Mode are tracked in sub-issue #193.
- Cloudflare Email Routing for `contacto@cobrocontarjeta.com.ar` is added and forwards to `hi@rusco.dev`. Routing stays off until the destination verification link is clicked and the existing null MX record (`0 .`) is removed from the zone.
- AdSense site approval, `ads.txt` status, and active slot IDs remain in issue #189.
- `/privacidad/` and `/terminos/` stay `noindex` until SEO decides otherwise.
- PR #192 stays open until Juan decides to merge.

## Verification

- `node scripts/build-pages.js --check`: sitemap and 10 secondary pages match disk.
- `REQUIRE_BROWSER_TESTS=1 node --test`: 455 pass, 0 fail.
- `go test ./...`: all packages pass.
- `scripts/headers.test.js`: strict CSP hashes pass for all published pages.
- axe-core audit, all impacts, 12 HTML pages at 320, 390 and 1440 px: 0 violations.
