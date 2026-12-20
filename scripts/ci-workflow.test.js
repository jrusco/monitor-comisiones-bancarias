'use strict';
// CI must run the browser tests, not skip them (PR #117).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const ci = fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const puppeteerPin = pkg.devDependencies['puppeteer-core'];

test('ci.yml installs npm deps from the lockfile before the tests', () => {
    const install = ci.indexOf('npm ci --ignore-scripts');
    assert.ok(install > 0, 'npm ci --ignore-scripts step missing');
    assert.ok(install < ci.indexOf('node --test'), 'install before node --test');
    assert.doesNotMatch(ci, /--no-package-lock/, 'install from package-lock.json');
    assert.doesNotMatch(ci, /npm install/, 'use npm ci, not ad-hoc npm install');
});

test('package.json pins puppeteer-core to the version CI expects', () => {
    assert.match(puppeteerPin, /^\d+\.\d+\.\d+$/, 'exact semver pin');
});

test('ci.yml uses Node 24 for puppeteer-core engine requirements', () => {
    assert.match(ci, /node-version: '24'/);
});

test('ci.yml checks committed tailwind.min.css against a fresh build', () => {
    assert.match(ci, /committed="\$\(mktemp\)"/);
    assert.match(ci, /build:css/);
    assert.match(ci, /cmp -s tailwind\.min\.css "\$committed"/);
    assert.match(ci, /exit 1/);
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