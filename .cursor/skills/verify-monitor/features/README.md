# cobrocontarjeta verification map

This directory is the maintained source for verifying the visitor-facing fee site. Read this index, then use the matching feature file.

## Baseline preconditions

- Launch with `node .cursor/skills/verify-monitor/bin/drive.mjs launch` so the site is at `http://127.0.0.1:8765/`.
- `drive.mjs doctor` reports the `bna` row and a live Chrome pid.
- The page must load `data.json` from that origin. Opening `index.html` as a file does not render the cards.
- Do not drive a server you did not start, and do not use port `8000` for this run.
- Banco Nación's `lastUpdated` in `data.json` is `2026-02-14T12:00:00Z`. The stale card journey fails if that date is within 14 days.

## Driving conventions

- Start from the launched page unless a feature says otherwise.
- Prefer the ids in the feature file (`#bna`, `#saleAmount`, `#feeResult`) over coordinates.
- Run every browser action through `node .cursor/skills/verify-monitor/bin/drive.mjs`.
- Leave files in `/tmp/verify-monitor-evidence/`. Cleanup removes the session only.

## Proof and skip reporting

- Capture the action and the resulting text or screenshot.
- A screenshot of the hero does not prove a card that sits below it. Scroll the target into view first.
- Record the feature id in the artifact name.
- If an entry point is unreachable, report the command and the unmet precondition. Do not claim it was verified through a different path.

## Feature entry contract

Each feature file has an H1, one paragraph, and these H2 sections in order: `Sub-features`, `How to get to it (user POV)`, `Driving it with drive.mjs`, `Gotchas`.

## Features

- [Stale verification](./stale-verification.md) covers the site badge and the Banco Nación card warning.
- [Entity detail](./entity-detail.md) covers opening a card and reading its fee rows.
- [Fee simulator](./simulator.md) covers a single rate and a ranged rate.
- [Hero rates](./hero-rates.md) covers the lowest debit and credit figures.
