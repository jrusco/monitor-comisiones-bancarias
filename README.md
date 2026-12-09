# monitor-comisiones-bancarias

A project to aggregate, compare, and display credit card transaction fees from popular Argentine financial entities.

Hosted at <https://jrusco.github.io/monitor-comisiones-bancarias/>

## Quick Start

The application is a static single-page app with no build process needed.

```bash
# Open directly in browser
xdg-open index.html

# Or run a local HTTP server
python3 -m http.server 8000
# Then visit http://localhost:8000
```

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
```

Each scraper's source URL is the `feeUrl` on that entity in `data.json`. The row `bna` tracks Payway's public processor rates (the terminal product Banco Nación distributes), not a published BNA merchant contract.
