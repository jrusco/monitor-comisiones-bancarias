# Hero rates

The hero states the lowest debit rate and the lowest credit rate across the entities in `data.json`.

## Sub-features

- `lowest-debit` shows the minimum debit percentage and who offers it.
- `lowest-credit` shows the minimum credit percentage and who offers it.

## How to get to it (user POV)

- Open the home page and read `Menor comisión Débito` and `Menor comisión Crédito` inside the blue hero.

## Driving it with drive.mjs

Preconditions:

- The page has loaded `data.json`.
- Doctor shows all four entity ids.

- **Read debit.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#heroMinDebit'`. The text contains `%` and the entity or entities that share that debit rate.
- **Read credit.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#heroMinCredit'`. The text contains `%`.
- **Proof.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs screenshot --path /tmp/verify-monitor-evidence/hero-rates.png`. The image shows both figures inside the hero.

## Gotchas

- The static HTML contains a placeholder rate. Wait until `#bna` exists before reading the hero, or you will record the placeholder.
- A rate written as a range contributes its first number to this minimum. The simulator, not the hero, is the surface that must show both ends.
