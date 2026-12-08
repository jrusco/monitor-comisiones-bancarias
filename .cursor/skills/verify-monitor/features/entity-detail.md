# Entity detail

Opening a card shows that entity's fee rows and moves focus to the close control.

## Sub-features

- `open-card` reveals the detail section for the chosen entity.
- `fee-rows` lists each concept, term, and rate from `data.json`.
- `close-card` returns to the list.

## How to get to it (user POV)

- Choose a card in the list (Banco Provincia, Mercado Pago, Ualá, or Banco Nación).
- Choose `Cerrar detalle`.

## Driving it with drive.mjs

Preconditions:

- The home page has rendered `#bapro`.
- `#detailSection` starts hidden.

- **Open Banco Provincia.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs click --selector '#bapro'`. Then `node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#detailTitle'`. The text is `Banco Provincia`.
- **Read a rate.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#detailTableBody'`. The text includes `Débito` and `0.8% + IVA`.
- **Close.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs click --selector '#closeDetail'`. `#detailSection` has the `hidden` class. Check with `node .cursor/skills/verify-monitor/bin/drive.mjs eval --expression "document.querySelector('#detailSection').classList.contains('hidden')"`. The result is `true`.

## Gotchas

- The detail section is below the cards. Scroll `#detailSection` into view before a screenshot.
- Banco Nación has no `feeUrl`. Its detail view hides the source link. Do not treat a missing link as a failed open.
