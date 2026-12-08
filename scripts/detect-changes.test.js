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
