'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { build, check, verifiedFooterHtml } = require('./build-pages');
const { renderPage } = require('./layout');
const { generateSitemap, pageLastmod, pageLastmodIso } = require('./sitemap');
const { PAGES, sitemapPages } = require('./page-registry');
const { pageUrl } = require('./site-urls');
const { toSitemapDate } = require('./sitemap');
const { inlineHashes } = require('./inline-hashes');

const root = path.join(__dirname, '..');
const headersText = fs.readFileSync(path.join(root, '_headers'), 'utf8');

function parseCsp(policy) {
    const directives = {};
    for (const part of policy.split(';')) {
        const [name, ...sources] = part.trim().split(/\s+/);
        if (name) directives[name.toLowerCase()] = sources;
    }
    return directives;
}

function unhashedInline(html, csp) {
    const d = parseCsp(csp);
    const governing = {
        script: d['script-src-elem'] ?? d['script-src'] ?? [],
        style: d['style-src-elem'] ?? d['style-src'] ?? [],
        handler: d['script-src-attr'] ?? d['script-src'] ?? [],
    };
    const missing = [];
    for (const h of inlineHashes(html)) {
        const group = h.kind === 'script' ? 'script' : h.kind === 'style' ? 'style' : h.kind.startsWith('on') ? 'handler' : null;
        if (group && !governing[group].includes(`'${h.hash}'`)) {
            missing.push({ kind: group, excerpt: h.text.trim().replace(/\s+/g, ' ').slice(0, 60) });
        }
    }
    return missing;
}

const cspPolicy = headersText.match(/Content-Security-Policy(?:-Report-Only)?: (.+)$/m)[1];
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
        verifiedHtml: verifiedFooterHtml(entities),
    };
    const htmlA = renderPage(fixture);
    const htmlB = renderPage(fixture);
    assert.equal(htmlA, htmlB);
});

test('check reports stale pages and sitemap against the files on disk', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-check-'));
    fs.copyFileSync(path.join(root, 'data.json'), path.join(tmp, 'data.json'));
    fs.copyFileSync(path.join(root, 'changelog.json'), path.join(tmp, 'changelog.json'));
    build({}, { write: true, root: tmp });
    assert.deepEqual(check({ root: tmp }), []);

    const page = path.join(tmp, 'cambios', 'index.html');
    const original = fs.readFileSync(page, 'utf8');
    fs.writeFileSync(page, `${original}\n`, 'utf8');
    assert.deepEqual(check({ root: tmp }), ['cambios/index.html']);

    fs.writeFileSync(page, original, 'utf8');
    fs.writeFileSync(path.join(tmp, 'sitemap.xml'), '<urlset/>', 'utf8');
    assert.deepEqual(check({ root: tmp }), ['sitemap.xml']);
});

test('build-pages --check exits 0 on the committed site', () => {
    const result = spawnSync(process.execPath, [path.join(root, 'scripts/build-pages.js'), '--check'], {
        cwd: root,
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /match the files on disk/);
});

test('build-pages --check exits 1 and names a stale file', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-check-cli-'));
    fs.copyFileSync(path.join(root, 'data.json'), path.join(tmp, 'data.json'));
    fs.copyFileSync(path.join(root, 'changelog.json'), path.join(tmp, 'changelog.json'));
    build({}, { write: true, root: tmp });
    fs.appendFileSync(path.join(tmp, 'cambios', 'index.html'), '\n', 'utf8');
    const result = spawnSync(process.execPath, [path.join(root, 'scripts/build-pages.js'), '--check', '--root', tmp], {
        cwd: root,
        encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /cambios\/index\.html/);
    assert.match(result.stderr, /Run: node scripts\/build-pages\.js/);
});

test('secondary pages use directory index.html paths for force-trailing-slash URLs', () => {
    const html = renderPage({
        slug: 'guia',
        title: 'Guía · cobrocontarjeta.com.ar',
        description: 'Guía de costos.',
        breadcrumbNames: ['Guía'],
        mainHtml: '        <section class="wrap section"><h1>Guía</h1></section>',
        verifiedHtml: verifiedFooterHtml(readData()),
    });
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/guia\/">/);
    assert.match(html, /"itemListElement"/);
    assert.doesNotMatch(html, /\/guia\/index\.html/);
});

test('the published /cambios/ page matches SEO sign-off and passes CSP', () => {
    const page = require('./page-registry').publishedPageDefs().find((p) => p.id === 'cambios');
    const entities = readData();
    const changelog = readChangelog();
    const html = require('./build-pages').buildPageHtml(page, { entities, changelog });
    assert.match(html, /<title>Registro de cambios en las comisiones por cobrar con tarjeta<\/title>/);
    assert.match(html, /<meta name="description" content="Mirá qué comisiones por cobrar con tarjeta cambiaron/);
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/cambios\/">/);
    assert.match(html, /href="\/cambios\/" aria-current="page"/);
    assert.match(html, /<section class="wrap section">\s*<div class="page-column">/);
    assert.doesNotMatch(html, /class="wrap section page-column"/);
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('secondary pages ship without ads and every inline block is hashed in _headers CSP', () => {
    const html = renderPage({
        slug: 'guia',
        title: 'Guía · cobrocontarjeta.com.ar',
        description: 'Guía de costos.',
        breadcrumbNames: ['Guía'],
        mainHtml: '        <section class="wrap section"><h1>Guía</h1></section>',
        verifiedHtml: verifiedFooterHtml(readData()),
    });
    assert.doesNotMatch(html, /adsbygoogle/);
    assert.doesNotMatch(html, /pagead2\.googlesyndication/);
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});