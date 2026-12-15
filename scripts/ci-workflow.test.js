'use strict';
// CI must run the browser tests, not skip them (issue 117).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ci = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');

test('ci.yml installs puppeteer-core without saving it, before the tests', () => {
    const install = ci.indexOf('npm install --no-save --no-package-lock puppeteer-core@');
    assert.ok(install > 0, 'puppeteer-core install step missing');
    assert.match(ci, /puppeteer-core@\d+\.\d+\.\d+\n/, 'pin an exact puppeteer-core version');
    assert.ok(install < ci.indexOf('node --test'), 'install before node --test');
});

test('ci.yml points the browser tests at the runner Chrome and makes a skip a failure', () => {
    assert.match(ci, /CHROME: \/usr\/bin\/google-chrome/);
    assert.match(ci, /REQUIRE_BROWSER_TESTS: '1'/);
});

test('the browser tests fail instead of skipping when CI requires them', () => {
    for (const file of ['page-width.test.js']) {
        const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
        assert.match(source, /REQUIRE_BROWSER_TESTS/, file);
    }
});
