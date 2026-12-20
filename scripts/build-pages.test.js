'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, updatedHeaderHtml } = require('./build-pages');
const { renderPage } = require('./layout');
const { generateSitemap, pageLastmod, pageLastmodIso } = require('./sitemap');
const { PAGES, sitemapPages } = require('./page-registry');
const { pageUrl } = require('./site-urls');
const { toSitemapDate } = require('./sitemap');

const root = path.join(__dirname, '..');
const readData = () => JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const readChangelog = () => JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));

test('committed sitemap.xml matches generateSitemap from data.json', () => {
    const entities = readData();
    const changelog = readChangelog();
    const committed = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.equal(committed, generateSitemap({ entities, changelog }));
});

test('the sitemap lists every published URL once with a trailing-slash loc', () => {
    const xml = generateSitemap({ entities: readData(), changelog: readChangelog() });
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const expected = sitemapPages().map((p) => pageUrl(p.slug));
    assert.deepEqual(locs, expected.sort());
    for (const loc of locs) {
        if (loc !== pageUrl('')) assert.match(loc, /\/$/);
    }
});

test('home lastmod is the newest entity verification in data.json', () => {
    const entities = readData();
    const changelog = readChangelog();
    const home = PAGES.find((p) => p.id === 'home');
    const lastmod = pageLastmod(home, { entities, changelog });
    assert.ok(lastmod);
    assert.equal(lastmod, toSitemapDate(pageLastmodIso(home, { entities, changelog })));
});

test('changing one provider lastUpdated touches only pages that show that provider', () => {
    const base = readData();
    const changelog = readChangelog();
    const home = PAGES.find((p) => p.id === 'home');
    const mpPage = PAGES.find((p) => p.id === 'mercado-pago');
    const ualaPage = PAGES.find((p) => p.id === 'uala-bis');

    const baseHome = pageLastmod(home, { entities: base, changelog });
    const baseMp = pageLastmod(mpPage, { entities: base, changelog });
    const baseUala = pageLastmod(ualaPage, { entities: base, changelog });

    const bumpedMp = base.map((e) => (e.id === 'mercadopago'
        ? { ...e, lastUpdated: '2030-06-15T12:00:00.000Z' }
        : e));

    assert.notEqual(pageLastmod(mpPage, { entities: bumpedMp, changelog }), baseMp);
    assert.notEqual(pageLastmod(home, { entities: bumpedMp, changelog }), baseHome);
    assert.equal(pageLastmod(ualaPage, { entities: bumpedMp, changelog }), baseUala);

    const bumpedUala = base.map((e) => (e.id === 'uala'
        ? { ...e, lastUpdated: '2030-01-10T08:00:00.000Z' }
        : e));

    assert.notEqual(pageLastmod(ualaPage, { entities: bumpedUala, changelog }), baseUala);
    assert.equal(pageLastmod(mpPage, { entities: bumpedUala, changelog }), baseMp);
});

test('build-pages output is deterministic', () => {
    const entities = readData();
    const changelog = readChangelog();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
    const a = build({ entities, changelog }, { write: true, root: tmp });
    const b = build({ entities, changelog }, { write: true, root: tmp });
    assert.equal(a.sitemapXml, b.sitemapXml);
    const fixture = {
        slug: 'mercado-pago',
        title: 'Fixture · cobrocontarjeta.com.ar',
        description: 'Página de prueba del generador.',
        breadcrumbNames: ['Mercado Pago'],
        mainHtml: '        <section class="wrap section"><h1>Fixture</h1></section>',
        updatedHtml: updatedHeaderHtml(entities),
    };
    const htmlA = renderPage(fixture);
    const htmlB = renderPage(fixture);
    assert.equal(htmlA, htmlB);
});

test('secondary pages use directory index.html paths for force-trailing-slash URLs', () => {
    const html = renderPage({
        slug: 'guia',
        title: 'Guía · cobrocontarjeta.com.ar',
        description: 'Guía de costos.',
        breadcrumbNames: ['Guía'],
        mainHtml: '        <section class="wrap section"><h1>Guía</h1></section>',
        updatedHtml: updatedHeaderHtml(readData()),
    });
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/guia\/">/);
    assert.match(html, /"itemListElement"/);
    assert.doesNotMatch(html, /\/guia\/index\.html/);
});