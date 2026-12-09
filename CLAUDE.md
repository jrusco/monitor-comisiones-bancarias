# CLAUDE.md

Rates live in `data.json`. Scrapers are `cmd/update-*`. The weekly job is `.github/workflows/update-fees.yml`.

## Guardrails checks do not cover

- If a server is already serving this repo, use it. Do not kill it when you are done.
- A scraper that misses a mapped rate must exit non-zero and must not refresh `lastUpdated`. Do not store a remembered rate and present it as just verified.
- The `bna` row is Payway public processor rates scraped from ayuda.payway.com.ar. Do not treat it as a BNA tariff contract, attach Fiserv/Clover, or cite repealed BCRA merchant-fee caps.
- A new entity color is a brand judgment. Define it in `input.css` `@theme` and in `tailwindColors` in `index.html`. Text on white or `#f8fafc` has to stay at or above 4.5:1; use the dark text tokens when the brand fill does not.

## What already enforces a rule

| Mistake | Where it is stopped |
| --- | --- |
| `SaveData` dropping a `data.json` key such as `logoUrl` | `go test ./internal/common` `TestSaveDataRoundTripPreservesEveryField` |
| Update Fees staying green after a scraper failure | `.github/workflows/update-fees.yml` step `Fail the job if a scraper failed` |
| Tailwind CLI replaced by an HTML 504 page | workflow step `Build Tailwind CSS` installs `@tailwindcss/cli` from npm, then checks the CSS is larger than 30KB and contains the utility classes |
