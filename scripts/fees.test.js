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
    assert.match(text, /^Banco\u00a0Provincia también cobra con Clave DNI: 0,6\s%, sin IVA adicional publicado, acreditación inmediata\./);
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
    assert.equal(fees.winnerText(tie, 'qr', 10000, true), 'Menor costo: Banco\u00a0Provincia, te quedan $9.903.');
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
    const freshTop = fees.resultsHtml(fresh, 'debito', 10000, true).match(/<li class="result-row is-best"[^>]*data-entity="([^"]+)"/)[1];
    const html = fees.resultsHtml(withStale([freshTop]), 'debito', 10000, true);
    const row = html.match(new RegExp(`<li class="result-row[^"]*" data-entity="${freshTop}">[\\s\\S]*?</li>`))[0];
    assert.match(row, /class="result-row is-unverified"/);
    assert.match(row, /<p class="result-unverified">Sin verificar desde el \d{1,2}\sde\s[a-z]{3,4}\.?\sde\s\d{4}<\/p>/);
    assert.doesNotMatch(row, /Menor costo/);
    // The next fresh exact rate gets the tag instead.
    const best = html.match(/<li class="result-row is-best"[^>]*data-entity="([^"]+)"/);
    assert.ok(best, 'a fresh row is "Menor costo"');
    assert.notEqual(best[1], freshTop);
    const stale = withStale([freshTop]);
    const name = stale.find((e) => e.id === freshTop).name;
    assert.doesNotMatch(fees.winnerText(stale, 'debito', 10000, true), new RegExp(name.replace(/[()]/g, '\\$&')));
    // The stale row keeps its place by price: it is still listed first.
    assert.match(html, new RegExp(`^<li class="result-row is-unverified" data-entity="${freshTop}"`));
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
    assert.match(html, /class="result-payout">Acreditación/);
    assert.doesNotMatch(html, /result-meta">[^<]*·[^<]*hs/);
});

test('home cheapest answer: ties, stale skip, missing credit, fastest equals cheapest (issue 104)', () => {
    const mk = (id, name, rate, term, opts = {}) => ({
        id,
        name,
        color: 'bg-x',
        lastUpdated: opts.lastUpdated ?? '2026-12-12T12:00:00Z',
        unverified: opts.unverified ?? '',
        ratesAreMaximum: opts.max ?? false,
        fees: (opts.fees ?? [{ concept: 'Débito', term, rate }]).map((f) => ({ ...f })),
    });
    const fresh = '2026-12-12T12:00:00Z';
    const tied = [
        mk('a', 'Alfa', '0.8% + IVA', 'Inmediato'),
        mk('b', 'Beta', '0.8% + IVA', '24 hs hábiles'),
    ];
    const answer = fees.homeCheapestAnswer('12 de dic de 2026', tied);
    assert.match(answer, /Con débito, la comisión publicada más baja es 0,8[\s\u00a0]%[\s\u00a0]\+[\s\u00a0]IVA \(Alfa y Beta/);
    assert.doesNotMatch(answer, /acredita más rápido/);

    const staleCheap = [
        mk('old', 'Viejo', '0,5% + IVA', 'Inmediato', { unverified: 'Sin verificar', lastUpdated: '2020-01-01T00:00:00Z' }),
        mk('new', 'Nuevo', '0,8% + IVA', 'Inmediato', { lastUpdated: fresh }),
    ];
    assert.match(fees.homeCheapestAnswer('1 de ene de 2026', staleCheap), /Nuevo, acreditación/);
    assert.doesNotMatch(fees.homeCheapestAnswer('1 de ene de 2026', staleCheap), /Viejo/);

    const debitOnly = [mk('p', 'Solo', '1% + IVA', 'Inmediato', {
        fees: [{ concept: 'Débito', term: 'Inmediato', rate: '1% + IVA' }],
    })];
    const noCredit = fees.homeCheapestAnswer('1 de ene de 2026', debitOnly);
    assert.match(noCredit, /Con débito,/);
    assert.doesNotMatch(noCredit, /Con crédito,/);

    const sameFastCheap = [mk('x', 'Rápido y Barato', '1,2% + IVA', 'Inmediato')];
    const short = fees.homeCheapestAnswer('1 de ene de 2026', sameFastCheap);
    assert.doesNotMatch(short, /acredita más rápido/);
    assert.match(short, /Datos del 1 de ene de 2026\./);
});

test('home answer third sentence: instant tie, rate tie, drop when same as cheapest débito (issue 104)', () => {
    const mk = (id, name, rate, term, opts = {}) => ({
        id,
        name,
        color: 'bg-x',
        lastUpdated: '2026-12-12T12:00:00Z',
        fees: [{ concept: 'Débito', term, rate }],
        ...opts,
    });
    const instantTie = [
        mk('a', 'Alfa', '2% + IVA', 'Inmediato'),
        mk('b', 'Beta', '1% + IVA', 'Inmediato'),
        mk('c', 'Gama', '3% + IVA', 'Inmediato'),
        mk('slow', 'Lento', '0,5% + IVA', '24 hs hábiles'),
    ];
    const tieRates = fees.homeCheapestAnswer('1 de ene de 2026', instantTie);
    assert.match(tieRates, /Entre las que acreditan en.el.momento con débito, la más barata es Beta:/);
    assert.match(tieRates, /1\s%[\s\u00a0]\+[\s\u00a0]IVA/);
    assert.doesNotMatch(tieRates, /acredita más rápido con débito es/);

    const sameRate = [
        mk('slow', 'Lento', '0,5% + IVA', '24 hs hábiles'),
        mk('a', 'Alfa', '1% + IVA', 'Inmediato'),
        mk('b', 'Beta', '1% + IVA', 'Inmediato'),
        mk('c', 'Gama', '2% + IVA', 'Inmediato'),
    ];
    const both = fees.homeCheapestAnswer('1 de ene de 2026', sameRate);
    assert.match(both, /las más baratas son Alfa y Beta:/);
    assert.match(both, /Lento, acreditación/);

    const cheapInstant = [mk('x', 'Rápida', '1% + IVA', 'Inmediato')];
    assert.doesNotMatch(fees.homeCheapestAnswer('1 de ene de 2026', cheapInstant), /Entre las que acreditan|acredita más rápido/);

    const checked = markStale(realData(), buildTime(realData()));
    const third = fees.fastestDebitThirdSentence(checked);
    const cobro = fees.rapidoDebitCobroMasRapidoWinners(checked);
    assert.ok(third);
    assert.deepEqual(
        third.winners.map((o) => o.entityId).sort(),
        cobro.map((o) => o.entityId).sort(),
    );
});
