const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildUmd } = require('./fees/make-umd');
const fees = require('./fees/index.js');
const root = path.join(__dirname, '..');

test('scripts/fees.js matches scripts/fees/factory.js (run node scripts/fees/make-umd.js after edits)', () => {
    const umdPath = path.join(__dirname, 'fees.js');
    assert.equal(fs.readFileSync(umdPath, 'utf8'), buildUmd());
});

test('node scripts/fees/make-umd.js leaves scripts/fees.js unchanged', () => {
    const umdPath = path.join(__dirname, 'fees.js');
    const before = fs.readFileSync(umdPath, 'utf8');
    execFileSync(process.execPath, [path.join(__dirname, 'fees', 'make-umd.js')], { cwd: root });
    assert.equal(fs.readFileSync(umdPath, 'utf8'), before);
});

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

// textContent of a result row's .result-keep.
const keepText = (rowHtml) => rowHtml.match(/<td role="cell" class="result-keep num" data-l="Te quedan">([\s\S]*?)<\/td>/)[1].replace(/<[^>]+>/g, '');
const amountOf = (text) => fees.validateAmount(text).amount;

test('parses Argentine amounts', () => {
    assert.equal(amountOf('10.000'), 10000);
    assert.equal(amountOf('1.234,5'), 1234.5);
    assert.equal(amountOf('abc'), 0);
});

test('reads a dot as a thousands dot, and only a dot that cannot be one as decimal', () => {
    assert.equal(amountOf('99.5'), 995);
    assert.equal(amountOf('1.234.567'), 1234567);
    assert.equal(amountOf('1234.56'), 1234.56);
    assert.equal(amountOf('.5'), 0.5);
});

test('rate labels add IVA only when the source rate says so', () => {
    assert.equal(fees.rateLabel({ rate: '0.80% - 6.29% + IVA (según medio)' }), '0,8\u00a0a\u00a06,29\u00a0% + IVA (según medio)');
    assert.equal(fees.rateLabel({ rate: '3.14% + IVA' }, false), '3,14\u00a0%');
    assert.equal(fees.rateLabel({ rate: '0.6%' }), '0,6\u00a0%');
    assert.equal(fees.rateLabel({ rate: 'Bonificado' }), 'Bonificado');
});

test('labels published maximum tariffs in the results (issue 66)', () => {
    const capped = [{ ...entities[0], ratesAreMaximum: true }, entities[1]];
    const html = fees.resultsHtml(capped, 'debito', 10000, true);
    const [rowA, rowB] = html.split('</tr>');
    assert.match(rowA, /<p class="result-meta"><span class="num">Hasta 1,4\sa\s1,6\s%\s\+\sIVA/);
    assert.equal(keepText(rowA), 'como mínimo $9.806 a $9.831');
    assert.doesNotMatch(rowB, /Hasta|como mínimo/);
});

test('explains Clave DNI under the QR results instead of ranking it (issue 68)', () => {
    const bapro = [{ id: 'bapro', name: 'Banco Provincia', color: 'bg-x', fees: [
        { concept: 'Clave DNI (Token)', term: 'Inmediato', rate: '0.6%' },
        { concept: 'QR (Saldo en Cuenta)', term: 'Inmediato', rate: '0.8% + IVA' }
    ] }];
    assert.deepEqual(fees.options(bapro, 'qr').map((o) => o.min), [0.8]);
    const text = fees.asideText(bapro, 'qr');
    assert.match(text, /^Banco\u00a0Provincia también cobra con Clave DNI: 0,6\s%, sin IVA adicional publicado, acreditación inmediata\./);
    assert.match(text, /no es un pago con QR/);
    assert.equal(fees.asideText(bapro, 'debito'), '');
});

test('the QR note says MODO has no fee of its own while its processors are ranked (issue 93)', () => {
    const note = 'MODO no cobra comisión propia: pagás la de tu procesadora.';
    const clover = { id: 'clover', name: 'Clover', fees: [
        { concept: 'Débito', term: '1 día hábil', rate: '1% + IVA' },
        { concept: 'QR (Transferencias)', term: 'Inmediato', rate: '0.8% + IVA' }
    ] };
    assert.equal(fees.asideText([clover], 'qr'), note);
    assert.equal(fees.asideText([clover], 'debito'), '');
    assert.equal(fees.asideText([{ ...clover, id: 'x' }], 'qr'), '');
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

test('accepts the dots a user types on the way to a valid amount (issue 82)', () => {
    // A group still being typed counts as thousands: the amount grows digit
    // by digit, as it does without dots, and never jumps to centavos.
    const cases = {
        '1.': 1, '1.2': 12, '1.23': 123, '1.234': 1234, '99.': 99, '1.234,': 1234, '12.345,6': 12345.6,
        '1.000.': 1000, '1.000.0': 10000, '1.000.00': 100000, '12.345.67': 1234567
    };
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
    const cases = { '10.000': 10000, '1500,75': 1500.75, '$ 25.000': 25000, '10 000': 10000, '99,5': 99.5, '1.234.567': 1234567 };
    for (const [text, amount] of Object.entries(cases)) {
        assert.deepEqual(fees.validateAmount(text), { amount, error: null }, text);
    }
    for (const text of ['', '  ', '$']) {
        assert.deepEqual(fees.validateAmount(text), { amount: 0, error: null }, JSON.stringify(text));
    }
});

test('groups thousands while typing and keeps the caret by the same digit (issue 71)', () => {
    const f = fees.formatAmountInput;
    const grouped = { prevGrouped: true };
    assert.deepEqual(f('1234', 4), { value: '1.234', caret: 5 });
    assert.deepEqual(f('12345', 3), { value: '12.345', caret: 4 });
    // A digit typed in the middle of a grouped number.
    assert.deepEqual(f('1.2345', 3, grouped), { value: '12.345', caret: 2 });
    // Backspace at the end of "1.234" leaves "1.23": thousands dots, not decimals.
    assert.deepEqual(f('1.23', 4, grouped), { value: '123', caret: 3 });
    // A decimal comma, typed or kept.
    assert.deepEqual(f('1500,', 5), { value: '1.500,', caret: 6 });
    assert.deepEqual(f('1.500,7', 7, grouped), { value: '1.500,7', caret: 7 });
    // Pasted text.
    assert.deepEqual(f('$ 25.000', 8), { value: '25.000', caret: 6 });
    assert.deepEqual(f('10 000', 6), { value: '10.000', caret: 6 });
    assert.deepEqual(f('0010', 4), { value: '10', caret: 2 });
});

test('leaves possible decimal dots and invalid text as typed (issue 71)', () => {
    const f = fees.formatAmountInput;
    assert.equal(f('99.', 3, { typedDot: true }), null);
    assert.equal(f('99.5', 4), null);
    assert.equal(f('10.0', 4), null);
    assert.equal(f('-500', 4), null);
    assert.equal(f('1e6', 3), null);
    assert.equal(f('1,2,3', 5), null);
    assert.equal(fees.hasOnlyGroupingDots('1.234'), true);
    assert.equal(fees.hasOnlyGroupingDots('12.345,6'), true);
    assert.equal(fees.hasOnlyGroupingDots('99.5'), false);
    assert.equal(fees.hasOnlyGroupingDots('1234'), false);
});

// What the field shows and calculates after typing text one key at a time
// at the end of the field, as scripts/app.js formatWhileTyping does.
function typeKeys(text) {
    let value = '';
    for (const key of text) {
        const raw = value + key;
        const next = fees.formatAmountInput(raw, raw.length, fees.amountEditFlags('insertText', key, value));
        value = next ? next.value : raw;
    }
    return { value, ...fees.validateAmount(value) };
}

// Pasting text over the whole field (selected, as on focus).
function paste(text, over = '10.000') {
    const next = fees.formatAmountInput(text, text.length, fees.amountEditFlags('insertFromPaste', null, over));
    const value = next ? next.value : text;
    return { value, ...fees.validateAmount(value) };
}

test('typing thousands dots key by key keeps them thousands dots (issue 82)', () => {
    assert.deepEqual(typeKeys('1.000.000'), { value: '1.000.000', amount: 1000000, error: null });
    assert.deepEqual(typeKeys('12.345.678'), { value: '12.345.678', amount: 12345678, error: null });
    assert.deepEqual(typeKeys('1.500,50'), { value: '1.500,50', amount: 1500.5, error: null });
    // Without dots, the field adds them.
    assert.deepEqual(typeKeys('1000000'), { value: '1.000.000', amount: 1000000, error: null });
    assert.deepEqual(typeKeys('150050'), { value: '150.050', amount: 150050, error: null });
    assert.deepEqual(typeKeys('1500,5'), { value: '1.500,5', amount: 1500.5, error: null });
    // A dot typed after a complete group stays a dot until the next group.
    assert.deepEqual(typeKeys('1.000.'), { value: '1.000.', amount: 1000, error: null });
    assert.deepEqual(typeKeys('1.000.0'), { value: '1.000.0', amount: 10000, error: null });
    // Every step on the way to 1.000.000 is a whole number of pesos.
    let typed = '';
    for (const key of '1.000.000') {
        typed += key;
        const { amount, error } = typeKeys(typed);
        assert.equal(error, null, typed);
        assert.ok(Number.isInteger(amount), `${typed} -> ${amount}`);
    }
    const typedDot = fees.amountEditFlags('insertText', '.', '1.234');
    assert.deepEqual(typedDot, { prevGrouped: true, typedDot: true, pasted: false });
});

test('pasted amounts still work, and a pasted decimal dot becomes the comma (issue 82)', () => {
    assert.deepEqual(fees.amountEditFlags('insertFromPaste', null, '10.000'), { prevGrouped: false, typedDot: false, pasted: true });
    assert.deepEqual(paste('1.000.000'), { value: '1.000.000', amount: 1000000, error: null });
    assert.deepEqual(paste('12.345.678'), { value: '12.345.678', amount: 12345678, error: null });
    assert.deepEqual(paste('1.500,50'), { value: '1.500,50', amount: 1500.5, error: null });
    assert.deepEqual(paste('$ 25.000'), { value: '25.000', amount: 25000, error: null });
    // A phone in another locale: "99.5" pasted over "10.000" is 99,5, not 995.
    assert.deepEqual(paste('99.5'), { value: '99,5', amount: 99.5, error: null });
    assert.deepEqual(paste('1234.56'), { value: '1.234,56', amount: 1234.56, error: null });
    assert.deepEqual(paste('1.234'), { value: '1.234', amount: 1234, error: null });
    assert.deepEqual(paste('100.000.001'), { value: '100.000.001', amount: 0, error: 'max' });
});

test('the results list renders the amount error state', () => {
    assert.equal(
        fees.resultsHtml(entities, 'debito', 0, true, 'invalid'),
        '<tr role="row"><td role="cell" class="result-empty" colspan="6">Corregí el monto para ver cuánto te queda.</td></tr>'
    );
    assert.match(fees.resultsHtml(entities, 'debito', 0, true, null), /Ingresá el monto/);
});

// Issue 185 changed this rule: a ceiling equal to the cheapest exact rate now
// shares the tag, and "como mínimo" says what the ceiling means.
test('a published maximum equal to the cheapest exact rate shares "Menor costo" (issue 185)', () => {
    // Banco Provincia (exact 0,8 %) sorts before Payway (maximum 0,8 %) on QR.
    const tie = [
        { id: 'bapro', name: 'Banco Provincia', color: 'bg-x', fees: [{ concept: 'QR (Saldo en Cuenta)', term: 'Inmediato', rate: '0.8% + IVA' }] },
        { id: 'bna', name: 'Payway', color: 'bg-y', ratesAreMaximum: true, fees: [{ concept: 'QR', term: 'Inmediato', rate: '0.8% + IVA' }] }
    ];
    assert.equal(fees.options(tie, 'qr')[0].name, 'Banco Provincia');
    assert.equal(fees.winnerText(tie, 'qr', 10000, true), 'Menor costo: Banco\u00a0Provincia y Payway, te quedan como mínimo $9.903.');
    const html = fees.resultsHtml(tie, 'qr', 10000, true);
    assert.equal((html.match(/result-tag">Menor costo</g) || []).length, 2, 'both tied rows get the tag');
    assert.equal((html.match(/como mínimo/g) || []).length, 1, 'only the ceiling reads "como mínimo"');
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
    assert.match(fees.resultsHtml(entities, 'debito', 10000, true), /Hasta 0,8\s%/);
});

test('three or more tied winners read as a list, with exact rates before ceilings', () => {
    const mk = (id, name, rate, max) => ({ id, name, color: 'x', ratesAreMaximum: max, fees: [{ concept: 'QR', term: 'Inmediata', rate }] });
    const entities = [mk('c', 'Ceiling', '0.8% + IVA', true), mk('b', 'Beta', '0.8% + IVA', false), mk('a', 'Alfa', '0.8% + IVA', false)];
    assert.deepEqual(fees.options(entities, 'qr').map((o) => o.name), ['Alfa', 'Beta', 'Ceiling']);
    assert.equal(fees.winnerText(entities, 'qr', 10000, true), 'Menor costo: Alfa, Beta y Ceiling, te quedan como mínimo $9.903.');
    const three = [...entities, mk('d', 'Delta', '0.8% + IVA', false)];
    assert.match(fees.winnerText(three, 'qr', 10000, true), /^Menor costo: Alfa, Beta, Delta y Ceiling, te quedan como mínimo \$9\.903\.$/);
});

test('a ceiling below every exact rate ranks first but gets no "Menor costo" tag', () => {
    const mk = (id, name, rate, max) => ({ id, name, color: 'x', ratesAreMaximum: max, fees: [{ concept: 'QR', term: 'Inmediata', rate }] });
    const entities = [mk('c', 'Ceiling', '0.5% + IVA', true), mk('a', 'Alfa', '0.8% + IVA', false)];
    const html = fees.resultsHtml(entities, 'qr', 10000, true);
    const rows = html.split('</tr>').filter((r) => r.includes('result-row'));
    assert.doesNotMatch(rows[0], /Menor costo/);
    assert.match(rows[1], /Menor costo/);
    assert.equal(fees.winnerText(entities, 'qr', 10000, true), 'Menor costo: Alfa, te quedan $9.903.');
    // With only ceilings, the sentence names the lowest one, "como mínimo".
    assert.match(fees.winnerText([entities[0]], 'qr', 10000, true), /^Tope más bajo: Ceiling, te quedan como mínimo/);
    // With an exact row present the winner is exact, and keeps "Menor costo".
    assert.match(fees.winnerText(entities, 'qr', 10000, true), /^Menor costo: Alfa,/);
    // The cuotas sentence follows: only caps in the tab -> "tope más bajo".
    assert.match(spaces(fees.winnerText([cuotasEntities[1]], 'credito-3', 10000, true)), /^Crédito en 3 cuotas, tope más bajo: Tope, te quedan como mínimo/);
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

// Real providers with one of them past the 14-day check (issue 82).
const { markStale, buildTime, STALE_AFTER_MS } = require('./verification-date');
const realData = () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data.json'), 'utf8'));
const DAY = 24 * 60 * 60 * 1000;

function withStale(ids) {
    const data = realData();
    const now = buildTime(data);
    for (const entity of data) {
        entity.lastUpdated = new Date(ids.includes(entity.id) ? now - STALE_AFTER_MS - DAY : now - DAY).toISOString();
    }
    return markStale(data, now);
}

test('an unverified provider shows "Sin verificar desde el …" on its row and never gets "Menor costo" (issue 82)', () => {
    const fresh = withStale([]);
    const freshTop = fees.resultsHtml(fresh, 'debito', 10000, true).match(/<tr role="row" class="result-row is-best"[^>]*data-entity="([^"]+)"/)[1];
    const html = fees.resultsHtml(withStale([freshTop]), 'debito', 10000, true);
    const row = html.match(new RegExp(`<tr role="row" class="result-row[^"]*" data-entity="${freshTop}">[\\s\\S]*?</tr>`))[0];
    assert.match(row, /class="result-row is-unverified"/);
    assert.match(row, /<span class="result-unverified">Sin verificar desde el \d{1,2}\sde\s[a-z]{3,4}\.?\sde\s\d{4}<\/span>/);
    assert.doesNotMatch(row, /Menor costo/);
    // The next fresh exact rate gets the tag instead.
    const best = html.match(/<tr role="row" class="result-row is-best"[^>]*data-entity="([^"]+)"/);
    assert.ok(best, 'a fresh row is "Menor costo"');
    assert.notEqual(best[1], freshTop);
    const stale = withStale([freshTop]);
    const name = stale.find((e) => e.id === freshTop).name;
    assert.doesNotMatch(fees.winnerText(stale, 'debito', 10000, true), new RegExp(name.replace(/[()]/g, '\\$&')));
    // The stale row keeps its place by price: it is still listed first.
    assert.match(html, new RegExp(`^<tr role="row" class="result-row is-unverified" data-entity="${freshTop}"`));
});

test('with every provider unverified, no row is "Menor costo" and the status names nobody (issue 82)', () => {
    const all = withStale(realData().map((e) => e.id));
    for (const type of ['debito', 'credito', 'qr']) {
        const html = fees.resultsHtml(all, type, 10000, true);
        assert.doesNotMatch(html, /Menor costo|is-best/, type);
        assert.equal((html.match(/Sin verificar desde el/g) || []).length, fees.ranking(all, type).length, type);
        assert.equal(fees.winnerText(all, type, 10000, true), '', type);
    }
});

test('nothing is marked when every provider is within 14 days', () => {
    const html = fees.resultsHtml(withStale([]), 'debito', 10000, true);
    assert.doesNotMatch(html, /Sin verificar|is-unverified/);
    assert.match(html, /Menor costo/);
});

test('payoutDays parses every term in data.json', () => {
    const data = realData();
    const terms = new Set();
    for (const entity of data) {
        for (const fee of entity.fees) terms.add(fee.term);
    }
    for (const term of terms) {
        assert.ok(Number.isFinite(fees.payoutDays(term)), term);
    }
});

test('termLabel and termCell cover every term in data.json', () => {
    const data = realData();
    for (const entity of data) {
        for (const fee of entity.fees) {
            assert.ok(fees.termLabel(fee.term).length > 0, fee.term);
            assert.ok(fees.termCell(fee.term).length > 0, fee.term);
        }
    }
});

test('results rows include a payout line separate from the rate', () => {
    const html = fees.resultsHtml(entities, 'debito', 10000, true);
    assert.match(html, /class="result-payout" data-l="Te acreditan">En\s1\sdía</);
    assert.match(html, /class="result-payout" data-l="Te acreditan">En\sel\smomento</);
    assert.doesNotMatch(html, /result-meta">[^<]*·[^<]*hs/);
});

test('home answer copy template (issue 104)', () => {
    const iso = '2026-01-15T12:00:00.000Z';
    const meta = (siteStale = false) => ({ datetime: iso, siteStale });
    const mk = (id, name, debitRate, debitTerm, opts = {}) => ({
        id,
        name,
        color: 'bg-x',
        lastUpdated: opts.lastUpdated ?? '2026-12-12T12:00:00Z',
        unverified: opts.unverified ?? '',
        ratesAreMaximum: opts.max ?? false,
        fees: opts.fees ?? [
            { concept: 'Débito', term: debitTerm, rate: debitRate },
            ...(opts.credit ? [{ concept: 'Crédito', term: debitTerm, rate: opts.credit }] : []),
        ],
    });

    const instantTie = [
        mk('a', 'Alfa', '2% + IVA', 'Inmediato', { credit: '4% + IVA' }),
        mk('b', 'Beta', '1% + IVA', 'Inmediato', { credit: '5% + IVA' }),
        mk('c', 'Gama', '3% + IVA', 'Inmediato', { credit: '6% + IVA' }),
        mk('slow', 'Lento', '0,5% + IVA', '24 hs hábiles', { credit: '2% + IVA' }),
    ];
    const nonTie = fees.homeCheapestAnswer(instantTie, meta());
    assert.match(nonTie, /^Al 15 de ene de 2026, la comisión publicada más baja es 0,5[\s\u00a0]%[\s\u00a0]\+[\s\u00a0]IVA en débito y 2[\s\u00a0]%[\s\u00a0]\+[\s\u00a0]IVA en crédito \(Lento\);/);
    assert.match(nonTie, /para cobrar en.el.momento, la más baja es Beta, 1.%.\+.IVA\.$/);

    const sameRate = [
        mk('slow', 'Lento', '0,5% + IVA', '24 hs hábiles'),
        mk('a', 'Alfa', '1% + IVA', 'Inmediato'),
        mk('b', 'Beta', '1% + IVA', 'Inmediato'),
        mk('c', 'Gama', '2% + IVA', 'Inmediato'),
    ];
    assert.match(fees.homeCheapestAnswer(sameRate, meta()), /las más bajas son Alfa y Beta:/);

    // Different winners per medium are each named; shared winners are named once.
    const split = [
        mk('a', 'Alfa', '1% + IVA', 'Inmediato', { credit: '5% + IVA' }),
        mk('b', 'Beta', '2% + IVA', 'Inmediato', { credit: '3% + IVA' }),
    ];
    assert.match(fees.homeCheapestAnswer(split, meta()), /en débito \(Alfa\) y 3[\s\u00a0]%[\s\u00a0]\+[\s\u00a0]IVA en crédito \(Beta\)/);

    const debitOnly = [mk('p', 'Solo', '1% + IVA', 'Inmediato')];
    const noCredit = fees.homeCheapestAnswer(debitOnly, meta());
    assert.match(noCredit, /la comisión publicada más baja es 1[\s\u00a0]%[\s\u00a0]\+[\s\u00a0]IVA en débito \(Solo\)\.$/);
    assert.doesNotMatch(noCredit, / en crédito/);

    const cheapInstant = [mk('x', 'Rápida', '1% + IVA', 'Inmediato')];
    assert.doesNotMatch(fees.homeCheapestAnswer(cheapInstant, meta()), /para cobrar/);

    const stalePrefix = fees.homeCheapestAnswer(instantTie, meta(true));
    assert.match(stalePrefix, /^Según la última lectura \(15 de ene de 2026\), la comisión publicada más baja es/);

    const aliases = [mk('bna', 'Payway (vía BNA)', '1% + IVA', 'Inmediato')];
    const aliasAnswer = fees.homeCheapestAnswer(aliases, meta());
    assert.match(aliasAnswer, /\(Payway\)/);
    assert.doesNotMatch(aliasAnswer, /vía BNA|\(Bis\)/);

    const staleCheap = [
        mk('old', 'Viejo', '0,5% + IVA', 'Inmediato', { unverified: 'Sin verificar', lastUpdated: '2020-01-01T00:00:00Z' }),
        mk('new', 'Nuevo', '0,8% + IVA', 'Inmediato'),
    ];
    assert.match(fees.homeCheapestAnswer(staleCheap, meta()), /\(Nuevo\)/);
    assert.doesNotMatch(fees.homeCheapestAnswer(staleCheap, meta()), /Viejo/);

    const checked = markStale(realData(), buildTime(realData()));
    const cobro = fees.rapidoDebitCobroMasRapidoWinners(checked);
    assert.ok(cobro.length);
    const html = fees.homeCheapestAnswer(checked, meta());
    assert.match(html, /para cobrar/);
    assert.ok(/la más baja es|las más bajas son/.test(html));
});

// Mercado Pago by province (issue 92). data.json is the source: the rows
// below are the published rates, read from both official pages.
const siteData = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const mpRow = (list, type) => fees.ranking(list, type).find((o) => o.entityId === 'mercadopago');

test('data.json has Mercado Pago rates for all 24 jurisdictions, and Buenos Aires equals the top-level fees (issue 92)', () => {
    const mp = siteData.find((e) => e.id === 'mercadopago');
    assert.equal(Object.keys(mp.ratesByProvince).length, 24);
    assert.deepEqual(mp.ratesByProvince[fees.DEFAULT_PROVINCE], mp.fees);
    assert.equal(fees.provinces(siteData).length, 24);
});

test('the default province ranks exactly like the stored fees (issue 92)', () => {
    for (const type of ['debito', 'credito', 'qr']) {
        const plain = fees.resultsHtml(siteData, type, 10000, true);
        const buenosAires = fees.resultsHtml(fees.withProvince(siteData, fees.DEFAULT_PROVINCE), type, 10000, true);
        assert.equal(buenosAires, plain, type);
    }
});

test('Córdoba shares Buenos Aires Point rates; Catamarca uses its own group (issue 92)', () => {
    const cordoba = fees.withProvince(siteData, 'Córdoba');
    assert.equal(mpRow(cordoba, 'debito').min, 3.14);
    assert.equal(mpRow(cordoba, 'credito').min, 4.4);
    assert.deepEqual([mpRow(cordoba, 'qr').min, mpRow(cordoba, 'qr').max], [0.8, 6.29]);

    const catamarca = fees.withProvince(siteData, 'Catamarca');
    assert.equal(mpRow(catamarca, 'debito').min, 3.07);
    assert.equal(mpRow(catamarca, 'credito').min, 4.3);
    assert.deepEqual([mpRow(catamarca, 'qr').min, mpRow(catamarca, 'qr').max], [0.8, 6.15]);
});

test('each Point group shows its published rate at $10.000 (issue 92)', () => {
    const published = {
        'Buenos Aires': [3.14, 6.29, 4.40], Catamarca: [3.07, 6.15, 4.30], Chaco: [2.94, 5.90, 4.13],
        'Ciudad de Buenos Aires': [2.99, 5.99, 4.19], 'La Rioja': [3.09, 6.18, 4.33],
        'Río Negro': [3.04, 6.09, 4.26], 'Santa Fe': [3.05, 6.12, 4.28]
    };
    for (const [province, [debit, creditNow, credit10]] of Object.entries(published)) {
        const list = fees.withProvince(siteData, province);
        const rows = fees.options(list, 'credito').filter((o) => o.entityId === 'mercadopago');
        assert.equal(mpRow(list, 'debito').min, debit, `${province} débito`);
        assert.deepEqual(rows.map((o) => o.min).sort((a, b) => a - b), [credit10, creditNow].sort((a, b) => a - b), `${province} crédito`);
        const html = fees.resultsHtml(list, 'debito', 10000, true);
        const keep = fees.money(10000 - 10000 * (debit / 100) * 1.21);
        assert.match(html, new RegExp(`data-entity="mercadopago"[\\s\\S]*?${keep.replace(/\$/g, '\\$').replace(/\./g, '\\.')}`), `${province} keeps ${keep}`);
    }
});

test('the Mercado Pago row holds the province picker; other rows do not (issue 92)', () => {
    const row = (html, id) => html.split('<tr ').find((tr) => tr.includes(`data-entity="${id}"`));
    const santaFe = fees.resultsHtml(fees.withProvince(siteData, 'Santa Fe'), 'credito', 10000, true);
    assert.match(row(santaFe, 'mercadopago'), /<label for="tu-provincia">Tu provincia:<\/label> <span class="province-inline"><select id="tu-provincia" name="provincia">/);
    assert.match(row(santaFe, 'mercadopago'), /<option value="Santa Fe" selected>Santa Fe<\/option>/);
    assert.doesNotMatch(row(santaFe, 'uala'), /province|tu-provincia/);
    assert.equal((santaFe.match(/id="tu-provincia"/g) || []).length, 1);
    const baires = row(fees.resultsHtml(siteData, 'debito', 10000, true), 'mercadopago');
    assert.match(baires, /<option value="Buenos Aires" selected>Provincia de Buenos Aires<\/option>/);
    assert.doesNotMatch(baires, /<select[^>]* disabled/, 'enabled unless asked');
    const caba = row(fees.resultsHtml(fees.withProvince(siteData, 'Ciudad de Buenos Aires'), 'debito', 10000, true), 'mercadopago');
    assert.match(caba, /<option value="Ciudad de Buenos Aires" selected>CABA<\/option>/);
    const off = row(fees.resultsHtml(siteData, 'debito', 10000, true, null, { provinceDisabled: true }), 'mercadopago');
    assert.match(off, /<select id="tu-provincia" name="provincia" disabled>/);
});

test('mercadoPagoProvinceAnnounce reads the Mercado Pago row (issue 92)', () => {
    const list = fees.withProvince(siteData, 'Santa Fe');
    const msg = fees.mercadoPagoProvinceAnnounce(list, 'debito', 10000, true, 'Santa Fe');
    assert.match(msg, /Mercado Pago, comisiones de Santa Fe: 3,05 %\s*\+\s*IVA, te quedan \$9\.631\./);
});

test('an unknown province falls back to the stored fees and keeps markStale flags (issue 92)', () => {
    const flagged = siteData.map((e) => (e.id === 'mercadopago' ? { ...e, unverified: 'Sin verificar desde el 1 de enero de 2026' } : e));
    const list = fees.withProvince(flagged, 'Atlántida');
    const mp = list.find((e) => e.id === 'mercadopago');
    assert.deepEqual(mp.fees, siteData.find((e) => e.id === 'mercadopago').fees);
    assert.equal(mp.province, fees.DEFAULT_PROVINCE);
    assert.ok(mp.unverified);
});

test('a province missing a row keeps the stored fees and says Buenos Aires (issue 92)', () => {
    const partial = siteData.map((e) => {
        if (e.id !== 'mercadopago') return e;
        return { ...e, ratesByProvince: { ...e.ratesByProvince, 'Santa Fe': e.ratesByProvince['Santa Fe'].slice(1) } };
    });
    const mp = fees.withProvince(partial, 'Santa Fe').find((e) => e.id === 'mercadopago');
    assert.equal(mp.province, fees.DEFAULT_PROVINCE);
    assert.deepEqual(mp.fees, siteData.find((e) => e.id === 'mercadopago').fees);
});

// ---------- Cuotas sin interés (issue 91) ----------

const cuotasEntities = [
    { id: 'exacto', name: 'Exacto', color: 'bg-a', cuotas: { url: 'https://e.com', term: '1 día hábil', plans: [
        { cuotas: 3, financing: 6.1, arancel: 2.7 }, { cuotas: 12, financing: 18.25, arancel: 3.2 }
    ] }, fees: [{ concept: 'Crédito', term: '8 días hábiles', rate: '1.8% + IVA' }] },
    { id: 'tope', name: 'Tope', color: 'bg-b', ratesAreMaximum: true, cuotas: { url: 'https://t.com', term: '2 días hábiles', plans: [
        { cuotas: 3, financing: 5 }
    ] }, fees: [{ concept: 'Crédito', term: '8 días hábiles', rate: '2% + IVA' }] },
    { id: 'mp', name: 'Regional', color: 'bg-c', cuotas: { url: 'https://m.com', plans: [
        { cuotas: 3, financing: 10.49 }, { cuotas: 12, financing: 32.29 }
    ] }, fees: [
        { concept: 'Point - Crédito', term: 'En el momento', rate: '6.29% + IVA' },
        { concept: 'Point - Crédito', term: '10 días', rate: '4.40% + IVA' }
    ], ratesByProvince: { 'Santa Fe': [
        { concept: 'Point - Crédito', term: 'En el momento', rate: '6% + IVA' },
        { concept: 'Point - Crédito', term: '10 días', rate: '4% + IVA' }
    ] } },
    { id: 'callado', name: 'Callado', color: 'bg-d', fees: [{ concept: 'Crédito', term: '1 día', rate: '1% + IVA' }] }
];
const cuotasRow = (html, id) => html.split('<tr ').find((tr) => tr.includes(`data-entity="${id}"`)) || '';
const spaces = (s) => s.replace(/\u00a0/g, ' ');

test('cuotas cost is the commission plus the financing, one row per provider (issue 91)', () => {
    const rows = fees.ranking(cuotasEntities, 'credito-3');
    assert.deepEqual(rows.map((o) => [o.entityId, o.min, o.term]), [
        ['tope', 7, '2 días hábiles'],
        ['exacto', 8.8, '1 día hábil'],
        ['mp', 14.89, '10 días']
    ]);
    assert.equal(Math.round(fees.calculate(rows[1], 10000, true).feeMin * 100) / 100, 1064.8);
    assert.equal(Math.round(fees.calculate(rows[1], 10000, false).feeMin * 100) / 100, 880);
});

test('a provider without that number of cuotas is not ranked and is named under the list (issue 91)', () => {
    assert.deepEqual(fees.ranking(cuotasEntities, 'credito-12').map((o) => o.entityId), ['exacto', 'mp']);
    assert.match(spaces(fees.asideText(cuotasEntities, 'credito-3')), /No publican? el costo de cuotas: Callado\./);
    assert.match(spaces(fees.asideText(cuotasEntities, 'credito-12')), /No publican? el costo de cuotas: Callado\. Sin costo publicado en 12 cuotas: Tope\./);
});

test('the cuotas note says who pays the interest and what is left out (issue 91)', () => {
    const text = fees.asideText(cuotasEntities, 'credito-3');
    assert.match(text, /Tu cliente no paga interés/);
    assert.match(text, /retenciones/);
});

// Tope's 3-cuotas financing, so its ceiling is 2 + financing.
const withTope = (financing) => cuotasEntities.map((e) => e.id === 'tope'
    ? { ...e, cuotas: { ...e.cuotas, plans: [{ cuotas: 3, financing }] } } : e);

test('a cuotas maximum equal to the cheapest exact rate shares "Menor costo"; one above it does not (issues 91, 185)', () => {
    assert.doesNotMatch(cuotasRow(fees.resultsHtml(withTope(6.9), 'credito-3', 10000, true, null), 'tope'), /result-tag/);
    // Ceiling 2 + 6,8 = 8,8: equal to the exact 8,8.
    const entities = withTope(6.8);
    const html = fees.resultsHtml(entities, 'credito-3', 10000, true, null);
    assert.match(cuotasRow(html, 'tope'), /result-tag">Menor costo</);
    assert.match(cuotasRow(html, 'exacto'), /result-tag">Menor costo</);
    assert.match(spaces(cuotasRow(html, 'tope')), /Hasta 8,8 % \+ IVA/);
    assert.match(spaces(cuotasRow(html, 'tope')), /Comisión hasta 2 % \+ costo financiero 6,8 %/);
    assert.match(spaces(fees.winnerText(entities, 'credito-3', 10000, true)), /^Crédito en 3 cuotas, menor costo: Exacto y Tope, te quedan como mínimo \$8\.935\.$/);
});

test('a "hasta" row below every exact rate gets "Tope más bajo", on screen and for screen readers (PR #117)', () => {
    // Tope's ceiling is 2 + 5 = 7 %, under Exacto's exact 8,8 %.
    const html = fees.resultsHtml(cuotasEntities, 'credito-3', 10000, true, null);
    assert.match(cuotasRow(html, 'tope'), /result-tag">Tope más bajo</);
    assert.doesNotMatch(html, /Menor costo/);
    assert.doesNotMatch(cuotasRow(html, 'exacto'), /result-tag/);
    assert.match(spaces(cuotasRow(html, 'tope')), /Hasta 7 % \+ IVA/);
    assert.equal((html.match(/result-tag/g) || []).length, 1);
    // The announcement names the same row, as a ceiling ("como mínimo").
    assert.match(spaces(fees.winnerText(cuotasEntities, 'credito-3', 10000, true)), /^Crédito en 3 cuotas, tope más bajo: Tope, te quedan como mínimo \$9\.153\.$/);
});

test('"Cobro más rápido" keeps the tag on exact rates only (PR #117)', (t) => {
    const before = global.document;
    global.document = { querySelector: () => ({ value: 'rapido' }), getElementById: () => null };
    t.after(() => { global.document = before; });
    const html = fees.resultsHtml(cuotasEntities, 'credito-3', 10000, true, null);
    assert.doesNotMatch(html, /result-tag">Menor costo/);
    assert.doesNotMatch(cuotasRow(html, 'tope'), /result-tag/);
});

// ---------- A cuotas offer with an end date (PR #117) ----------

const naveLike = { id: 'nave', name: 'Nave', color: 'bg-n', ratesAreMaximum: true, cuotas: {
    url: 'https://n.com', term: 'Hasta 7 días hábiles', validUntil: '2026-12-31', plans: [{ cuotas: 3, financing: 5.76 }]
}, fees: [{ concept: 'Crédito', term: 'Hasta 18 días hábiles', rate: '1.8% + IVA' }] };
const exactLike = cuotasEntities[0];

function at(t, iso) {
    fees.setNow(() => new Date(iso));
    t.after(() => fees.setNow());
}

test('a cuotas offer is listed through 23:59:59 ART of its last day and gone from 00:00 ART (PR #117)', (t) => {
    const list = () => fees.ranking([naveLike, exactLike], 'credito-3').map((o) => o.entityId);
    at(t, '2026-12-15T12:00:00-03:00');
    assert.deepEqual(list(), ['nave', 'exacto']);
    at(t, '2026-12-31T23:59:00-03:00');
    assert.deepEqual(list(), ['nave', 'exacto']);
    at(t, '2026-12-31T23:59:59.999-03:00');
    assert.deepEqual(list(), ['nave', 'exacto']);
    // The same instant in UTC: the ART day, not the UTC day, decides.
    at(t, '2027-01-01T02:59:59Z');
    assert.deepEqual(list(), ['nave', 'exacto']);
    at(t, '2027-01-01T00:00:00-03:00');
    assert.deepEqual(list(), ['exacto']);
    at(t, '2027-01-01T03:00:00Z');
    assert.deepEqual(list(), ['exacto']);
});

test('after the end date the ranking no longer puts the ended offer first or tags it (PR #117)', (t) => {
    at(t, '2026-12-31T23:59:59-03:00');
    let html = fees.resultsHtml([naveLike, exactLike], 'credito-3', 10000, true, null);
    assert.match(cuotasRow(html, 'nave'), /Tope más bajo/);
    assert.ok(html.indexOf('data-entity="nave"') < html.indexOf('data-entity="exacto"'));
    at(t, '2027-01-01T00:00:00-03:00');
    html = fees.resultsHtml([naveLike, exactLike], 'credito-3', 10000, true, null);
    assert.doesNotMatch(html, /data-entity="nave"/);
    assert.match(cuotasRow(html, 'exacto'), /Menor costo/);
    assert.match(spaces(fees.winnerText([naveLike, exactLike], 'credito-3', 10000, true)), /menor costo: Exacto,/);
    assert.match(spaces(fees.asideText([naveLike, exactLike], 'credito-3')), /Sin costo publicado en 3 cuotas: Nave\./);
});

test('an offer without validUntil never ends, and a malformed one is an error (PR #117)', (t) => {
    at(t, '2040-01-01T00:00:00-03:00');
    assert.deepEqual(fees.ranking(cuotasEntities, 'credito-3').map((o) => o.entityId), ['tope', 'exacto', 'mp']);
    const bad = { ...naveLike, cuotas: { ...naveLike.cuotas, validUntil: '31/12/2026' } };
    assert.throws(() => fees.ranking([bad], 'credito-3'), /validUntil/);
});

test('data.json stores Nave\'s end date and the real offer ends with 31/12/2026 (PR #117)', (t) => {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const galicia = data.find((e) => e.id === 'galicia');
    assert.equal(galicia.cuotas.validUntil, '2026-12-31');
    at(t, '2026-12-31T23:59:59-03:00');
    assert.ok(fees.ranking(data, 'credito-3').some((o) => o.entityId === 'galicia'));
    at(t, '2027-01-01T00:00:00-03:00');
    assert.ok(!fees.ranking(data, 'credito-3').some((o) => o.entityId === 'galicia'));
    assert.ok(fees.ranking(data, 'credito-3').length >= 3);
});

test('a cuotas row shows the total and its two parts, with and without IVA (issue 91)', () => {
    const on = spaces(cuotasRow(fees.resultsHtml(cuotasEntities, 'credito-3', 10000, true, null), 'exacto'));
    assert.match(on, /8,8 % \+ IVA/);
    assert.match(on, /Comisión 2,7 % \+ costo financiero 6,1 %/);
    assert.match(on, /\$8\.935/);
    const off = spaces(cuotasRow(fees.resultsHtml(cuotasEntities, 'credito-3', 10000, false, null), 'exacto'));
    assert.match(off, /8,8 % sin IVA/);
    assert.match(off, /\$9\.120/);
});

test('"costo financiero" and "hasta 7 días hábiles" never break across lines (PR #117)', () => {
    const html = fees.resultsHtml(cuotasEntities, 'credito-3', 10000, true, null);
    assert.match(cuotasRow(html, 'exacto'), /costo financiero 6,1 %/);
    // Only the short phrase is bound; the whole line stays free to wrap.
    assert.match(cuotasRow(html, 'exacto'), /Comisión 2,7 % \+ costo financiero/);
    const nave = [{ ...cuotasEntities[0], id: 'n', name: 'N', cuotas: { ...cuotasEntities[0].cuotas, term: 'Hasta 7 días hábiles' } }];
    assert.match(fees.resultsHtml(nave, 'credito-3', 10000, true, null), />Hasta 7 días hábiles/);
});

test('the cuotas commission follows the province (issue 91)', () => {
    const mp = fees.ranking(fees.withProvince(cuotasEntities, 'Santa Fe'), 'credito-3').find((o) => o.entityId === 'mp');
    assert.equal(mp.min, 14.49);
    assert.equal(mp.province, 'Santa Fe');
});

test('"Cobro más rápido" uses the cuotas payout term (issue 91)', (t) => {
    const before = global.document;
    global.document = {
        querySelector: () => ({ value: 'rapido' }),
        getElementById: () => null
    };
    t.after(() => { global.document = before; });
    assert.deepEqual(fees.ranking(cuotasEntities, 'credito-3').map((o) => [o.entityId, o.days, o.min]), [
        ['mp', 0, 16.78], ['exacto', 1, 8.8], ['tope', 2, 7]
    ]);
});

test('the results title names the number of cuotas (issue 91)', () => {
    assert.equal(fees.resultsTitle('credito-6', 10000, true), 'Te quedan de $10.000 con crédito en 6 cuotas sin interés');
});

test('every cuotas payout term in data.json parses, and each count ranks (issue 91)', (t) => {
    // Nave's offer is in the list until 31/12/2026: pin the clock inside it.
    fees.setNow(() => new Date('2026-12-15T12:00:00-03:00'));
    t.after(() => fees.setNow());
    const data = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    for (const n of fees.CUOTAS) {
        const rows = fees.options(data, `credito-${n}`);
        assert.ok(rows.length >= 3, `${n} cuotas: ${rows.length} rows`);
        for (const row of rows) assert.doesNotThrow(() => fees.payoutDays(row.term));
    }
});

test('cuotas are a way to pay with crédito, not a payment type (issue 91)', () => {
    assert.deepEqual(fees.PAYMENT_TYPES.map((t) => t.id), ['debito', 'credito', 'qr']);
    const spoken = spaces(fees.winnerText(withTope(6.8), 'credito-3', 10000, true));
    assert.match(spoken, /^Crédito en 3 cuotas, menor costo: Exacto y Tope, te quedan como mínimo \$8\.935\.$/);
    assert.match(fees.winnerText(cuotasEntities, 'credito', 10000, true), /^Menor costo: /);
});

test('every cap row shows "como mínimo" above its amount, and a screen reader hears it once (PR #117)', () => {
    const html = fees.resultsHtml(cuotasEntities, 'credito-3', 10000, true, null);
    const tope = cuotasRow(html, 'tope');
    assert.match(tope, /data-l="Te quedan"><span class="result-min">como mínimo<\/span> \$9\.153/);
    assert.doesNotMatch(tope, /aria-hidden="true">como mínimo/);
    // textContent reads once, in order, with single spaces.
    assert.equal(keepText(tope), 'como mínimo $9.153');
    // Exact rows show only the amount; the column header says "Te quedan".
    assert.doesNotMatch(cuotasRow(html, 'exacto'), /result-min|como mínimo/);
    assert.match(keepText(cuotasRow(html, 'exacto')), /^\$\d/);
    // With cuotas the total includes the financing, so the stacked label says "Costo".
    assert.match(tope, /class="result-rate" data-l="Costo"/);
    assert.match(fees.resultsHtml(cuotasEntities, 'credito', 10000, true), /class="result-rate" data-l="Comisión"/);
    // Plain tabs too: a ceiling row in the QR tab.
    const capped = [{ id: 'c', name: 'C', color: 'x', ratesAreMaximum: true, fees: [{ concept: 'QR', term: 'Inmediata', rate: '0.8% + IVA' }] }];
    assert.match(fees.resultsHtml(capped, 'qr', 10000, true), /<span class="result-min">como mínimo<\/span> /);
    // The stylesheet gives it 13 px.
    assert.match(fs.readFileSync(path.join(root, 'input.css'), 'utf8'), /\.result-min \{ display: block; font-size: var\(--text-meta\)/);
});

test('published ceilings read "Hasta" in every calculator tab (issues #117, #119)', () => {
    const mk = (concept) => [{ id: 'c', name: 'C', color: 'x', ratesAreMaximum: true, fees: [{ concept, term: 'Inmediata', rate: '2.8% + IVA' }] }];
    assert.match(spaces(fees.resultsHtml(mk('Crédito'), 'credito', 10000, true)), /<p class="result-meta"><span class="num">Hasta 2,8 % \+ IVA/);
    assert.match(spaces(fees.resultsHtml(mk('Crédito'), 'credito', 10000, true)), /<p class="result-meta"><span class="num">Hasta 2,8 % \+ IVA/);
    assert.match(spaces(fees.resultsHtml(mk('Débito'), 'debito', 10000, true)), /<p class="result-meta"><span class="num">Hasta 2,8 % \+ IVA/);
    assert.match(spaces(fees.resultsHtml(mk('QR'), 'qr', 10000, true)), /<p class="result-meta"><span class="num">Hasta 2,8 % \+ IVA/);
});

test('the province reads "Provincia de Buenos Aires" and the city "CABA", right after it', () => {
    assert.equal(fees.provinceLabel('Buenos Aires'), 'Provincia de Buenos Aires');
    assert.equal(fees.provinceLabel('Ciudad de Buenos Aires'), 'CABA');
    assert.equal(fees.provinceLabel('Santa Fe'), 'Santa Fe');
    const order = fees.provinces(siteData);
    assert.deepEqual(order.slice(0, 3), ['Buenos Aires', 'Ciudad de Buenos Aires', 'Catamarca']);
    const rest = order.slice(2).map(fees.provinceLabel);
    assert.deepEqual(rest, [...rest].sort((a, b) => a.localeCompare(b, 'es')), 'the rest is alphabetical by visible label');
    assert.equal(new Set(order).size, 24);
});

test('provinceSelectHtml lists every province, selects one and can start disabled', () => {
    const html = fees.provinceSelectHtml(siteData, 'Santa Fe', { ariaLabel: 'Tu provincia', disabled: true });
    assert.match(html, /^<span class="province-inline"><select id="tu-provincia" name="provincia" aria-label="Tu provincia" disabled>/);
    assert.equal((html.match(/<option /g) || []).length, 24);
    assert.equal((html.match(/ selected>/g) || []).length, 1);
    assert.match(html, /<option value="Santa Fe" selected>Santa Fe<\/option>/);
    const open = fees.provinceSelectHtml(siteData, 'Buenos Aires', { id: 'otra' });
    assert.match(open, /<select id="otra" name="provincia">/);
    assert.doesNotMatch(open, /disabled|aria-label/);
});
