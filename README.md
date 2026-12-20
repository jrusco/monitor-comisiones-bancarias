# monitor-comisiones-bancarias

A project to aggregate, compare, and display credit card transaction fees from popular Argentine financial entities.

Hosted at <https://cobrocontarjeta.com.ar>

## Quick Start

The application is a static single-page app with no build process needed.

```bash
# Open directly in browser
xdg-open index.html

# Or run a local HTTP server
python3 -m http.server 8000
# Then visit http://localhost:8000
```

## Deployment

`.github/workflows/pages.yml` publishes the site to GitHub Pages on every push to `main` and after each Update Fees run. It serves only the files listed in `scripts/build-site.js` (`PUBLISHED`); agent instructions, docs, scrapers and tests stay in the repo. Run `node scripts/build-site.js` to see the list.

## Fee Updates

Fee data is updated automatically via GitHub Actions every Sunday. You can also trigger updates manually.

### Automated Updates

The workflow at `.github/workflows/update-fees.yml` runs weekly and:
- Executes all Go scrapers
- Validates the resulting `data.json`
- Commits changes if any fees were updated

To trigger manually: Go to **Actions** → **Update Fees** → **Run workflow**

### Manual Updates (Local)

Requires Go 1.26+

```bash
go run ./cmd/update-mercadopago
go run ./cmd/update-payway
go run ./cmd/update-bapro
go run ./cmd/update-uala
go run ./cmd/update-getnet
go run ./cmd/update-naranjax
go run ./cmd/update-galicia
go run ./cmd/update-clover
```

Each scraper's source URL is the `feeUrl` on that entity in `data.json`. The row `bna` tracks Payway's public processor rates (the terminal product Banco Nación distributes), not a published BNA merchant contract.

The newer sources:

- **Getnet** (<https://www.getnet.net/ar/aranceles>): Getnet's public tariff table. Most rates are published as "hasta", so the row is marked `ratesAreMaximum`.
- **Naranja X** (<https://www.naranjax.com/codigo-qr-comercios>): the QR page's fee table. The scraper also reads the Cobro Tap page and fails if its card rates differ from the QR page, because `data.json` shows them as one Tap/QR row.
- **Banco Galicia** (<https://www.galicia.ar/empresas/tarjetas-y-cuentas/cuenta-comercio/nave>): Galicia sells merchant collection through Nave. The page draws its fee table from `nave.model.json` next to it, which is what the scraper reads.
- **Clover** (<https://ar.clover.com/clover-app/>): Fiserv's Clover tariff tables, one for monotributistas and one for everyone else. `data.json` ranks the general table; the scraper writes the monotributo terms, the QR free period and the credit terms by company size into the row's notes. The rates are exact, not maximums.

## Hidden-costs guide (`/guia/`)

The guide at `docs/guia-costos-reales-comercios.md` is generated from `docs/guia-costos/guia.template.md`, `docs/guia-costos/fuentes.json` and `data.json`. Regenerate it with `node scripts/build-guide.js`; CI runs `node scripts/build-guide.js --check`. The public HTML at `guia/index.html` is built by `node scripts/build-pages.js` after the markdown is current. `node scripts/build-guide.js --links` checks that source URLs still respond.
