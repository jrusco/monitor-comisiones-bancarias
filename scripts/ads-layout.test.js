'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const units = html.match(/<ins class="adsbygoogle[^>]*>/g) || [];

test('each ad unit has its own sized class and the page defines it (issue 67)', () => {
    assert.strictEqual(units.length, 2);
    for (const name of ['adslot_hero', 'adslot_footer']) {
        assert.strictEqual(units.filter((u) => u.includes(name)).length, 1, `${name} on one unit`);
        assert.match(html, new RegExp(`\\.${name}[^{]*\\{[^}]*height: 100px`), `${name} has a phone height`);
    }
});

test('ad units leave out the format and full-width attributes that resize them to a square', () => {
    for (const u of units) {
        assert.doesNotMatch(u, /data-ad-format/);
        assert.doesNotMatch(u, /data-full-width-responsive/);
    }
});
