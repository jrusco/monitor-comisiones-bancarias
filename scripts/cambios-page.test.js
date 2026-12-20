'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildPageHtml } = require('./build-pages');
const { publishedPageDefs } = require('./page-registry');
const fees = require('./fees/index.js');
const { TITLE, DESCRIPTION, EMPTY, renderBody, changeLine } = require('./pages/cambios');
const { PUBLISHED, build: buildSite } = require('./build-site');

const root = path.join(__dirname, '..');
const readData = () => JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const readChangelog = () => JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));

test('cambios SEO title and description match sign-off', () => {
    const page = publishedPageDefs().find((p) => p.id === 'cambios');
    const meta = page.pageMeta({ entities: readData(), changelog: readChangelog() });
    assert.equal(meta.title, TITLE);
    assert.equal(meta.description, DESCRIPTION);
});

test('cambios page shows every provider verification date', () => {
    const entities = readData();
    const html = renderBody({ entities, changelog: readChangelog() });
    for (const entity of entities) {
        const name = fees.displayName(entity.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        assert.match(html, new RegExp(name));
    }
    assert.equal((html.match(/Verificado el/g) || []).length, entities.length);
});

test('cambios empty state when the log has no rows', () => {
    const html = renderBody({ entities: readData(), changelog: [] });
    assert.match(html, new RegExp(EMPTY));
    assert.doesNotMatch(html, /changelog-entry/);
});

test('change lines label detection and de X a Y for rates', () => {
    const line = changeLine({ field: 'rate', from: '3.25% + IVA', to: '3.14% + IVA', concept: 'Point - Débito' });
    assert.equal(line.text, 'de 3,25 % + IVA a 3,14 % + IVA');
});

test('built cambios HTML ships without ads and WebPage JSON-LD', () => {
    const page = publishedPageDefs().find((p) => p.id === 'cambios');
    const html = buildPageHtml(page, { entities: readData(), changelog: readChangelog() });
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /Detectado el /);
    assert.doesNotMatch(html, /adsbygoogle/);
    assert.doesNotMatch(html, /FAQPage/);
});

test('changelog.json is not published on the static site', () => {
    const out = fs.mkdtempSync(path.join(require('os').tmpdir(), 'site-changelog-'));
    const files = buildSite(out);
    assert.ok(!files.includes('changelog.json'));
    assert.ok(files.includes('cambios/index.html'));
    assert.ok(PUBLISHED.includes('cambios/index.html'));
});