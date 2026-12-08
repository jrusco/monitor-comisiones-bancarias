---
name: verify-monitor
description: Drive cobrocontarjeta, the static fee-comparison site in this repo, in headless Chrome and capture what a visitor sees. Use when a change touches index.html, data.json, prerender, or the fee UI and you need to prove the page, not only the unit tests.
---

# Verify cobrocontarjeta

The site is a static page. `index.html` fetches `data.json` and renders the cards, the verification badge, the detail table, and the fee simulator. Drive that page. Do not treat a Go test or a curl of `data.json` alone as proof of the UI.

One verification instance at a time. The default port is `8765` and the Chrome debug port is `9334`. A second `launch` refuses while the session pids are alive. Override both with `VERIFY_PORT` and `VERIFY_DEBUG_PORT` only when you also set a distinct `VERIFY_SESSION`.

## Launch

From the repo root:

```bash
node .cursor/skills/verify-monitor/bin/drive.mjs launch
```

Ready means stdout contains `ready http://127.0.0.1:8765/` and `data.json` on that origin includes the `bna` entity. The command starts `python3 -m http.server` bound to `127.0.0.1` in this repo, then starts `google-chrome` headless against that URL. It does not use port `8000` and it does not kill any other server.

## Doctor

```bash
node .cursor/skills/verify-monitor/bin/drive.mjs doctor
```

Doctor is read-only. It fails if the server pid or the Chrome pid is dead, if the debug port is not Chrome, if the HTML is not this site, or if `data.json` has no `bna` row. Run it before driving whenever the page looks wrong.

## Drive

The helper speaks Chrome DevTools to the page this launch opened. Selectors below are the ones in `index.html` and the ids the page assigns from `data.json` (`bna`, `bapro`, `mercadopago`, `uala`).

```bash
node .cursor/skills/verify-monitor/bin/drive.mjs text --selector '#bna'
node .cursor/skills/verify-monitor/bin/drive.mjs click --selector '#bapro'
node .cursor/skills/verify-monitor/bin/drive.mjs fill --selector '#saleAmount' --value '100000'
node .cursor/skills/verify-monitor/bin/drive.mjs eval --expression "document.querySelector('#bna').scrollIntoView()"
node .cursor/skills/verify-monitor/bin/drive.mjs screenshot --path /tmp/verify-monitor-evidence/stale-bna.png
```

`text` prints `innerText`. `click` calls the element's click. `fill` sets the value and dispatches `input` and `change`, which is what the simulator listens for.

Read `features/README.md` and the feature file before driving. A proof that uses one entry point does not cover the others the map lists.

## Evidence

Write proof under `/tmp/verify-monitor-evidence/`. Record the feature id in the filename.

Proof is the visitor action plus the resulting state. For the stale Banco Nación card, the text of `#bna` must contain `No pudimos verificar` and the screenshot must show that card, not only the hero. For a fee calculation, capture the amount you entered and `#feeResult` after it. Do not point the page at a fixture server or a test-only endpoint. The page reads the repo's `data.json`.

## Cleanup

```bash
node .cursor/skills/verify-monitor/bin/drive.mjs cleanup
```

Cleanup sends `SIGTERM` to the server and Chrome process groups recorded in `/tmp/verify-monitor-session/session.json`, then deletes that session directory. It does not delete `/tmp/verify-monitor-evidence/`. It does not kill processes by name.

## Helpers

`node .cursor/skills/verify-monitor/bin/drive.mjs` with `launch`, `doctor`, `text`, `click`, `fill`, `screenshot`, `eval`, or `cleanup`.

Keep the map honest with `/maintain-verification-skill` when the page changes.
