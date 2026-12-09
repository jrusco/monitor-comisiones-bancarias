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
    assert.equal(summary.recent, 1);
    assert.equal(summary.total, 2);
    assert.equal(summary.fresh, false);
    assert.match(summary.text, /1 de 2/);
    assert.match(summary.text, /^Verificado el:/);
    assert.doesNotMatch(summary.text, /Verificado desde/);
    assert.doesNotMatch(summary.datetime, /^2026-12-06/);
});
