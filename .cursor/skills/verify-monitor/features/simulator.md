# Fee simulator

The simulator prices the selected fee. A single percentage becomes one amount. Two percentages become a min–max range.

## Sub-features

- `single-rate` prices Banco Provincia debit as one amount.
- `ranged-rate` prices Mercado Pago QR as a range.
- `empty-amount` asks for an amount instead of showing `$ 0,00`.

## How to get to it (user POV)

- Open `Simulador de Comisiones` from the fixed panel.
- Enter a sale amount, choose the entity, then choose the payment type.

## Driving it with drive.mjs

Preconditions:

- `#feeSimulator` is on the page and starts collapsed.
- Mercado Pago's QR rate in `data.json` still contains two percentages.

- **Open the panel.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs click --selector '#toggleSimulator'`. `#feeSimulator` no longer has the `collapsed` class.
- **Enter an amount.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs fill --selector '#saleAmount' --value '100000'`.
- **Price one rate.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs eval --expression "document.querySelector('#entitySelector').value='bapro'; document.querySelector('#entitySelector').dispatchEvent(new Event('change')); const sel=document.querySelector('#paymentTypeSelector'); sel.value=[...sel.options].find(o=>o.textContent.includes('Débito')).value; sel.dispatchEvent(new Event('change')); document.querySelector('#feeResult').innerText"`. The printed result is one `$` amount and does not contain `–`.
- **Price a range.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs eval --expression "document.querySelector('#entitySelector').value='mercadopago'; document.querySelector('#entitySelector').dispatchEvent(new Event('change')); const sel=document.querySelector('#paymentTypeSelector'); sel.value=[...sel.options].find(o=>o.textContent.includes('QR')).value; sel.dispatchEvent(new Event('change')); document.querySelector('#feeResult').innerText"`. The printed result contains `–` between two amounts.
- **Proof.** Run `node .cursor/skills/verify-monitor/bin/drive.mjs screenshot --path /tmp/verify-monitor-evidence/simulator-qr.png` after the QR result is on screen.

## Gotchas

- The panel starts collapsed. Filling `#saleAmount` while it is collapsed still updates state, but a screenshot of the page will not show the result until it is open.
- An empty amount shows `—` and `Ingresá un monto para calcular`. `$ 0,00` is the idle state after an amount is set and before a payment type is chosen.
- Do not assert a hardcoded peso figure if `data.json` rates have changed. Assert one amount versus a range.
