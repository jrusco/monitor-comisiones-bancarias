const { test } = require('node:test');
const assert = require('node:assert/strict');
const { detectChanges } = require('./detect-changes');

test('two rows with the same concept and different terms are not a rate change', () => {
    const entities = [{
        id: 'mercadopago',
        name: 'Mercado Pago',
        fees: [
            { concept: 'Point - Crédito', term: 'En el momento', rate: '5.99% + IVA' },
            { concept: 'Point - Crédito', term: '10 días', rate: '4.19% + IVA' },
        ],
    }];
    const changes = detectChanges(entities, structuredClone(entities));
    assert.deepEqual(changes, [], 'Match fees on concept and term. Concept alone pairs "10 días" with "En el momento" and writes a false changelog entry.');
});

const mpWith = (rates) => [{
    id: 'mercadopago',
    name: 'Mercado Pago',
    fees: [{ concept: 'Point - Débito', term: 'En el momento', rate: '3.14% + IVA' }],
    ratesByProvince: rates,
}];

test('a province rate change is recorded with the province name (issue 92)', () => {
    const before = mpWith({
        'Buenos Aires': [{ concept: 'Point - Débito', term: 'En el momento', rate: '3.14% + IVA' }],
        'Santa Fe': [{ concept: 'Point - Débito', term: 'En el momento', rate: '3.05% + IVA' }],
    });
    const after = structuredClone(before);
    after[0].ratesByProvince['Santa Fe'][0].rate = '3.10% + IVA';
    const changes = detectChanges(before, after);
    assert.equal(changes.length, 1);
    assert.deepEqual(changes[0].changes, [
        { province: 'Santa Fe', concept: 'Point - Débito', field: 'rate', from: '3.05% + IVA', to: '3.10% + IVA' },
    ]);
});

test('a province term change shows the old row removed and the new one added (issue 92)', () => {
    const before = mpWith({ 'La Rioja': [{ concept: 'Point - Crédito', term: '10 días', rate: '4.33% + IVA' }] });
    const after = mpWith({ 'La Rioja': [{ concept: 'Point - Crédito', term: '14 días', rate: '4.33% + IVA' }] });
    const [entry] = detectChanges(before, after);
    assert.deepEqual(entry.changes, [
        { province: 'La Rioja', concept: 'Point - Crédito', field: 'fee', from: null, to: '4.33% + IVA (14 días)' },
        { province: 'La Rioja', concept: 'Point - Crédito', field: 'fee', from: '4.33% + IVA (10 días)', to: null },
    ]);
});

test('adding ratesByProvince writes one entry, not one per province (issue 92)', () => {
    const before = mpWith(undefined);
    const after = mpWith({ 'Buenos Aires': [], Chaco: [] });
    const [entry] = detectChanges(before, after);
    assert.deepEqual(entry.changes, [{ concept: 'Tasas por provincia', field: 'ratesByProvince', from: null, to: '2 jurisdicciones' }]);
});

test('unchanged province rates record nothing (issue 92)', () => {
    const data = mpWith({ 'Buenos Aires': [{ concept: 'QR', term: 'En el momento', rate: '0.80% - 6.29% + IVA (según medio)' }] });
    assert.deepEqual(detectChanges(data, structuredClone(data)), []);
});

test('a Buenos Aires change is recorded once, from the top-level fees (issue 92)', () => {
    const row = { concept: 'Point - Débito', term: 'En el momento', rate: '3.14% + IVA' };
    const before = mpWith({ 'Buenos Aires': [row] });
    const after = structuredClone(before);
    after[0].fees[0].rate = '3.20% + IVA';
    after[0].ratesByProvince['Buenos Aires'][0].rate = '3.20% + IVA';
    const [entry] = detectChanges(before, after);
    assert.deepEqual(entry.changes, [{ concept: 'Point - Débito', field: 'rate', from: '3.14% + IVA', to: '3.20% + IVA' }]);
});

test('a cuotas cost change is recorded with the number of cuotas (issue 91)', () => {
    const withCuotas = (financing, arancel) => [{ id: 'x', name: 'X', fees: [], cuotas: { url: 'u', plans: [{ cuotas: 3, financing, arancel }] } }];
    const [entry] = detectChanges(withCuotas(8, 2), withCuotas(9, 2.5));
    assert.deepEqual(entry.changes, [
        { concept: 'Crédito en 3 cuotas sin interés, costo financiero', field: 'financing', from: '8% + IVA', to: '9% + IVA' },
        { concept: 'Crédito en 3 cuotas sin interés, comisión', field: 'arancel', from: '2% + IVA', to: '2.5% + IVA' },
    ]);
    assert.deepEqual(detectChanges(withCuotas(8, 2), withCuotas(8, 2)), []);
});

test('adding or removing cuotas writes one entry (issue 91)', () => {
    const none = [{ id: 'x', name: 'X', fees: [] }];
    const some = [{ id: 'x', name: 'X', fees: [], cuotas: { url: 'u', plans: [{ cuotas: 3, financing: 8 }, { cuotas: 6, financing: 12 }] } }];
    assert.deepEqual(detectChanges(none, some)[0].changes, [{ concept: 'Crédito en cuotas sin interés', field: 'cuotas', from: null, to: '3, 6 cuotas' }]);
    assert.deepEqual(detectChanges(some, none)[0].changes, [{ concept: 'Crédito en cuotas sin interés', field: 'cuotas', from: '3, 6 cuotas', to: null }]);
});
