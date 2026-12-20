'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { publishedPageDefs } = require('./page-registry');
const { inlineHashes } = require('./inline-hashes');

let puppeteer;
let AxePuppeteer;
try {
    puppeteer = require('puppeteer-core');
} catch {
    puppeteer = null;
}
try {
    AxePuppeteer = require('@axe-core/puppeteer').default;
} catch {
    AxePuppeteer = null;
}

const root = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const WIDTHS = [320, 390, 1440];
const headersText = fs.readFileSync(path.join(root, '_headers'), 'utf8');
const cspPolicy = headersText.match(/Content-Security-Policy(?:-Report-Only)?: (.+)$/m)[1];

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

const PAGE_PATHS = [
    'index.html',
    ...publishedPageDefs().map((p) => `${p.slug}/index.html`),
];

function staticServer() {
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        let file = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
        if (file.endsWith('/')) file += 'index.html';
        if (file.includes('..')) {
            res.writeHead(400);
            res.end();
            return;
        }
        const full = path.join(root, file);
        if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404);
            res.end();
            return;
        }
        const ext = path.extname(full);
        const types = {
            '.css': 'text/css',
            '.js': 'application/javascript',
            '.json': 'application/json',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.woff2': 'font/woff2',
            '.ico': 'image/x-icon',
            '.webmanifest': 'application/manifest+json',
        };
        res.writeHead(200, { 'Content-Type': types[ext] || 'text/html' });
        res.end(fs.readFileSync(full));
    });
}

test('published pages: CSP hash coverage', () => {
    for (const rel of PAGE_PATHS) {
        const html = fs.readFileSync(path.join(root, rel), 'utf8');
        assert.deepEqual(unhashedInline(html, cspPolicy), [], rel);
    }
});

test('whole site: layout, links, axe and console at 320, 390 and 1440 px', async (t) => {
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer || !AxePuppeteer) {
        assert.ok(!required, 'puppeteer-core and @axe-core/puppeteer are required in CI');
        t.skip('browser or axe not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}`);
        t.skip('Chrome missing');
        return;
    }
    for (const rel of PAGE_PATHS) {
        assert.ok(fs.existsSync(path.join(root, rel)), rel);
    }

    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/`;

    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: true,
        args: ['--no-sandbox', '--font-render-hinting=none'],
    });

    const linkFailures = [];
    const consoleFailures = [];
    const axeFailures = [];

    try {
        for (const rel of PAGE_PATHS) {
            const route = rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
            for (const w of WIDTHS) {
                const page = await browser.newPage();
                const logs = [];
                page.on('console', (msg) => {
                    const type = msg.type();
                    if (type === 'error') logs.push(msg.text());
                });
                page.on('pageerror', (err) => logs.push(String(err)));
                await page.setRequestInterception(true);
                page.on('request', (req) => {
                    const u = req.url();
                    if (u.startsWith(base) || u.startsWith('data:')) return req.continue();
                    if (/googletagmanager|google-analytics|doubleclick|adsbygoogle/.test(u)) return req.abort();
                    return req.abort();
                });
                await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1 });
                await page.goto(`${base}${rel === 'index.html' ? '' : rel.replace(/\/index\.html$/, '/')}`, {
                    waitUntil: 'networkidle0',
                    timeout: 120000,
                });
                if (rel === 'index.html' || rel === 'guia/index.html') {
                    await page.evaluate(() => {
                        document.querySelectorAll('details.faq-item').forEach((d) => { d.open = true; });
                    });
                }
                await page.evaluate(() => document.fonts.ready);
                await page.evaluate(() => {
                    document.querySelectorAll('.faq-table-scroll').forEach((el) => {
                        if (el.scrollWidth > el.clientWidth + 1) el.tabIndex = 0;
                        else el.removeAttribute('tabindex');
                    });
                });
                const metrics = await page.evaluate(() => ({
                    scrollWidth: document.documentElement.scrollWidth,
                    clientWidth: document.documentElement.clientWidth,
                    deadTabStops: [...document.querySelectorAll('.faq-table-scroll')].filter(
                        (el) => el.tabIndex === 0 && el.scrollWidth <= el.clientWidth + 1,
                    ).length,
                }));
                assert.equal(metrics.scrollWidth, metrics.clientWidth, `${rel} horizontal overflow at ${w}px`);
                assert.equal(metrics.deadTabStops, 0, `${rel} faq-table-scroll tabindex on non-overflowing wrapper at ${w}px`);

                const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href]')]
                    .map((a) => a.getAttribute('href'))
                    .filter((h) => h && !h.startsWith('http') && !h.startsWith('mailto:') && !h.startsWith('#')));
                for (const href of [...new Set(hrefs)]) {
                    const target = href.startsWith('/') ? href.slice(1) : href;
                    const file = target.endsWith('/') ? `${target}index.html` : target;
                    const res = await fetch(`${base}${file}`);
                    if (!res.ok) linkFailures.push(`${rel}@${w}px: ${href} -> ${res.status}`);
                }

                const axe = new AxePuppeteer(page);
                const results = await axe.analyze();
                const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
                if (serious.length) {
                    axeFailures.push(`${rel}@${w}px: ${serious.map((v) => v.id).join(', ')}`);
                }

                const badLogs = logs.filter((line) => !/Failed to load resource|ERR_FAILED|net::ERR/.test(line));
                if (badLogs.length) consoleFailures.push(`${rel}@${w}px: ${badLogs.join(' | ')}`);
                await page.close();
            }
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }

    assert.deepEqual(linkFailures, []);
    assert.deepEqual(axeFailures, []);
    assert.deepEqual(consoleFailures, []);
});

// ---- /guia/ numeric gates (issue 153). Same browser setup, no axe needed.

const GUIA_WIDTHS = [320, 360, 390, 1440];
const ALLOWED_SIZES = ['13px', '16px', '20px', '25px', '32px'];

async function withGuia(t, fn) {
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is required in CI');
        t.skip('puppeteer not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}`);
        t.skip('Chrome missing');
        return;
    }
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: true,
        args: ['--no-sandbox', '--font-render-hinting=none'],
    });
    const open = async (width, height = 900) => {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
        await page.setViewport({ width, height, deviceScaleFactor: 1 });
        await page.goto(`${origin}guia/`, { waitUntil: 'networkidle0', timeout: 120000 });
        await page.evaluate(() => document.fonts.ready);
        return page;
    };
    try {
        await fn(open, origin);
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
}

test('guia: at 390 px the closed page is at most 8,000 px tall and the first answer is above the fold', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390, 844);
        const m = await page.evaluate(() => {
            const keep = document.querySelector('.g-receipt-keep strong');
            return {
                height: document.documentElement.scrollHeight,
                keepText: keep.textContent,
                keepBottom: keep.getBoundingClientRect().bottom,
                h1Top: document.querySelector('h1').getBoundingClientRect().top,
            };
        });
        assert.ok(m.height <= 8000, `closed page is ${m.height}px tall`);
        assert.equal(m.keepText, '$92.389');
        assert.ok(m.keepBottom <= 844, `"Te quedan $92.389" ends at y=${Math.round(m.keepBottom)}, below the 844px fold`);
        assert.ok(m.h1Top < m.keepBottom);
        await page.close();
    });
});

test('guia: with every drawer open there is no overflow, no odd type size, no mid-word break and no wide table', async (t) => {
    await withGuia(t, async (open) => {
        for (const width of GUIA_WIDTHS) {
            const page = await open(width);
            await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
            const m = await page.evaluate(() => {
                const de = document.documentElement;
                const sizes = new Set();
                const families = new Set();
                for (const el of document.querySelectorAll('body *')) {
                    if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('.sr-only') || !el.getBoundingClientRect().width) continue;
                    sizes.add(cs.fontSize);
                    families.add(cs.fontFamily.split(',')[0].replace(/["']/g, ''));
                }
                const breaks = [];
                const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    const el = node.parentElement;
                    if (!el || getComputedStyle(el).display === 'none' || !el.getClientRects().length) continue;
                    for (const word of node.textContent.matchAll(/[A-Za-zÁÉÍÓÚáéíóúñÑ0-9.,%$]{4,}/g)) {
                        const range = document.createRange();
                        range.setStart(node, word.index);
                        range.setEnd(node, word.index + word[0].length);
                        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
                        if (rects.length > 1 && Math.abs(rects[0].top - rects[rects.length - 1].top) > 4) breaks.push(word[0]);
                    }
                }
                const tables = [...document.querySelectorAll('main table')];
                return {
                    overflow: de.scrollWidth - de.clientWidth,
                    sizes: [...sizes],
                    families: [...families],
                    breaks,
                    maxColumns: Math.max(...tables.map((tb) => Math.max(...[...tb.rows].map((r) => [...r.cells].reduce((n, c) => n + c.colSpan, 0))))),
                    tableOverflow: Math.max(...tables.map((tb) => tb.scrollWidth - tb.parentElement.clientWidth)),
                    scrollRegions: document.querySelectorAll('.faq-table-scroll').length,
                    styleAttrs: document.querySelectorAll('[style]').length,
                    handlers: [...document.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length,
                    tableCount: tables.length,
                };
            });
            const at = `at ${width}px`;
            assert.equal(m.overflow, 0, `horizontal overflow ${at}`);
            assert.deepEqual(m.sizes.filter((s) => !ALLOWED_SIZES.includes(s)), [], `font sizes ${at}`);
            assert.deepEqual(m.families, ['Figtree'], `font family ${at}`);
            assert.deepEqual(m.breaks, [], `mid-word breaks ${at}`);
            assert.equal(m.tableCount, 5);
            assert.ok(m.maxColumns <= 3, `${m.maxColumns} columns ${at}`);
            assert.ok(m.tableOverflow <= 0, `a table is ${m.tableOverflow}px wider than its box ${at}`);
            assert.equal(m.scrollRegions, 0, `sideways-scroll region ${at}`);
            assert.equal(m.styleAttrs, 0, `style attributes ${at}`);
            assert.equal(m.handlers, 0, `inline handlers ${at}`);
            await page.close();
        }
    });
});

test('guia: text contrast is 4.5:1 or more and the kept amounts are 7:1 or more', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390);
        await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
        const ratios = await page.evaluate(() => {
            const parse = (c) => {
                const a = c.match(/rgba?\(([^)]+)\)/)[1].split(/[ ,/]+/).filter(Boolean).map(Number);
                return { r: a[0], g: a[1], b: a[2], a: a.length > 3 ? a[3] : 1 };
            };
            const lin = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
            const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
            const bg = (el) => {
                for (let x = el; x; x = x.parentElement) {
                    const c = parse(getComputedStyle(x).backgroundColor);
                    if (c.a === 1) return c;
                }
                return { r: 255, g: 255, b: 255 };
            };
            const out = [];
            for (const el of document.querySelectorAll('main *')) {
                if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
                if (getComputedStyle(el).display === 'none' || !el.getClientRects().length) continue;
                const a = lum(parse(getComputedStyle(el).color));
                const b = lum(bg(el));
                out.push({ text: el.textContent.trim().slice(0, 30), keep: el.matches('.g-receipt-keep strong'), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
            }
            return out;
        });
        assert.deepEqual(ratios.filter((r) => r.ratio < 4.5), [], 'text under 4.5:1');
        const keeps = ratios.filter((r) => r.keep);
        assert.equal(keeps.length, 2);
        for (const k of keeps) assert.ok(k.ratio >= 7, `${k.text} is ${k.ratio.toFixed(2)}:1`);
        await page.close();
    });
});

test('guia: switcher shows one case, the contents list swaps at 1024 px, bars keep colours in forced-colors', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390);
        for (const sit of ['mono', 'ri']) {
            for (const com of ['kiosco', 'almacen', 'ferreteria']) {
                await page.click(`label:has(#sit-${sit})`);
                await page.click(`label:has(#com-${com})`);
                const visible = await page.evaluate(() => [...document.querySelectorAll('.g-case-out')]
                    .filter((e) => e.getClientRects().length > 0).map((e) => e.dataset.case));
                assert.deepEqual(visible, [`${sit}-${com}`]);
            }
        }
        const display = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, sel);
        assert.equal(await display('.g-aside'), 'none');
        assert.equal(await display('.g-toc-inline'), 'block');
        const cdp = await page.createCDPSession();
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
        const colours = await page.evaluate(() => ['.g-bar .seg-fee', '.key-fee', '.g-rank-bar span']
            .map((s) => getComputedStyle(document.querySelector(s)).backgroundColor));
        for (const c of colours) assert.notEqual(c, 'rgb(255, 255, 255)', 'a bar turned white in forced-colors');
        await page.close();

        const wide = await open(1440);
        const style = (sel, prop) => wide.evaluate((s, p) => getComputedStyle(document.querySelector(s))[p], sel, prop);
        assert.equal(await style('.g-aside', 'position'), 'sticky');
        assert.equal(await style('.g-aside', 'display'), 'block');
        assert.equal(await style('.g-toc-inline', 'display'), 'none');
        await wide.close();
    });
});

test('guia: guia-details.js opens the sources drawer for a footnote link', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390);
        const opened = await page.evaluate(() => {
            document.querySelectorAll('details').forEach((d) => { d.open = false; });
            history.replaceState(null, '', '#fn-dnu70');
            window.dispatchEvent(new HashChangeEvent('hashchange'));
            return document.querySelector('#notas').open;
        });
        assert.equal(opened, true);
        await page.close();
    });
});

test('guia components: a second switcher with other sizes works with no extra CSS', async (t) => {
    await withGuia(t, async (open) => {
        const ui = require('./guide-components');
        const labels = (prefix, n) => Array.from({ length: n }, (_, i) => ({ key: `${prefix}${i + 1}`, label: `${prefix}${i + 1}` }));
        const two = ui.caseSwitcher({
            groups: [{ name: 'a', legend: 'A', options: labels('x', 4) }, { name: 'b', legend: 'B', options: labels('y', 5) }],
            renderCase: (keys) => ({ headingHtml: keys.join('+'), bodyHtml: '<p>c</p>' }),
        });
        const one = ui.caseSwitcher({
            groups: [{ name: 'p', legend: 'P', options: labels('z', ui.MAX_SWITCH_OPTIONS) }],
            renderCase: (keys) => ({ headingHtml: keys[0], bodyHtml: '<p>c</p>' }),
        });
        const page = await open(390);
        // The guide page already loaded tailwind.min.css; swap the body for two synthetic switchers.
        await page.evaluate((html) => { document.body.innerHTML = html; },
            `<main><section class="g-case" id="two">${two.controlsHtml}${two.outputsHtml}</section>`
            + `<section class="g-case" id="one">${one.controlsHtml}${one.outputsHtml}</section></main>`);
        const shown = (id) => page.evaluate((s) => [...document.querySelectorAll(`#${s} .g-case-out`)].filter((e) => e.getClientRects().length > 0).map((e) => e.dataset.case), id);
        assert.deepEqual(await shown('two'), ['x1-y1']);
        assert.deepEqual(await shown('one'), ['z1']);
        for (const [a, b] of [[4, 5], [2, 3], [1, 5], [3, 1]]) {
            await page.click(`#two label:has(#a-x${a})`);
            await page.click(`#two label:has(#b-y${b})`);
            assert.deepEqual(await shown('two'), [`x${a}-y${b}`]);
        }
        for (const n of [24, 7, 1]) {
            await page.click(`#one label:has(#p-z${n})`);
            assert.deepEqual(await shown('one'), [`z${n}`]);
        }
        await page.close();
    });
});
