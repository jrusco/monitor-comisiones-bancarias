# Stale verification

The header badge uses the oldest verification date, and a card whose `lastUpdated` is more than 14 days ago tells the visitor the rates were not re-checked.

## Sub-features

- `badge-oldest` shows `Verificado desde` with the oldest date and a count of current entities.
- `bna-warning` shows the Banco Nación card warning that the rates could not be verified.

## How to get to it (user POV)

- Open the home page and read the date chip in the header.
- Scroll to the Banco Nación card.

## Driving it with drive.mjs

Preconditions:

- `drive.mjs doctor` shows `bnaLastUpdated` of `2026-02-14T12:00:00Z`.
- The page is the launched origin.

- **Read the badge.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#globalLastUpdated'`. The text contains `Verificado desde` and `3 de 4` while three entities are inside 14 days and Banco Nación is not.
- **Read the card.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#bna'`. The text contains `No pudimos verificar estas tasas desde el` and `Banco Nación`.
- **Show the card.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs eval --expression "document.querySelector('#bna').scrollIntoView({block:'center', behavior:'instant'})"` and `node .cursor/skills/verify-monitor/bin/drive.mjs screenshot --path /tmp/verify-monitor-evidence/stale-bna.png`. The image shows the warning on the Banco Nación card.

## Gotchas

- The badge date is the oldest entity, not the newest. A fresh Mercado Pago timestamp must not become the only date on the chip.
- `#bna` does not exist until `data.json` has loaded. An empty text means the fetch failed.
- The page sets `scroll-behavior: smooth`. A screenshot after `scrollIntoView()` with no arguments still shows the hero. Pass `behavior:'instant'`.
- If Banco Nación's `lastUpdated` is newer than 14 days, the warning is absent and this journey fails. Do not edit the date to force a pass.
