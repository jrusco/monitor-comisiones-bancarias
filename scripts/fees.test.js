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
    // Each end in its own span, so a phone can break the range between them.
    assert.match(html, /<span class="range-part">−\$169<\/span> <span class="range-part">a −\$194<\/span>/);
    assert.match(html, /Menor costo/);
});

test('centavos: under $1 always, and for every amount of a sale with centavos or under $1.000', () => {
    assert.equal(fees.money(0.1), '$0,10');
    assert.equal(fees.money(96.8), '$97');
    assert.equal(fees.money(96.8, true), '$96,80');
    assert.equal(fees.money(150000.4), '$150.000');
    assert.equal(fees.usesCents(10000), false);
    assert.equal(fees.usesCents(1500.5), true);
    assert.equal(fees.usesCents(500), true);
    assert.match(fees.resultsHtml(entities, 'debito', 10000, true), /−\$380</);
    assert.match(fees.resultsHtml(entities, 'debito', 1500.5, true), /\$1\.\d{3},\d{2}</);
});

test('rows follow the IVA setting', () => {
    assert.match(fees.resultsHtml(entities, 'debito', 10000, true), /%\u00a0\+\u00a0IVA/);
    const off = fees.resultsHtml(entities, 'debito', 10000, false);
    assert.doesNotMatch(off, /\+\u00a0IVA|\+ IVA/);
    assert.match(off, /sin\u00a0IVA/);
});

test('a typed 0 is an error, an empty field is not', () => {
    assert.deepEqual(fees.validateAmount('0'), { amount: 0, error: 'zero' });
    assert.deepEqual(fees.validateAmount('0,00'), { amount: 0, error: 'zero' });
    assert.ok(fees.AMOUNT_ERRORS.zero);
});

test('results title names the amount, the payment type and IVA off', () => {
    assert.equal(fees.resultsTitle('credito', 150000, true), 'Te quedan de $150.000 con crédito');
    assert.equal(fees.resultsTitle('qr', 10000, false), 'Te quedan de $10.000 con QR, sin sumar IVA');
    assert.equal(fees.resultsTitle('debito', 0, true), 'Te quedan, de mayor a menor');
    assert.equal(fees.resultsTitle('debito', 1500.5, true), 'Te quedan de $1.500,50 con débito');
});

const amountOf = (text) => fees.validateAmount(text).amount;

test('parses Argentine amounts', () => {
    assert.equal(amountOf('10.000'), 10000);
    assert.equal(amountOf('1.234,5'), 1234.5);
    assert.equal(amountOf('abc'), 0);
});

test('reads a lone decimal dot as a decimal point', () => {
    assert.equal(amountOf('99.5'), 99.5);
    assert.equal(amountOf('1234.56'), 1234.56);
    assert.equal(amountOf('1.234.567'), 1234567);
    assert.equal(amountOf('.5'), 0.5);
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
    assert.match(rowA, /<p class="result-meta">Arancel máximo 1,4\sa\s1,6\s%\s\+\sIVA/);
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

test('rejects amounts with signs, exponents or letters instead of changing them (issue 71)', () => {
    for (const text of ['-500', '1e6', 'abc', '10a', '+100', '1,2,3']) {
        assert.deepEqual(fees.validateAmount(text), { amount: 0, error: 'invalid' }, text);
    }
});

test('rejects dots that are neither thousands nor one decimal dot', () => {
    for (const text of ['1.2.3', '1..5', '12.3456', '1.23.456', '12.34,5', '1,2.3']) {
        assert.deepEqual(fees.validateAmount(text), { amount: 0, error: 'invalid' }, text);
    }
});

test('accepts the dots a user types on the way to a valid amount', () => {
    // "1.2" and "1.23" read as decimals until a third digit makes "1.234".
    const cases = { '1.': 1, '1.2': 1.2, '1.23': 1.23, '1.234': 1234, '99.': 99, '1.234,': 1234, '12.345,6': 12345.6 };
    for (const [text, amount] of Object.entries(cases)) {
        assert.deepEqual(fees.validateAmount(text), { amount, error: null }, text);
    }
});

test('caps the amount at MAX_AMOUNT (issue 71)', () => {
    assert.equal(fees.MAX_AMOUNT, 100000000);
    assert.deepEqual(fees.validateAmount('100.000.000'), { amount: 100000000, error: null });
    assert.deepEqual(fees.validateAmount('100.000.001'), { amount: 0, error: 'max' });
    assert.deepEqual(fees.validateAmount('99999999999999'), { amount: 0, error: 'max' });
    assert.equal(fees.AMOUNT_ERRORS.max, 'El monto máximo es $100.000.000.');
});

test('valid amounts parse as before (issue 71)', () => {
    const cases = { '10.000': 10000, '1500,75': 1500.75, '$ 25.000': 25000, '10 000': 10000, '99.5': 99.5, '1.234.567': 1234567 };
    for (const [text, amount] of Object.entries(cases)) {
        assert.deepEqual(fees.validateAmount(text), { amount, error: null }, text);
    }
    for (const text of ['', '  ', '$']) {
        assert.deepEqual(fees.validateAmount(text), { amount: 0, error: null }, JSON.stringify(text));
    }
});

test('groups thousands while typing and keeps the caret by the same digit (issue 71)', () => {
    const f = fees.formatAmountInput;
    assert.deepEqual(f('1234', 4, false, false), { value: '1.234', caret: 5 });
    assert.deepEqual(f('12345', 3, false, false), { value: '12.345', caret: 4 });
    // A digit typed in the middle of a grouped number.
    assert.deepEqual(f('1.2345', 3, true, false), { value: '12.345', caret: 2 });
    // Backspace at the end of "1.234" leaves "1.23": thousands dots, not decimals.
    assert.deepEqual(f('1.23', 4, true, false), { value: '123', caret: 3 });
    // A decimal comma, typed or kept.
    assert.deepEqual(f('1500,', 5, false, false), { value: '1.500,', caret: 6 });
    assert.deepEqual(f('1.500,7', 7, true, false), { value: '1.500,7', caret: 7 });
    // A dot typed after grouped digits is the decimal separator.
    assert.deepEqual(f('1.234.', 6, true, true), { value: '1.234,', caret: 6 });
    // Pasted text.
    assert.deepEqual(f('$ 25.000', 8, false, false), { value: '25.000', caret: 6 });
    assert.deepEqual(f('10 000', 6, false, false), { value: '10.000', caret: 6 });
    assert.deepEqual(f('0010', 4, false, false), { value: '10', caret: 2 });
});

test('leaves possible decimal dots and invalid text as typed (issue 71)', () => {
    const f = fees.formatAmountInput;
    assert.equal(f('99.', 3, false, true), null);
    assert.equal(f('99.5', 4, false, false), null);
    assert.equal(f('10.0', 4, false, false), null);
    assert.equal(f('-500', 4, false, false), null);
    assert.equal(f('1e6', 3, false, false), null);
    assert.equal(f('1,2,3', 5, false, false), null);
    assert.equal(fees.hasOnlyGroupingDots('1.234'), true);
    assert.equal(fees.hasOnlyGroupingDots('12.345,6'), true);
    assert.equal(fees.hasOnlyGroupingDots('99.5'), false);
    assert.equal(fees.hasOnlyGroupingDots('1234'), false);
});

test('pasted text ignores the grouping of the value it replaces', () => {
    // Pasting "99.5" over the selected "10.000" must not read as 995.
    const pasted = fees.amountEditFlags('insertFromPaste', null, '10.000');
    assert.deepEqual(pasted, { prevGrouped: false, typedDot: false });
    assert.equal(fees.formatAmountInput('99.5', 4, pasted.prevGrouped, pasted.typedDot), null);
    assert.deepEqual(fees.validateAmount('99.5'), { amount: 99.5, error: null });
    // Without the paste guard the old grouping would turn it into 995.
    assert.deepEqual(fees.formatAmountInput('99.5', 4, true, false), { value: '995', caret: 3 });
});

test('a dot typed after a grouped value becomes the decimal comma', () => {
    const typed = fees.amountEditFlags('insertText', '.', '1.234');
    assert.deepEqual(typed, { prevGrouped: true, typedDot: true });
    assert.deepEqual(fees.formatAmountInput('1.234.', 6, typed.prevGrouped, typed.typedDot), { value: '1.234,', caret: 6 });
    assert.deepEqual(fees.amountEditFlags('insertText', '5', '99'), { prevGrouped: false, typedDot: false });
});

test('the results list renders the amount error state', () => {
    assert.equal(
        fees.resultsHtml(entities, 'debito', 0, true, 'invalid'),
        '<li class="result-empty">Corregí el monto para ver cuánto te queda.</li>'
    );
    assert.match(fees.resultsHtml(entities, 'debito', 0, true, null), /Ingresá el monto/);
});

test('a published maximum never shares "Menor costo" with an exact rate', () => {
    // Banco Provincia (exact 0,8 %) sorts before Payway (maximum 0,8 %) on QR.
    const tie = [
        { id: 'bapro', name: 'Banco Provincia', color: 'bg-x', fees: [{ concept: 'QR (Saldo en Cuenta)', term: 'Inmediato', rate: '0.8% + IVA' }] },
        { id: 'bna', name: 'Payway', color: 'bg-y', ratesAreMaximum: true, fees: [{ concept: 'QR', term: 'Inmediato', rate: '0.8% + IVA' }] }
    ];
    assert.equal(fees.options(tie, 'qr')[0].name, 'Banco Provincia');
    assert.equal(fees.winnerText(tie, 'qr', 10000, true), 'Menor costo: Banco Provincia, te quedan $9.903.');
    const html = fees.resultsHtml(tie, 'qr', 10000, true);
    assert.equal((html.match(/Menor costo/g) || []).length, 1, 'only the exact rate gets the tag');
});

test('the status sentence names only the cheapest option (issue 70)', () => {
    assert.equal(fees.winnerText(entities, 'debito', 10000, true), 'Menor costo: A, te quedan $9.806 a $9.831.');
    const capped = [{ ...entities[0], ratesAreMaximum: true }];
    assert.match(fees.winnerText(capped, 'debito', 10000, true), /te quedan como mínimo \$9\.806 a \$9\.831\.$/);
    assert.equal(fees.winnerText(entities, 'debito', 0, true), '');
});

test('a row marked "(máximo publicado)" ranks as a ceiling without repeating the note', () => {
    const entities = [{ id: 'g', name: 'G', color: 'x', fees: [{ concept: 'Débito', term: '1 día', rate: '0.8% + IVA (máximo publicado)' }] }];
    const [o] = fees.options(entities, 'debito');
    assert.equal(o.isMaximum, true);
    assert.equal(o.note, '');
    assert.match(fees.resultsHtml(entities, 'debito', 10000, true), /Arancel máximo 0,8\s%/);
});

test('three or more tied winners read as a list, with exact rates before ceilings', () => {
    const mk = (id, name, rate, max) => ({ id, name, color: 'x', ratesAreMaximum: max, fees: [{ concept: 'QR', term: 'Inmediata', rate }] });
    const entities = [mk('c', 'Ceiling', '0.8% + IVA', true), mk('b', 'Beta', '0.8% + IVA', false), mk('a', 'Alfa', '0.8% + IVA', false)];
    assert.deepEqual(fees.options(entities, 'qr').map((o) => o.name), ['Alfa', 'Beta', 'Ceiling']);
    assert.equal(fees.winnerText(entities, 'qr', 10000, true), 'Menor costo: Alfa y Beta, te quedan $9.903.');
    const three = [...entities, mk('d', 'Delta', '0.8% + IVA', false)];
    assert.match(fees.winnerText(three, 'qr', 10000, true), /^Menor costo: Alfa, Beta y Delta, te quedan \$9\.903\.$/);
});

test('a ceiling below every exact rate ranks first but gets no "Menor costo" tag', () => {
    const mk = (id, name, rate, max) => ({ id, name, color: 'x', ratesAreMaximum: max, fees: [{ concept: 'QR', term: 'Inmediata', rate }] });
    const entities = [mk('c', 'Ceiling', '0.5% + IVA', true), mk('a', 'Alfa', '0.8% + IVA', false)];
    const html = fees.resultsHtml(entities, 'qr', 10000, true);
    const rows = html.split('</li>').filter((r) => r.includes('result-row'));
    assert.doesNotMatch(rows[0], /Menor costo/);
    assert.match(rows[1], /Menor costo/);
    assert.equal(fees.winnerText(entities, 'qr', 10000, true), 'Menor costo: Alfa, te quedan $9.903.');
    // With only ceilings, the sentence names the lowest one, "como mínimo".
    assert.match(fees.winnerText([entities[0]], 'qr', 10000, true), /^Menor costo: Ceiling, te quedan como mínimo/);
});

test('the ranking shows one row per provider: its cheapest option', () => {
    const e = [{ id: 'g', name: 'G', color: 'x', fees: [
        { concept: 'Débito', term: 'Inmediata', rate: '1.6% + IVA' },
        { concept: 'Débito', term: '1 día', rate: '0.8% + IVA (máximo publicado)' }
    ] }, { id: 'p', name: 'P', color: 'y', fees: [{ concept: 'Débito', term: '24 hs', rate: '0.8% + IVA' }] }];
    assert.equal(fees.options(e, 'debito').length, 3);
    const ranked = fees.ranking(e, 'debito');
    assert.deepEqual(ranked.map((o) => [o.entityId, o.term]), [['p', '24 hs'], ['g', '1 día']]);
    assert.equal((fees.resultsHtml(e, 'debito', 10000, true).match(/class="result-row/g) || []).length, 2);
});
