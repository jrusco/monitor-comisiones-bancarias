'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildPageHtml } = require('./build-pages');
const { publishedPageDefs } = require('./page-registry');
const fees = require('./fees/index.js');
const { TITLE, DESCRIPTION, EMPTY, renderBody, changeLine, pesoImpact, weekLabel } = require('./pages/cambios');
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

const sameDay = (entities) => entities.map((e) => ({ ...e, lastUpdated: '2026-12-20T08:51:53Z' }));

test('cambios shows one verification line when every provider shares a date', () => {
    const html = renderBody({ entities: sameDay(readData()), changelog: readChangelog() });
    assert.match(html, /Todos los proveedores se verificaron el 20 de dic de 2026\./);
    assert.doesNotMatch(html, /Verificado el/);
    assert.doesNotMatch(html, /Ver la última verificación/);
});

test('cambios falls back to a closed 2-column drawer when dates differ', () => {
    const entities = readData().map((e, i) => (i === 0 ? { ...e, lastUpdated: '2026-12-01T08:00:00Z' } : { ...e, lastUpdated: '2026-12-20T08:00:00Z' }));
    const html = renderBody({ entities, changelog: readChangelog() });
    assert.match(html, new RegExp(`<details class="faq-item topic-drawer"><summary>Ver la última verificación de cada proveedor \\(${entities.length}\\)</summary>`));
    assert.equal((html.match(/Verificado el/g) || []).length, entities.length);
    assert.doesNotMatch(html, /Todos los proveedores se verificaron/);
});

test('cambios groups by week: newest open, older weeks in closed drawers', () => {
    const html = renderBody({ entities: readData(), changelog: readChangelog() });
    assert.match(html, /<h3 class="changelog-week">Semana del 14 al 20 de dic de 2026 \(8 cambios\)<\/h3>/);
    assert.equal((html.match(/<details class="faq-item topic-drawer"><summary>Semana del /g) || []).length, 4);
    assert.doesNotMatch(html, /<details[^>]*\bopen\b/);
    assert.equal((html.match(/<li class="changelog-entry">/g) || []).length, 35);
    assert.match(html, /Última actualización del registro: 15 de dic de 2026 \(8 cambios en la última semana\)\./);
    for (const bad of ['de — a', 'Posnet', 'Ualá (Bis)']) assert.ok(!html.includes(bad), bad);
    assert.doesNotMatch(html, /<p class="changelog-(head|change|detected)/);
});

test('cambios lead names the single change when the newest week has one', () => {
    const html = renderBody({
        entities: readData(),
        changelog: [{ date: '2026-12-02T10:00:00-03:00', entity: 'mercadopago', entityName: 'Mercado Pago', changes: [{ field: 'rate', concept: 'Point - Débito', from: '3.25% + IVA', to: '3.14% + IVA' }] }],
    });
    assert.match(html, /Último cambio detectado el 2 de dic de 2026: Mercado Pago \(de 3,25 % \+ IVA a 3,14 % \+ IVA\)\./);
    assert.match(html, /\(1 cambio\)/);
});

test('week label handles single month, cross month and singular', () => {
    assert.equal(weekLabel(Date.UTC(2026, 11, 14), 8), 'Semana del 14 al 20 de dic de 2026 (8 cambios)');
    assert.equal(weekLabel(Date.UTC(2026, 10, 30), 4), 'Semana del 30 de nov al 6 de dic de 2026 (4 cambios)');
    assert.equal(weekLabel(Date.UTC(2026, 0, 26), 1), 'Semana del 26 de ene al 1 de feb de 2026 (1 cambio)');
});

test('peso impact: rate up, rate down, equal totals and ranges', () => {
    const rate = (from, to) => pesoImpact({ field: 'rate', from, to });
    assert.equal(rate('0.8% + IVA', '1.0% + IVA'), 'Sobre $100.000: de $968 a $1.210 (IVA incluido).');
    assert.equal(rate('3.25% + IVA', '3.14% + IVA'), 'Sobre $100.000: de $3.933 a $3.799 (IVA incluido).');
    assert.equal(rate('0.6% + IVA', '0.6%'), 'Sobre $100.000: de $726 a $600 (IVA incluido).');
    assert.equal(rate('3%', '2%'), 'Sobre $100.000: de $3.000 a $2.000.');
    assert.equal(rate('1.8% (Regulado)', '1.8% + IVA'), null);
    assert.equal(rate('1.8% + IVA', '1.8% + IVA'), null);
    assert.equal(rate('0.8% - 5.99% (según medio)', '1.0% + IVA'), null);
    assert.equal(rate('1.0% + IVA', '0.80% - 6.29% + IVA'), null);
    assert.equal(rate('Bonificado', '1.0% + IVA'), null);
    assert.equal(pesoImpact({ field: 'cuotas', from: '2%', to: '3%' }), null);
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
    assert.match(html, /Semana del /);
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