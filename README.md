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

Requires Go 1.24+

```bash
go run ./cmd/update-mercadopago
go run ./cmd/update-payway
go run ./cmd/update-bapro
go run ./cmd/update-uala
go run ./cmd/update-getnet
go run ./cmd/update-naranjax
go run ./cmd/update-galicia
```

Each scraper's source URL is the `feeUrl` on that entity in `data.json`. The row `bna` tracks Payway's public processor rates (the terminal product Banco Nación distributes), not a published BNA merchant contract.

The newer sources:

- **Getnet** (<https://www.getnet.net/ar/aranceles>): Getnet's public tariff table. Most rates are published as "hasta", so the row is marked `ratesAreMaximum`.
- **Naranja X** (<https://www.naranjax.com/codigo-qr-comercios>): the QR page's fee table. The scraper also reads the Cobro Tap page and fails if its card rates differ from the QR page, because `data.json` shows them as one Tap/QR row.
- **Banco Galicia** (<https://www.galicia.ar/empresas/tarjetas-y-cuentas/cuenta-comercio/nave>): Galicia sells merchant collection through Nave. The page draws its fee table from `nave.model.json` next to it, which is what the scraper reads.
