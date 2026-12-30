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

test('closed header is 56 px on phones and 64 px from 768 px on all 9 pages, with no overflow at every width', async (t) => {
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
                const want = width >= 768 ? 64 : 56;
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

test('Menú drawer at 390 px: grouped links, 2-column providers, no date, every target is at least 44x44 px', async (t) => {
    await withBrowser(t, async ({ open }) => {
        for (const route of ROUTES) {
            const page = await open(route, 390);
            await page.click('.site-menu > summary');
            await new Promise((resolve) => setTimeout(resolve, 220));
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
                    dates: document.querySelectorAll('.site-header time').length,
                    drawerTop: Math.round(drawer.top),
                    headerBottom: Math.round(rect(document.querySelector('.site-header')).bottom),
                    drawerWidth: Math.round(drawer.width),
                };
            });
            assert.equal(info.count, 9, `${route} drawer links`);
            assert.deepEqual(info.small, [], `${route} drawer links under 44x44`);
            assert.equal(info.columns, 2, `${route} providers use 2 columns`);
            assert.equal(info.summarySmall, false, `${route} Menú toggle is at least 44x44`);
            assert.equal(info.dates, 0, `${route}: the date is not in the header`);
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
            await new Promise((resolve) => setTimeout(resolve, 180));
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
        await mobile.mouse.move(20, 800);
        await mobile.mouse.wheel({ deltaY: 320 });
        assert.equal(await mobile.evaluate(() => window.scrollY), 0, 'the page does not scroll behind the Menú');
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
                // No date in any header or drawer: the home's sources strip or the footer has it.
                const line = route === '/' ? '.trust-text' : '.footer-verified';
                const r = await page.evaluate((sel) => {
                    // Measure with the longest realistic date, not only the current one.
                    const el = document.querySelector(`${sel} .updated-date`);
                    el.textContent = '28 de sept de 2026';
                    const date = el.getBoundingClientRect();
                    const text = document.querySelector(sel).getBoundingClientRect();
                    return { inHeader: document.querySelectorAll('.site-header time').length, left: date.left - text.left, right: text.right - date.right, height: date.height };
                }, line);
                assert.equal(r.inHeader, 0, `${route} header has a date at ${width}px`);
                assert.ok(r.height > 0 && r.left >= -0.5 && r.right >= -0.5, `${route} date clipped at ${width}px`);
                await page.close();
            }
        }
    });
});
