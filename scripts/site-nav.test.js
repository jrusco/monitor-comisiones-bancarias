'use strict';
// Static guards for the header menu and the grouped footer on all 9 pages (issue 183).
// The browser checks (56 px bar, 44 px targets, overflow, Escape) are in site-nav-browser.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { footerNavHtml } = require('./site-nav');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const PAGES = [
    { id: 'home', href: '/', file: 'index.html' },
    { id: 'guia', href: '/guia/', file: 'guia/index.html' },
    { id: 'cambios', href: '/cambios/', file: 'cambios/index.html' },
    { id: 'clover', href: '/clover/', file: 'clover/index.html', provider: true },
    { id: 'mercado-pago', href: '/mercado-pago/', file: 'mercado-pago/index.html', provider: true },
    { id: 'uala-bis', href: '/uala-bis/', file: 'uala-bis/index.html', provider: true },
    { id: 'getnet', href: '/getnet/', file: 'getnet/index.html', provider: true },
    { id: 'naranja-x', href: '/naranja-x/', file: 'naranja-x/index.html', provider: true },
    { id: 'payway', href: '/payway/', file: 'payway/index.html', provider: true },
];
const ALL_HREFS = PAGES.map((p) => p.href);
const PROVIDER_HREFS = PAGES.filter((p) => p.provider).map((p) => p.href);

const headerOf = (html) => html.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const footerOf = (html) => html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
const hrefs = (html) => [...html.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
const section = (html, open, close) => html.slice(html.indexOf(open), html.indexOf(close, html.indexOf(open)));
const currentHrefs = (html) => [...html.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map((m) => m[1]);

for (const page of PAGES) {
    test(`${page.id}: header carries the Menú drawer with all 9 links, and no date`, () => {
        const header = headerOf(read(page.file));
        const drawer = section(header, '<details class="site-menu">', '</details>');
        assert.match(drawer, /<summary class="nav-sum site-menu-sum">Menú/);
        assert.match(drawer, /id="nav-tools-label">Herramientas</);
        assert.match(drawer, /id="nav-prov-label">Proveedores</);
        assert.deepEqual(hrefs(drawer).sort(), [...ALL_HREFS].sort());
        // The date is in the home's sources strip and in the other pages' footer (issues 185, 187).
        assert.doesNotMatch(header, /Verificado|Verif\.|<time/);
        assert.deepEqual(hrefs(section(drawer, '<ul class="nav-providers">', '</ul>')).sort(), [...PROVIDER_HREFS].sort());
    });

    test(`${page.id}: desktop bar has the 3 tools and a Proveedores dropdown with 6 providers`, () => {
        const header = headerOf(read(page.file));
        const bar = section(header, '<nav class="site-nav"', '</nav>');
        assert.match(bar, /<details class="nav-drop">/);
        assert.match(bar, /Proveedores<span class="nav-caret"/);
        assert.deepEqual(hrefs(bar).sort(), [...ALL_HREFS].sort());
        assert.deepEqual(hrefs(section(bar, '<div class="nav-panel">', '</div>')).sort(), [...PROVIDER_HREFS].sort());
        // Short labels keep 768-1023 px on one row; the full label stays for screen readers.
        assert.match(bar, /<span class="sr-only">Guía de costos<\/span>/);
        assert.match(bar, /<span class="sr-only">Registro de cambios<\/span>/);
    });

    test(`${page.id}: aria-current marks this page once per menu, and is-section only on provider pages`, () => {
        const html = read(page.file);
        const header = headerOf(html);
        const drawer = section(header, '<details class="site-menu">', '</details>');
        const bar = section(header, '<nav class="site-nav"', '</nav>');
        assert.deepEqual(currentHrefs(drawer), [page.href]);
        assert.deepEqual(currentHrefs(bar), [page.href]);
        assert.deepEqual(currentHrefs(footerOf(html)), [page.href]);
        const sectionMarks = (bar.match(/<summary class="nav-sum is-section">/g) || []).length;
        assert.equal(sectionMarks, page.provider ? 1 : 0);
        assert.equal((bar.match(/<summary class="nav-sum"/g) || []).length, page.provider ? 0 : 1);
    });

    test(`${page.id}: footer has two labeled columns with all 9 links`, () => {
        const footer = footerOf(read(page.file));
        const nav = section(footer, '<nav class="footer-nav"', '</nav>');
        assert.match(nav, /<p class="footer-col-label">Herramientas<\/p><ul class="footer-nav-main">/);
        assert.match(nav, /<p class="footer-col-label">Proveedores<\/p><ul class="footer-nav-topics">/);
        assert.deepEqual(hrefs(nav).sort(), [...ALL_HREFS].sort());
    });

    test(`${page.id}: strict CSP holds in the header and footer, and site-menu.js loads deferred`, () => {
        const html = read(page.file);
        for (const part of [headerOf(html), footerOf(html)]) {
            assert.doesNotMatch(part, /<script/);
            assert.doesNotMatch(part, /\son[a-z]+=/);
            assert.doesNotMatch(part, /\sstyle=/);
        }
        // Scripts carry a content hash (asset-version.js).
        assert.match(html, /<script src="\/?scripts\/site-menu\.js\?v=[0-9a-f]{10}" defer><\/script>/, 'site-menu.js is loaded with defer');
    });
}

test('footerNavHtml keeps the footer link order: tools, then providers', () => {
    assert.deepEqual(hrefs(footerNavHtml({ currentId: 'home' })), ALL_HREFS);
});

test('site-menu.js is published, external, and only handles Escape and outside click', () => {
    assert.match(read('scripts/build-site.js'), /'scripts\/site-menu\.js'/);
    const js = read('scripts/site-menu.js');
    assert.match(js, /Escape/);
    assert.match(js, /addEventListener\('click'/);
    assert.match(js, /removeAttribute\('open'\)/);
});

test('the browser nav module keeps its name: scripts/site-nav.js stays the Node build module', () => {
    assert.match(read('scripts/site-nav.js'), /module\.exports/);
    assert.match(read('scripts/layout.js'), /require\('\.\/site-nav'\)/);
});

test('built CSS: menu and footer rules exist, no ch or 48rem caps, no shadows on the menus', () => {
    const css = read('tailwind.min.css');
    for (const rule of ['.site-menu', '.nav-drawer', '.nav-providers', '.nav-panel', '.footer-col-label']) {
        assert.ok(css.includes(rule), `missing ${rule}`);
    }
    assert.equal((css.match(/max-width:[0-9.]+ch/g) || []).length, 0);
    assert.equal((css.match(/max-width:48rem/g) || []).length, 0);
    const source = read('input.css');
    const navBlock = source.slice(source.indexOf('.nav-links {'), source.indexOf('.wordmark {'));
    assert.doesNotMatch(navBlock, /box-shadow/);
    assert.match(source, /\.site-header-inner \{[^}]*min-height: 3\.5rem/);
});

test('the open Menú dims the page on phones only, and the scrim is outside the header so a tap closes it', () => {
    const css = read('input.css');
    const phone = css.match(/@media \(max-width: 767px\) \{([\s\S]*?)\n\}/);
    assert.ok(phone, 'phone menu block missing');
    const block = phone[1];
    assert.match(block, /\.site-header:has\(\.site-menu\[open\]\) \{ z-index: 50; \}/);
    assert.match(block, /html:has\(\.site-menu\[open\]\), body:has\(\.site-menu\[open\]\) \{ overflow: hidden; \}/);
    const scrim = block.match(/main::before \{([^}]*)\}/);
    assert.ok(scrim, 'scrim rule missing');
    assert.match(scrim[1], /position: fixed; inset: 0; z-index: 40;/);
    assert.match(scrim[1], /rgba\(16, 32, 26, 0\.45\)/);
    assert.match(block, /body:has\(\.site-menu\[open\]\) main::before \{ opacity: 1; pointer-events: auto; cursor: pointer; \}/);
    assert.ok(50 > Number(scrim[1].match(/z-index: (\d+)/)[1]), 'the header is above the scrim');
    assert.equal((css.match(/main::before/g) || []).length, 2);
});

test('tap targets: every header and footer link and summary has a 44 px minimum height', () => {
    const css = read('input.css');
    assert.match(css, /\.nav-links a, \.nav-sum \{[^}]*min-height: var\(--size-target\)[^}]*min-width: var\(--size-target\)/);
    assert.match(css, /\.nav-drawer a \{[^}]*min-height: var\(--size-target\)/);
    assert.match(css, /\.nav-panel a \{[^}]*min-height: var\(--size-target\)/);
    assert.match(css, /\.footer-nav a \{[^}]*min-height: var\(--size-target\)/);
});
