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

test('reads valid amounts as before (issue 71)', () => {
    assert.equal(fees.parseAmount('10.000'), 10000);
    assert.equal(fees.parseAmount('1500,75'), 1500.75);
    assert.equal(fees.parseAmount('$ 25.000'), 25000);
    assert.equal(fees.parseAmount('10 000'), 10000);
    assert.deepEqual(fees.readAmount(''), { value: 0, error: '' });
    assert.deepEqual(fees.readAmount('0'), { value: 0, error: '' });
});

test('rejects signs, exponents and letters instead of dropping them (issue 71)', () => {
    for (const text of ['-500', '1e6', 'abc', '10.000a', '+5', '1,2,3', '.', ',']) {
        assert.deepEqual(fees.readAmount(text), { value: 0, error: 'invalid' }, text);
        assert.equal(fees.parseAmount(text), 0, text);
    }
    assert.match(fees.amountError('invalid'), /solo con números/);
});

test('caps the amount at $100 millones (issue 71)', () => {
    assert.equal(fees.parseAmount('100.000.000'), fees.MAX_AMOUNT);
    assert.deepEqual(fees.readAmount('100.000.001'), { value: 0, error: 'max' });
    assert.deepEqual(fees.readAmount('99999999999999'), { value: 0, error: 'max' });
    assert.equal(fees.amountError('max'), 'El monto máximo es $100.000.000.');
    assert.equal(fees.amountError(''), '');
});

test('groups thousands while typing and keeps the caret after the same digit', () => {
    assert.deepEqual(fees.formatTyping('1234', 4), { text: '1.234', caret: 5 });
    assert.deepEqual(fees.formatTyping('1.2345', 6), { text: '12.345', caret: 6 });
    // a digit typed in the middle: caret stays right after it
    assert.deepEqual(fees.formatTyping('1.2934', 3), { text: '12.934', caret: 2 });
    assert.deepEqual(fees.formatTyping('12345,5', 7), { text: '12.345,5', caret: 8 });
    assert.deepEqual(fees.formatTyping('$ 25000', 7), { text: '25.000', caret: 6 });
    assert.deepEqual(fees.formatTyping('', 0), { text: '', caret: 0 });
});

test('leaves a possible decimal dot and invalid input as typed', () => {
    assert.deepEqual(fees.formatTyping('99.', 3), { text: '99.', caret: 3 });
    assert.deepEqual(fees.formatTyping('99.5', 4), { text: '99.5', caret: 4 });
    assert.deepEqual(fees.formatTyping('10.000', 6), { text: '10.000', caret: 6 });
    assert.deepEqual(fees.formatTyping('-5000', 5), { text: '-5000', caret: 5 });
    assert.deepEqual(fees.formatTyping('1e6', 3), { text: '1e6', caret: 3 });
    // after a deletion every dot is a thousands separator
    assert.deepEqual(fees.formatTyping('1.23', 4, true), { text: '123', caret: 3 });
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
