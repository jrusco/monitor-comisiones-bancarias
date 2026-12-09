const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verificationSummary } = require('./verification-date');

test('the site badge uses the oldest verification, not the newest', () => {
    const now = Date.parse('2026-12-08T00:00:00Z');
    const summary = verificationSummary([
        { id: 'bna', lastUpdated: '2026-02-14T12:00:00Z' },
        { id: 'bapro', lastUpdated: '2026-12-06T11:08:12Z' },
    ], now);

    assert.equal(summary.datetime, '2026-02-14T12:00:00.000Z');
    assert.equal(summary.text, 'Verificado el: 14/02/26');
    assert.equal(summary.fresh, false);
    assert.doesNotMatch(summary.text, /al día/);
    assert.doesNotMatch(summary.datetime, /^2026-12-06/);
});

test('the badge uses DD/MM/YY when all entities are current', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    const summary = verificationSummary([
        { id: 'a', lastUpdated: '2026-12-06T11:08:12Z' },
        { id: 'b', lastUpdated: '2026-12-08T10:00:00Z' },
    ], now);

    assert.equal(summary.text, 'Verificado el: 06/12/26');
    assert.equal(summary.fresh, true);
});