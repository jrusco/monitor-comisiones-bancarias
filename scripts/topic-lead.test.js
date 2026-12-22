'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fees = require('./fees/index.js');
const { buildPageHtml } = require('./build-pages');
const { publishedPageDefs } = require('./page-registry');
const { RI_NOTE, monotributoDebitLine, renderLeadMoney, leadAmount, leadCells, SALE } = require('./topic-lead');
const { waitingCost, termCalendarDays, inflationSource } = require('./waiting-cost');

const root = path.join(__dirname, '..');
const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const INFLATION = { monthly: 0.022, verified: '2026-12-10' };
const SYNTHETIC = (extra = {}) => ({ id: 'x', name: 'X', lastUpdated: '2026-12-20T08:00:00.000Z', ...extra });
const FEE = (rate, term, concept = 'Crédito') => ({ concept, term, rate });

const pageHtml = (id) => buildPageHtml(publishedPageDefs().find((p) => p.id === id), { entities, changelog: [] });
const keepAmounts = (html) => [...html.matchAll(/<dd><strong>(\$[\d.]+)<\/strong><\/dd>/g)].map((m) => m[1]);
const numeric = (text) => Number(text.replace(/[$.]/g, ''));

test('lead amount = sale minus commission with IVA (fees.calculate) minus the cost of waiting', () => {
    const entity = SYNTHETIC();
    const fee = FEE('2% + IVA', '10 días');
    const out = leadAmount(entity, fee, { inflation: INFLATION.monthly });
    const calc = fees.calculate({ min: 2, max: 2 }, SALE, true);
    assert.equal(out.commissionWithIva, calc.feeMax);
    assert.equal(Math.round(out.commissionWithIva), 2420);
    assert.equal(out.wait, waitingCost(SALE, 10, INFLATION.monthly));
    assert.equal(Math.round(out.wait), 723);
    assert.equal(out.keep, Math.round(SALE - 2420 - waitingCost(SALE, 10, INFLATION.monthly)));
    assert.equal(out.keep, 96857);
    assert.equal(out.atLeast, false);
});

test('lead amount: business days wait 7/5 as long as calendar days', () => {
    const entity = SYNTHETIC();
    const out = leadAmount(entity, FEE('2% + IVA', '8 días hábiles'), { inflation: INFLATION.monthly });
    assert.equal(out.calendarDays, 8 * 7 / 5);
    assert.equal(out.wait, waitingCost(SALE, 11.2, INFLATION.monthly));
});

test('lead amount: instant payout waits 0 days, so the amount is sale minus commission with IVA', () => {
    const out = leadAmount(SYNTHETIC(), FEE('3% + IVA', 'En el momento'), { inflation: INFLATION.monthly });
    assert.equal(out.wait, 0);
    assert.equal(out.keep, Math.round(SALE - 3630));
});

test('a published ceiling or a range keeps the worst case and says "al menos"', () => {
    const ceiling = leadAmount(SYNTHETIC({ ratesAreMaximum: true }), FEE('2% + IVA', 'En el momento'), { inflation: INFLATION.monthly });
    assert.equal(ceiling.atLeast, true);
    const range = leadAmount(SYNTHETIC(), FEE('1.4% - 1.6% + IVA (según marca)', 'En el momento'), { inflation: INFLATION.monthly });
    assert.equal(range.atLeast, true);
    assert.equal(range.keep, Math.round(SALE - 1600 * 1.21));
});

test('a fee without IVA in the source is not charged IVA', () => {
    const out = leadAmount(SYNTHETIC(), FEE('0.6%', 'Inmediato', 'Clave DNI (Token)'), { inflation: INFLATION.monthly });
    assert.equal(out.keep, Math.round(SALE - 600));
});

test('the lead needs exactly 2 cases with a label and a fee row', () => {
    const entity = SYNTHETIC();
    const fee = FEE('2% + IVA', 'En el momento');
    assert.throws(() => leadCells(entity, [{ label: 'a', fee }], { inflation: 0.02 }), /exactly 2/);
    assert.throws(() => leadCells(entity, [{ label: 'a', fee }, { label: '', fee }], { inflation: 0.02 }), /label and a fee/);
});

test('a payout term the build cannot read fails the build', () => {
    const entity = SYNTHETIC();
    const cases = [
        { label: 'a', fee: FEE('2% + IVA', 'En el momento') },
        { label: 'b', fee: FEE('2% + IVA', 'Cuando acredite') },
    ];
    assert.throws(() => renderLeadMoney({ entity, cases, entities: [entity], inflation: INFLATION }), /known format/);
});

test('each amount reads as a sentence, and one line says what is already taken out, with a link to how', () => {
    const entity = SYNTHETIC();
    const cases = [
        { label: 'a', fee: FEE('2% + IVA', 'En el momento') },
        { label: 'b', fee: FEE('2% + IVA', '10 días') },
    ];
    const html = renderLeadMoney({ entity, cases, entities: [entity], inflation: { monthly: 0.03, verified: '2026-11-01' } });
    assert.match(html, /<dt>Si vendés \$100\.000 a, te quedan<\/dt>/);
    assert.match(html, /<dt>Si vendés \$100\.000 b, te quedan<\/dt>/);
    assert.match(html, /Ya descontamos las comisiones, el IVA y lo que pierde la plata por esperar\. <a href="\/guia\/#ejemplo">Cómo lo calculamos<\/a>\./);
    assert.doesNotMatch(html, /INDEC|inflación de/, 'the inflation rate and its date live on /guia/');
    assert.doesNotMatch(html, /responsable inscripto/, 'that sentence lives in the notes drawer');
    assert.match(RI_NOTE, /responsable inscripto, el IVA de la comisión lo descontás del IVA que le pagás a ARCA/);
    assert.doesNotMatch(html, /Es el peor caso/);
});

test('providers that publish ceilings say so once: "Es el peor caso. Con tu contrato puede ser más."', () => {
    const entity = SYNTHETIC({ ratesAreMaximum: true });
    const cases = [
        { label: 'a', fee: FEE('2% + IVA', '1 día hábil', 'Débito') },
        { label: 'b', fee: FEE('3% + IVA', '8 días hábiles') },
    ];
    const html = renderLeadMoney({ entity, cases, entities: [entity], inflation: INFLATION });
    assert.equal((html.match(/Es el peor caso\. Con tu contrato puede ser más\./g) || []).length, 1);
    assert.doesNotMatch(html, /Te quedan al menos/);
});

test('the lead marks inflation older than 90 days as stale, and only then', () => {
    const entity = SYNTHETIC();
    const cases = [
        { label: 'a', fee: FEE('2% + IVA', 'En el momento') },
        { label: 'b', fee: FEE('2% + IVA', '10 días') },
    ];
    const stale = renderLeadMoney({ entity, cases, entities: [entity], inflation: { monthly: 0.022, verified: '2026-06-01' } });
    assert.match(stale, /class="provider-stale">La inflación del cálculo se verificó hace más de 90 días/);
    const fresh = renderLeadMoney({ entity, cases, entities: [entity], inflation: INFLATION });
    assert.doesNotMatch(fresh, /provider-stale/);
});

test('the optional fork line sits under the cells', () => {
    const entity = SYNTHETIC();
    const cases = [
        { label: 'a', fee: FEE('2% + IVA', 'En el momento') },
        { label: 'b', fee: FEE('2% + IVA', '10 días') },
    ];
    const html = renderLeadMoney({ entity, cases, entities: [entity], inflation: INFLATION, fork: 'Si sos monotributista, el IVA es tuyo.' });
    assert.ok(html.indexOf('</dl>') < html.indexOf('topic-lead-fork'));
    assert.match(html, /Si sos monotributista, el IVA es tuyo\./);
});

test('every lead on the six topic pages is 2 amounts, each commission-with-IVA and waiting-cost exact', () => {
    const inflation = inflationSource().monthly;
    const pages = {
        clover: 'clover', 'mercado-pago': 'mercadopago', 'uala-bis': 'uala', getnet: 'getnet', 'naranja-x': 'naranjax', payway: 'bna',
    };
    for (const [id, entityId] of Object.entries(pages)) {
        const html = pageHtml(id);
        const shown = keepAmounts(html);
        assert.equal(shown.length, 2, `${id} shows 2 lead amounts`);
        const entity = entities.find((e) => e.id === entityId);
        // Each shown amount is reachable from some fee row of the provider by the same arithmetic.
        const reachable = new Set(entity.fees.map((fee) => {
            const opt = fees.options([entity], fees.paymentType(fee.concept)).find((o) => o.term === fee.term);
            if (!opt) return null;
            const calc = fees.calculate(opt, SALE, !fees.lacksIVA(fee));
            return Math.round(calc.keepMin - waitingCost(SALE, termCalendarDays(fee.term), inflation));
        }).filter((n) => n !== null));
        for (const amount of shown) assert.ok(reachable.has(numeric(amount)), `${id}: ${amount} is not commission + IVA + waiting cost of any fee row`);
    }
});

test('the Mercado Pago lead for Buenos Aires equals the /guia/ worked example', () => {
    const guia = pageHtml('guia');
    const guiaKeep = [...guia.matchAll(/<dl class="g-keep">[\s\S]*?<\/dl>/g)][0][0]
        .match(/<strong>(\$[\d.]+)<\/strong>/g).map((m) => m.replace(/<\/?strong>/g, ''));
    assert.equal(guiaKeep.length, 2);
    assert.deepEqual(keepAmounts(pageHtml('mercado-pago')), guiaKeep);
});

test('monotributoDebitLine: 0 % commission leaves the sale minus the wait, and fails when the note disappears', () => {
    const entity = SYNTHETIC({ notes: ['Monotributistas: 0\u00a0% en débito.'] });
    const fee = FEE('1% + IVA', '1 día hábil', 'Débito');
    const wait = waitingCost(SALE, termCalendarDays('1 día hábil'), INFLATION.monthly);
    const line = monotributoDebitLine({ entity, fee, inflation: INFLATION });
    const expected = `$${Math.round(SALE - wait).toLocaleString('es-AR')}`;
    assert.equal(line, `Si sos monotributista, el débito cuesta 0&nbsp;%. Igual te quedan&nbsp;${expected}, porque la plata se acredita en 1 día hábil.`);
    assert.throws(() => monotributoDebitLine({ entity: SYNTHETIC({ notes: ['otra cosa'] }), fee, inflation: INFLATION }), /no longer say/);
    assert.throws(() => monotributoDebitLine({ entity: SYNTHETIC(), fee, inflation: INFLATION }), /no longer say/);
});
