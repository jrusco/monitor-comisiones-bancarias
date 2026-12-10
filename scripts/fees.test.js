const { test } = require('node:test');
const assert = require('node:assert/strict');
const fees = require('./fees');

const entities = [
    { id: 'a', name: 'A', color: 'bg-a', fees: [
        { concept: 'Débito (Terminal/QR)', term: '1 día', rate: '1.4% - 1.6% + IVA (según marca)' },
        { concept: 'QR (Transferencias)', term: 'Inmediato', rate: '0.8% + IVA' },
        { concept: 'Mantenimiento', term: 'Mensual', rate: 'Bonificado' }
    ] },
    { id: 'b', name: 'B', color: 'bg-b', fees: [
        { concept: 'Point - Débito', term: 'En el momento', rate: '3.14% + IVA' }
    ] }
];

test('parses single rates and ranges', () => {
    assert.deepEqual(fees.parseRates('3.14% + IVA'), [3.14]);
    assert.deepEqual(fees.parseRates('0.80% - 6.29% + IVA (según medio)'), [0.8, 6.29]);
    assert.deepEqual(fees.parseRates('Bonificado o Variable'), []);
});

test('sorts options by lowest rate and skips fees without a rate', () => {
    const rows = fees.options(entities, 'debito');
    assert.deepEqual(rows.map((r) => r.name), ['A', 'B']);
    assert.equal(rows[0].product, 'Terminal o QR');
    assert.equal(fees.options(entities, 'qr').length, 1);
});

test('adds 21% IVA to the fee', () => {
    const [b] = fees.options([entities[1]], 'debito');
    const r = fees.calculate(b, 10000, true);
    assert.equal(Math.round(r.feeMin * 100) / 100, 379.94);
    assert.equal(fees.money(r.keepMax), '$9.620');
});

test('ranges show both pesos amounts with a $ sign', () => {
    const html = fees.resultsHtml(entities, 'debito', 10000, true);
    assert.match(html, /−\$169 a \$194/);
    assert.match(html, /Menor costo/);
});

test('parses Argentine amounts', () => {
    assert.equal(fees.parseAmount('10.000'), 10000);
    assert.equal(fees.parseAmount('1.234,5'), 1234.5);
    assert.equal(fees.parseAmount('abc'), 0);
});

test('reads a lone decimal dot as a decimal point', () => {
    assert.equal(fees.parseAmount('99.5'), 99.5);
    assert.equal(fees.parseAmount('1234.56'), 1234.56);
    assert.equal(fees.parseAmount('1.234.567'), 1234567);
});

test('rate labels add IVA only when the source rate says so', () => {
    assert.equal(fees.rateLabel({ rate: '0.80% - 6.29% + IVA (según medio)' }), '0,8 a 6,29\u00a0% + IVA (según medio)');
    assert.equal(fees.rateLabel({ rate: '3.14% + IVA' }, false), '3,14\u00a0%');
    assert.equal(fees.rateLabel({ rate: '0.6%' }), '0,6\u00a0%');
    assert.equal(fees.rateLabel({ rate: 'Bonificado' }), 'Bonificado');
});

test('labels published maximum tariffs in the results (issue 66)', () => {
    const capped = [{ ...entities[0], ratesAreMaximum: true }, entities[1]];
    const html = fees.resultsHtml(capped, 'debito', 10000, true);
    const [rowA, rowB] = html.split('</li>');
    assert.match(rowA, /<p class="result-meta">Arancel máximo 1,4 a 1,6\s%\s\+ IVA/);
    assert.match(rowA, /Te quedan como mínimo /);
    assert.doesNotMatch(rowB, /Arancel máximo|como mínimo/);
});

test('explains Clave DNI under the QR results instead of ranking it (issue 68)', () => {
    const bapro = [{ id: 'bapro', name: 'Banco Provincia', color: 'bg-x', fees: [
        { concept: 'Clave DNI (Token)', term: 'Inmediato', rate: '0.6%' },
        { concept: 'QR (Saldo en Cuenta)', term: 'Inmediato', rate: '0.8% + IVA' }
    ] }];
    assert.deepEqual(fees.options(bapro, 'qr').map((o) => o.min), [0.8]);
    const text = fees.asideText(bapro, 'qr');
    assert.match(text, /^Banco Provincia también cobra con Clave DNI: 0,6\s%, sin IVA adicional publicado, acreditación inmediata\./);
    assert.match(text, /no es un pago con QR/);
    assert.equal(fees.asideText(bapro, 'debito'), '');
});

test('asideText covers IVA, non-immediate terms and unparseable rates', () => {
    const one = (rate, term = 'Inmediato') => fees.asideText([{ id: 'x', name: 'X', fees: [{ concept: 'Clave DNI (Token)', term, rate }] }], 'qr');
    assert.equal(one('Bonificado'), '');
    assert.match(one('0.6% + IVA'), /Clave DNI: 0,6\s% \+ IVA, acreditación inmediata\./);
    assert.doesNotMatch(one('0.6% + IVA'), /sin IVA adicional/);
    assert.match(one('0.6%', '24 hs hábiles'), /acreditación en 24 hs hábiles\./);
});
