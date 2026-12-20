const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const { render, load, PATHS, waitingCost, installmentCost, formatNumber, ratePercents } = require('./build-guide');

test('the committed guide matches data.json and fuentes.json', () => {
    const { markdown } = render();
    const committed = fs.readFileSync(PATHS.out, 'utf8');
    assert.strictEqual(committed, markdown, 'docs/guia-costos-reales-comercios.md is out of date. Run: node scripts/build-guide.js');
});

test('every source in fuentes.json is used and has a date and a URL', () => {
    const { unused } = render();
    assert.deepStrictEqual(unused, [], 'unused fuentes.json entries');
    for (const [key, s] of Object.entries(load().sources)) {
        assert.ok(s.valor && s.fuente, `${key}: valor and fuente are required`);
        assert.ok(s.vigente, `${key}: vigente is required`);
        assert.ok(!Number.isNaN(new Date(s.verificado).getTime()), `${key}: verificado must be a date`);
        assert.match(s.url, /^https:\/\//, `${key}: url must be https`);
    }
});

test('a missing data.json fee breaks the build instead of printing a stale number', () => {
    const input = load();
    input.data = input.data.map((e) => (e.id === 'uala' ? { ...e, fees: e.fees.filter((f) => f.concept !== 'mPOS - Crédito') } : e));
    assert.throws(() => render(input), /data\.json has no fee uala/);
});

test('a rate change in data.json reaches the guide', () => {
    const input = load();
    input.data = input.data.map((e) => (e.id === 'bapro'
        ? { ...e, fees: e.fees.map((f) => (f.concept === 'Clave DNI (Token)' ? { ...f, rate: '0.7%' } : f)) }
        : e));
    assert.match(render(input).markdown, /Clave DNI cuesta 0,7 %/);
});

test('figures verified more than 90 days before the newest one are flagged', () => {
    const input = load();
    input.sources = { ...input.sources, indec_ipc: { ...input.sources.indec_ipc, verificado: '2026-01-01' } };
    const { markdown } = render(input);
    assert.match(markdown, /\[\^indec_ipc\]:.*Verificación con más de 90 días/);
    assert.match(markdown, /- INDEC, Índice de precios al consumidor .*\(2026-01-01\)/);
});

test('installment cost is 1 - 1/coef', () => {
    assert.strictEqual(formatNumber(installmentCost(1.5441) * 100, 1), '35,2');
    assert.strictEqual(formatNumber(installmentCost(1.1723) * 100, 1), '14,7');
    assert.strictEqual(formatNumber(installmentCost(1.4412) * 100, 2), '30,61');
});

test('waiting cost discounts by monthly inflation over calendar days', () => {
    assert.strictEqual(Math.round(waitingCost(100000, 30, 0.022)), Math.round(100000 * (1 - 1 / 1.022)));
    assert.strictEqual(waitingCost(100000, 0, 0.022), 0);
});

test('the BNA receipt nets 99.03%', () => {
    assert.match(render().markdown, /Llegaron \$17\.407,35, el 99,03 % de la venta/);
});

test('mp_caba sigue mostrando las comisiones de CABA publicadas en data.json', () => {
    const mp = load().data.find((e) => e.id === 'mercadopago');
    const caba = mp.ratesByProvince['Ciudad de Buenos Aires'];
    const debit = caba.find((f) => f.concept.includes('Débito') && /momento/i.test(f.term));
    const pct = `${parseFloat(debit.rate).toString().replace('.', ',')} %`;
    assert.match(render().markdown, new RegExp(pct.replace('.', '\\,')));
});

test('guide tables and footnotes show Argentine dates, not bare ISO', () => {
    const { markdown } = render();
    assert.match(markdown, /\| [^|\n]+ \| [^|\n]+ \| [^|\n]+ \| [^|\n]+ \| \d{1,2} de [a-z]{3} de 20\d{2} \|/);
    assert.doesNotMatch(markdown, /\| 20\d{2}-\d{2}-\d{2} \|/);
    assert.match(markdown, /Vigente:.*\d{1,2} de [a-z]{3} de 20\d{2}/);
    assert.doesNotMatch(markdown, /Vigente: 20\d{2}-\d{2}-\d{2}/);
    assert.doesNotMatch(markdown, /anteriores al 20\d{2}-\d{2}-\d{2}/);
    assert.doesNotMatch(markdown, /Vigente: 20\d{2}-\d{2}\./);
    assert.doesNotMatch(markdown, /comisiones de `data\.json`/);
});

test('rate strings parse to every percentage they contain', () => {
    const round = (xs) => xs.map((x) => Math.round(x * 1e6) / 1e6);
    assert.deepStrictEqual(round(ratePercents('1.4% - 1.6% + IVA (según marca)')), [0.014, 0.016]);
    assert.deepStrictEqual(round(ratePercents('0.6%')), [0.006]);
});
