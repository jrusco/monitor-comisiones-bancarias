'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fees = require('./fees/index.js');
const { buildPageHtml } = require('./build-pages');
const { publishedPageDefs } = require('./page-registry');
const { RI_NOTE, monotributoDebitLine, renderLeadMoney, leadAmount, leadCells, waitingNoteText, SALE } = require('./topic-lead');
const { waitingCost, termCalendarDays, inflationSource } = require('./waiting-cost');

const root = path.join(__dirname, '..');
const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const INFLATION = { monthly: 0.022, verified: '2026-12-10' };
const SYNTHETIC = (extra = {}) => ({ id: 'x', name: 'X', lastUpdated: '2026-12-20T08:00:00.000Z', ...extra });
const FEE = (rate, term, concept = 'Crédito') => ({ concept, term, rate });

const pageHtml = (id) => buildPageHtml(publishedPageDefs().find((p) => p.id === id), { entities, changelog: [] });
const keepAmounts = (html) => [...html.matchAll(/<dd><strong>(\$[\d.]+)<\/strong><\/dd>/g)].map((m) => m[1]);
const waitNotes = (html) => [...html.matchAll(/<p class="topic-lead-note topic-lead-wait">([\s\S]*?)<\/p>/g)].map((m) => m[1]);
const numeric = (text) => Number(text.replace(/[$.]/g, ''));

test('lead amount = sale minus commission with IVA only; the wait stays a separate note', () => {
    const entity = SYNTHETIC();
    const fee = FEE('2% + IVA', '10 días');
    const out = leadAmount(entity, fee, { inflation: INFLATION.monthly });
    const calc = fees.calculate({ min: 2, max: 2 }, SALE, true);
    assert.equal(out.commissionWithIva, calc.feeMax);
    assert.equal(Math.round(out.commissionWithIva), 2420);
    assert.equal(out.wait, waitingCost(SALE, 10, INFLATION.monthly));
    assert.equal(Math.round(out.wait), 723);
    assert.equal(out.keep, Math.round(SALE - 2420));
    assert.equal(out.keep, 97580);
    assert.equal(out.keepToday, Math.round(SALE - 2420 - waitingCost(SALE, 10, INFLATION.monthly)));
    assert.equal(out.keepToday, 96857);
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
    assert.match(html, /Ya descontamos las comisiones y el IVA\. <a href="\/guia\/#ejemplo">Cómo lo calculamos<\/a>\./);
    assert.match(html, /Si descontás lo que pierde la plata por esperar 10 días, equivale a unos \$96\.600 de hoy\./);
    assert.doesNotMatch(html, /INDEC|inflación de/, 'the inflation rate and its date live on /guia/');
    assert.doesNotMatch(html, /responsable inscripto/, 'that sentence lives in the notes drawer');
    assert.match(RI_NOTE, /responsable inscripto, el IVA de la comisión lo descontás del IVA que le pagás a ARCA/);
    assert.doesNotMatch(html, /Es el peor caso/);
});

test('providers that publish ceilings say so once: "Calculado con la comisión máxima publicada. Con tu contrato puede quedarte más."', () => {
    const entity = SYNTHETIC({ ratesAreMaximum: true });
    const cases = [
        { label: 'a', fee: FEE('2% + IVA', '1 día hábil', 'Débito') },
        { label: 'b', fee: FEE('3% + IVA', '8 días hábiles') },
    ];
    const html = renderLeadMoney({ entity, cases, entities: [entity], inflation: INFLATION });
    assert.equal((html.match(/Calculado con la comisión máxima publicada\. Con tu contrato puede quedarte más\./g) || []).length, 1);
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
    const instant = renderLeadMoney({
        entity,
        cases: [
            { label: 'a', fee: FEE('2% + IVA', 'En el momento') },
            { label: 'b', fee: FEE('3% + IVA', 'Inmediato') },
        ],
        entities: [entity],
        inflation: { monthly: 0.022, verified: '2026-06-01' },
    });
    assert.doesNotMatch(instant, /provider-stale|topic-lead-wait/, 'no waiting note, no inflation warning');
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

test('every lead on the six topic pages is 2 amounts, each commission-with-IVA exact, with waiting notes separate', () => {
    const inflation = inflationSource().monthly;
    const pages = {
        clover: 'clover', 'mercado-pago': 'mercadopago', 'uala-bis': 'uala', getnet: 'getnet', 'naranja-x': 'naranjax', payway: 'bna',
    };
    for (const [id, entityId] of Object.entries(pages)) {
        const html = pageHtml(id);
        const shown = keepAmounts(html);
        assert.equal(shown.length, 2, `${id} shows 2 lead amounts`);
        const entity = entities.find((e) => e.id === entityId);
        // Each shown amount is reachable from some fee row of the provider by commission + IVA only.
        const reachable = new Set(entity.fees.map((fee) => {
            const opt = fees.options([entity], fees.paymentType(fee.concept)).find((o) => o.term === fee.term);
            if (!opt) return null;
            const calc = fees.calculate(opt, SALE, !fees.lacksIVA(fee));
            return Math.round(calc.keepMin);
        }).filter((n) => n !== null));
        for (const amount of shown) assert.ok(reachable.has(numeric(amount)), `${id}: ${amount} is not commission + IVA of any fee row`);
        // Waiting cost is never folded into "te quedan"; delayed cases get a separate today's-pesos note.
        const delayed = entity.fees.filter((fee) => termCalendarDays(fee.term) > 0);
        const notes = waitNotes(html);
        const expectedNotes = id === 'clover' || id === 'payway'
            ? 2
            : ['mercado-pago', 'getnet'].includes(id) ? 1 : 0;
        assert.equal(notes.length, expectedNotes, `${id}: ${expectedNotes} waiting notes`);
        if (expectedNotes) {
            assert.ok(delayed.length >= expectedNotes, `${id}: has delayed fees`);
            for (const note of notes) assert.match(note, /^.*Si descontás lo que pierde la plata por esperar .*, equivale a unos \$[\d.]+ de hoy\.$/);
        }
    }
});

test('waitingNoteText uses the term and today\'s pesos, without "te quedan"', () => {
    const note = waitingNoteText({
        label: 'con crédito y cobrás a los 10 días',
        term: '10 días',
        keepToday: 93953,
    });
    assert.equal(note, 'Con crédito. Si descontás lo que pierde la plata por esperar 10 días, equivale a unos $93.953 de hoy.');
    assert.doesNotMatch(note, /te quedan|tasa|tarifa|arancel/i);
});

test('the Mercado Pago lead for Buenos Aires is commission + IVA, and its waiting note matches /guia/', () => {
    const guia = pageHtml('guia');
    const guiaKeep = [...guia.matchAll(/<dl class="g-keep">[\s\S]*?<\/dl>/g)][0][0]
        .match(/<strong>(\$[\d.]+)<\/strong>/g).map((m) => m.replace(/<\/?strong>/g, ''));
    assert.equal(guiaKeep.length, 2);
    const mpHtml = pageHtml('mercado-pago');
    assert.deepEqual(keepAmounts(mpHtml), [guiaKeep[0], '$94.676']);
    assert.match(guia, /\$93\.953 de hoy/);
    assert.deepEqual(waitNotes(mpHtml), ['Con crédito. Si descontás lo que pierde la plata por esperar 10 días, equivale a unos $93.953 de hoy.']);
});

test('monotributoDebitLine: 0 % commission leaves the full sale, with the wait as a separate today\'s-pesos note', () => {
    const entity = SYNTHETIC({ notes: ['Monotributistas: 0\u00a0% en débito.'] });
    const fee = FEE('1% + IVA', '1 día hábil', 'Débito');
    const wait = waitingCost(SALE, termCalendarDays('1 día hábil'), INFLATION.monthly);
    const line = monotributoDebitLine({ entity, fee, inflation: INFLATION });
    const today = `$${Math.round(SALE - wait).toLocaleString('es-AR')}`;
    assert.equal(line, `Si sos monotributista, el débito cuesta 0&nbsp;%. Te quedan&nbsp;$100.000. Si descontás lo que pierde la plata por esperar 1 día hábil, equivale a unos ${today} de hoy.`);
    assert.throws(() => monotributoDebitLine({ entity: SYNTHETIC({ notes: ['otra cosa'] }), fee, inflation: INFLATION }), /no longer say/);
    assert.throws(() => monotributoDebitLine({ entity: SYNTHETIC(), fee, inflation: INFLATION }), /no longer say/);
});
