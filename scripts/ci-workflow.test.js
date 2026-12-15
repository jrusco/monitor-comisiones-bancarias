'use strict';
// CI must run the browser tests, not skip them (PR #117).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ci = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');

test('ci.yml installs puppeteer-core without saving it, before the tests', () => {
    const install = ci.indexOf('--no-save --no-package-lock --ignore-scripts puppeteer-core@');
    assert.ok(install > 0, 'puppeteer-core install step missing');
    assert.match(ci, /puppeteer-core@\d+\.\d+\.\d+\n/, 'pin an exact puppeteer-core version');
    assert.match(ci, /npm install [^\n]*--ignore-scripts[^\n]*puppeteer-core@/, 'no install scripts run');
    assert.match(ci, /npm install [^\n]*--no-package-lock/, 'no lockfile noise');
    assert.ok(install < ci.indexOf('node --test'), 'install before node --test');
});

test('ci.yml points the browser tests at the runner Chrome and makes a skip a failure', () => {
    assert.match(ci, /CHROME: \/usr\/bin\/google-chrome/);
    assert.match(ci, /REQUIRE_BROWSER_TESTS: '1'/);
});

test('ci.yml logs the Chrome version before the tests and grants read-only token permissions', () => {
    const logged = ci.indexOf('google-chrome --version');
    assert.ok(logged > 0, 'google-chrome --version step missing');
    assert.ok(logged < ci.indexOf('node --test'), 'log the version before node --test');
    assert.match(ci, /^permissions:\n  contents: read\n/m, 'top-level permissions: contents: read');
});

test('the browser tests fail instead of skipping when CI requires them', () => {
    for (const file of ['page-width.test.js', 'faq-scroll.test.js']) {
        const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
        assert.match(source, /REQUIRE_BROWSER_TESTS/, file);
    }
});
