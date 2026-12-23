'use strict';
// Browser checks for the header menu and footer grid on all 9 pages (issue 183).
// Runs where puppeteer-core and Chrome exist (set CHROME), like layout-width.test.js.
// With REQUIRE_BROWSER_TESTS=1 (CI) it fails instead of skipping when they are missing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');

let puppeteer;
try {
    puppeteer = require('puppeteer-core');
} catch {
    puppeteer = null;
}

const root = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const WIDTHS = [320, 360, 390, 768, 1024, 1440];
const ROUTES = ['/', '/guia/', '/cambios/', '/clover/', '/mercado-pago/', '/uala-bis/', '/getnet/', '/naranja-x/', '/payway/'];
const PROVIDER_ROUTES = ROUTES.slice(3);

function staticServer() {
    const types = {
        '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
        '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
    };
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        let file = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
        if (file.endsWith('/')) file += 'index.html';
        const full = path.join(root, file);
        if (file.includes('..') || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404);
            res.end();
            return;
        }
        res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'text/html' });
        res.end(fs.readFileSync(full));
    });
}

async function withBrowser(t, fn, { javaScriptEnabled = true } = {}) {
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is required in CI');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}`);
        t.skip('Chrome missing');
        return;
    }
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] });
    try {
        const open = async (route, width) => {
            const page = await browser.newPage();
            await page.setJavaScriptEnabled(javaScriptEnabled);
            await page.setRequestInterception(true);
            page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
            await page.setViewport({ width, height: 844, deviceScaleFactor: 1 });
            await page.goto(`${origin}${route}`, { waitUntil: 'networkidle0', timeout: 120000 });
            await page.evaluate(() => document.fonts.ready);
            return page;
        };
        await fn({ open });
    } finally {
        await browser.close();
        server.close();
    }
}

const headerHeight = (page) => page.evaluate(() => document.querySelector('.site-header').getBoundingClientRect().height);

test('closed header is 56 px at 390 and 1440 px (home: 64 px from 768 px, issue 185) on all 9 pages, with no overflow at every width', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            for (const width of WIDTHS) {
                const page = await open(route, width);
                const { h, overflow } = await page.evaluate(() => ({
                    h: document.querySelector('.site-header').getBoundingClientRect().height,
                    overflow: document.documentElement.scrollWidth - window.innerWidth,
                }));
                // The header has a 1 px bottom border in some layouts; 56 px is the content bar.
                const bar = await page.evaluate(() => document.querySelector('.site-header-inner').getBoundingClientRect().height);
                const want = route === '/' && width >= 768 ? 64 : 56;
                if (width === 390 || width === 1440) assert.equal(bar, want, `${route} bar at ${width}px`);
                assert.ok(h >= want && h <= want + 1, `${route} header ${h}px at ${width}px`);
                assert.equal(overflow, 0, `${route} overflows by ${overflow}px at ${width}px (menus closed)`);
                await page.close();
            }
        }
    });
});

test('menus open: no overflow, no fold shift, at every width on all 9 pages', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            for (const width of WIDTHS) {
                const page = await open(route, width);
                const before = await headerHeight(page);
                const visibleSummaries = await page.$$eval('.site-header summary', (els) =>
                    els.filter((el) => el.getBoundingClientRect().width > 0).length);
                assert.equal(visibleSummaries, 1, `${route} at ${width}px shows one menu toggle`);
                await page.evaluate(() => {
                    for (const d of document.querySelectorAll('.site-header details')) d.open = true;
                });
                const { overflow, after, docHeight } = await page.evaluate(() => ({
                    overflow: document.documentElement.scrollWidth - window.innerWidth,
                    after: document.querySelector('.site-header').getBoundingClientRect().height,
                    docHeight: document.documentElement.scrollHeight,
                }));
                assert.equal(overflow, 0, `${route} overflows by ${overflow}px at ${width}px (menus open)`);
                assert.equal(after, before, `${route} header grows when a menu opens at ${width}px (should float)`);
                assert.ok(docHeight > 0);
                await page.close();
            }
        }
    });
});

test('Menú drawer at 390 px: grouped links, 2-column providers, date (not on the home), every target is at least 44x44 px', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            const page = await open(route, 390);
            await page.click('.site-menu > summary');
            const info = await page.evaluate(() => {
                const rect = (el) => el.getBoundingClientRect();
                const links = [...document.querySelectorAll('.nav-drawer a')];
                const providers = [...document.querySelectorAll('.nav-providers a')].map((a) => Math.round(rect(a).left));
                const summary = rect(document.querySelector('.site-menu > summary'));
                const drawer = rect(document.querySelector('.nav-drawer'));
                return {
                    count: links.length,
                    small: links.filter((a) => rect(a).height < 44 || rect(a).width < 44).map((a) => a.textContent),
                    columns: new Set(providers).size,
                    summarySmall: summary.height < 44 || summary.width < 44,
                    meta: document.querySelector('.nav-meta time') ? document.querySelector('.nav-meta').textContent : '',
                    drawerTop: Math.round(drawer.top),
                    headerBottom: Math.round(rect(document.querySelector('.site-header')).bottom),
                    drawerWidth: Math.round(drawer.width),
                };
            });
            assert.equal(info.count, 9, `${route} drawer links`);
            assert.deepEqual(info.small, [], `${route} drawer links under 44x44`);
            assert.equal(info.columns, 2, `${route} providers use 2 columns`);
            assert.equal(info.summarySmall, false, `${route} Menú toggle is at least 44x44`);
            if (route === '/') assert.equal(info.meta, '', 'the home date is in the sources strip');
            else assert.match(info.meta, /^Verificado el /);
            assert.ok(Math.abs(info.drawerTop - info.headerBottom) <= 1, `${route} drawer sits under the header`);
            assert.equal(info.drawerWidth, 390);
            await page.close();
        }
    });
});

test('desktop at 1440 px: Proveedores dropdown opens 6 providers; summary is the section marker on provider pages', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            const page = await open(route, 1440);
            const info = await page.evaluate(() => {
                const summary = document.querySelector('.nav-drop > summary');
                const rect = summary.getBoundingClientRect();
                return {
                    section: summary.classList.contains('is-section'),
                    small: rect.height < 44 || rect.width < 44,
                    current: [...document.querySelectorAll('.site-nav a[aria-current="page"]')].map((a) => a.getAttribute('href')),
                };
            });
            assert.equal(info.section, PROVIDER_ROUTES.includes(route), `${route} is-section`);
            assert.equal(info.small, false, `${route} Proveedores summary size`);
            assert.deepEqual(info.current, [route]);
            await page.click('.nav-drop > summary');
            const panel = await page.evaluate(() => {
                const links = [...document.querySelectorAll('.nav-panel a')];
                const small = links.filter((a) => a.getBoundingClientRect().height < 44).length;
                const panelRect = document.querySelector('.nav-panel').getBoundingClientRect();
                return { count: links.length, small, inside: panelRect.right <= window.innerWidth && panelRect.left >= 0 };
            });
            assert.equal(panel.count, 6);
            assert.equal(panel.small, 0);
            assert.ok(panel.inside, `${route} panel stays in the viewport`);
            await page.close();
        }
    });
});

test('768 px: one row, short labels, header links are at least 44 px tall', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            const page = await open(route, 768);
            const info = await page.evaluate(() => {
                const tops = [...document.querySelectorAll('.site-header-inner > *')]
                    .filter((el) => el.getBoundingClientRect().width > 0)
                    .map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2));
                const links = [...document.querySelectorAll('.site-nav a, .nav-drop > summary')];
                return {
                    centered: Math.max(...tops) - Math.min(...tops),
                    small: links.filter((a) => a.getBoundingClientRect().height < 44).length,
                };
            });
            assert.ok(info.centered <= 2, `${route} header wraps at 768px`);
            assert.equal(info.small, 0);
            await page.close();
        }
    });
});

test('footer at 390 px is a 2-column grid with all 9 links, each at least 44 px tall', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            const page = await open(route, 390);
            const info = await page.evaluate(() => {
                const cols = [...document.querySelectorAll('.footer-nav > div')].map((d) => Math.round(d.getBoundingClientRect().left));
                const links = [...document.querySelectorAll('.footer-nav a')];
                return {
                    cols: new Set(cols).size,
                    count: links.length,
                    small: links.filter((a) => a.getBoundingClientRect().height < 44).length,
                    labels: [...document.querySelectorAll('.footer-col-label')].map((p) => p.textContent),
                    labelsVisible: [...document.querySelectorAll('.footer-col-label')].every((p) => getComputedStyle(p).display !== 'none'),
                    height: Math.round(document.querySelector('.footer-nav').getBoundingClientRect().height),
                };
            });
            assert.equal(info.cols, 2);
            assert.equal(info.count, 9);
            assert.equal(info.small, 0);
            assert.deepEqual(info.labels, ['Herramientas', 'Proveedores']);
            assert.ok(info.labelsVisible);
            assert.ok(info.height <= 320, `${route} footer link block is ${info.height}px`);
            await page.close();
        }
    });
});

test('footer labels are hidden at 1024 px and the links stay in one flow', async (t) => {
    await withBrowser(t, async ({ open }) => {
        const page = await open('/', 1024);
        const hidden = await page.evaluate(() => [...document.querySelectorAll('.footer-col-label')].every((p) => getComputedStyle(p).display === 'none'));
        assert.ok(hidden);
        await page.close();
    });
});

test('Escape and an outside click close the open menu (site-menu.js)', async (t) => {
    await withBrowser(t, async ({ open }) => {
        const mobile = await open('/clover/', 390);
        await mobile.click('.site-menu > summary');
        assert.equal(await mobile.$eval('.site-menu', (d) => d.open), true);
        await mobile.keyboard.press('Escape');
        assert.equal(await mobile.$eval('.site-menu', (d) => d.open), false, 'Escape closes the Menú');
        assert.equal(await mobile.evaluate(() => document.activeElement.matches('.site-menu > summary')), true, 'focus returns to the toggle');
        await mobile.click('.site-menu > summary');
        await mobile.mouse.click(20, 800);
        assert.equal(await mobile.$eval('.site-menu', (d) => d.open), false, 'an outside click closes the Menú');
        await mobile.close();

        const desktop = await open('/', 1440);
        await desktop.click('.nav-drop > summary');
        assert.equal(await desktop.$eval('.nav-drop', (d) => d.open), true);
        await desktop.keyboard.press('Escape');
        assert.equal(await desktop.$eval('.nav-drop', (d) => d.open), false, 'Escape closes Proveedores');
        await desktop.click('.nav-drop > summary');
        await desktop.mouse.click(300, 400);
        assert.equal(await desktop.$eval('.nav-drop', (d) => d.open), false, 'an outside click closes Proveedores');
        await desktop.close();
    });
});

test('with JavaScript off, the native <details> still open the menu and the dropdown', async (t) => {
    await withBrowser(t, async ({ open }) => {
        const mobile = await open('/guia/', 390);
        await mobile.click('.site-menu > summary');
        assert.equal(await mobile.$eval('.site-menu', (d) => d.open), true);
        assert.equal(await mobile.$$eval('.nav-drawer a', (as) => as.filter((a) => a.getBoundingClientRect().height > 0).length), 9);
        await mobile.close();

        const desktop = await open('/guia/', 1440);
        await desktop.click('.nav-drop > summary');
        assert.equal(await desktop.$$eval('.nav-panel a', (as) => as.filter((a) => a.getBoundingClientRect().height > 0).length), 6);
        await desktop.close();
    }, { javaScriptEnabled: false });
});

test('the date is never truncated at 320-1440 px, including 1024-1080, on all 9 pages', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            for (const width of [320, 360, 390, 768, 1000, 1023, 1024, 1039, 1079, 1080, 1280, 1440]) {
                const page = await open(route, width);
                if (route === '/') {
                    // No date in the home header or drawer: the sources strip has it (issue 185).
                    const r = await page.evaluate(() => {
                        document.querySelector('.trust .updated-date').textContent = '28 de sept de 2026';
                        const date = document.querySelector('.trust .updated-date').getBoundingClientRect();
                        const text = document.querySelector('.trust-text').getBoundingClientRect();
                        return { inHeader: document.querySelectorAll('.site-header time').length, left: date.left - text.left, right: text.right - date.right, height: date.height };
                    });
                    assert.equal(r.inHeader, 0, `home header has a date at ${width}px`);
                    assert.ok(r.height > 0 && r.left >= -0.5 && r.right >= -0.5, `strip date clipped at ${width}px`);
                } else if (width < 768) {
                    // The header date is hidden here; the Menú drawer carries it.
                    const r = await page.evaluate(() => {
                        const header = document.querySelector('.site-header .site-updated');
                        const headerHidden = !header || getComputedStyle(header).display === 'none';
                        document.querySelector('.site-menu').open = true;
                        const meta = document.querySelector('.nav-meta');
                        const time = meta && meta.querySelector('time');
                        if (!meta || !time) return { headerHidden, found: false };
                        const m = meta.getBoundingClientRect();
                        const tm = time.getBoundingClientRect();
                        return { headerHidden, found: true, scroll: meta.scrollWidth, client: meta.clientWidth, tl: tm.left, tr: tm.right, ml: m.left, mr: m.right };
                    });
                    assert.ok(r.headerHidden, `${route} header date is hidden at ${width}px`);
                    assert.ok(r.found, `${route} drawer date exists at ${width}px`);
                    assert.ok(r.scroll <= r.client, `${route} drawer date clipped at ${width}px (${r.scroll} > ${r.client})`);
                    assert.ok(r.tr <= r.mr + 0.5 && r.tl >= r.ml - 0.5, `${route} drawer <time> outside its line at ${width}px`);
                } else {
                    // Measure with the longest realistic date, not only the current one.
                    await page.evaluate(() => {
                        const d = document.querySelector('.site-header .site-updated .updated-date');
                        if (d) d.textContent = '28 de sept de 2026';
                    });
                    const r = await page.evaluate(() => {
                        const el = [...document.querySelectorAll('.site-header .site-updated')]
                            .find((e) => e.getBoundingClientRect().width > 0);
                        return el ? { scroll: el.scrollWidth, client: el.clientWidth } : null;
                    });
                    assert.ok(r, `${route} shows a header date at ${width}px`);
                    assert.ok(r.scroll <= r.client, `${route} date clipped at ${width}px (${r.scroll} > ${r.client})`);
                }
                await page.close();
            }
        }
    });
});
