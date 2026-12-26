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
const TOPIC_SLUGS = ['clover', 'mercado-pago', 'uala-bis', 'getnet', 'naranja-x', 'payway'];
const TOPIC_WIDTHS = [320, 360, 390, 1440];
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
    '404.html',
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
    const skipFailures = [];

    try {
        for (const rel of PAGE_PATHS) {
            const route = rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
            const isTopic = TOPIC_SLUGS.includes(rel.replace(/\/index\.html$/, ''));
            for (const w of isTopic ? TOPIC_WIDTHS : WIDTHS) {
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
                if (rel === 'index.html' || rel === 'guia/index.html' || isTopic) {
                    await page.evaluate(() => {
                        document.querySelectorAll('details.faq-item').forEach((d) => { d.open = true; });
                    });
                }
                await page.evaluate(() => document.fonts.ready);
                await page.keyboard.press('Tab');
                const skip = await page.evaluate(() => {
                    const el = document.activeElement;
                    const cs = getComputedStyle(el);
                    const rect = el.getBoundingClientRect();
                    return {
                        isSkip: /skip-link/.test(el.className),
                        clipPath: cs.clipPath,
                        overflow: cs.overflow,
                        width: rect.width,
                        height: rect.height,
                        outline: cs.outlineStyle,
                    };
                });
                if (!skip.isSkip || skip.clipPath !== 'none' || skip.overflow !== 'visible'
                    || skip.width <= 1 || skip.height <= 1 || skip.outline === 'none') {
                    skipFailures.push(`${rel}@${w}px: ${JSON.stringify(skip)}`);
                }
                await page.evaluate(() => document.activeElement.blur());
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
                if (results.violations.length) {
                    axeFailures.push(`${rel}@${w}px: ${results.violations.map((v) => `${v.id} (${v.impact})`).join(', ')}`);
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
    assert.deepEqual(skipFailures, []);
});

// ---- /guia/ numeric gates (issue 153). Same browser setup, no axe needed.

const GUIA_WIDTHS = [320, 360, 390, 1440];
const ALLOWED_SIZES = ['13px', '16px', '20px', '25px', '32px'];
const FAMILIES = ['Archivo', 'IBM Plex Mono'];
// The two exceptions to ALLOWED_SIZES on the secondary pages (issue 187), checked by name
// so that no other text can use them: the H1 in the band and the wordmark in the header.
const bandSizes = (width) => (width >= 768 ? { h1: ['48px'], wordmark: ['20px'] } : { h1: ['32px'], wordmark: ['18px'] });
const sizesOf = (page) => page.evaluate(() => {
    const px = (sel) => [...new Set([...document.querySelectorAll(sel)].map((el) => getComputedStyle(el).fontSize))];
    return { h1: px('.page-band h1'), wordmark: px('.site-header .wordmark, .site-header .wordmark-tld') };
});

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
    const open = async (width, height = 900, hash = '') => {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
        await page.setViewport({ width, height, deviceScaleFactor: 1 });
        await page.goto(`${origin}guia/${hash}`, { waitUntil: 'networkidle0', timeout: 120000 });
        await page.evaluate(() => document.fonts.ready);
        return page;
    };
    try {
        await fn(open, origin, browser);
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
}

test('guia: at 390 px the closed page is at most 8,000 px tall and the first answer is above the fold', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390, 844);
        const m = await page.evaluate(() => {
            const keep = document.querySelector('.g-keep strong');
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

test('guia: sections 1-8 show short takeaways and closed drawers that name their contents at 390 px', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390);
        const m = await page.evaluate(() => {
            const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
            const sectionIds = ['1-lo-esencial', '2-que-cobra-cada-uno', '3-cuanto-te-cuesta-esperar-la-plata', '4-costos-fijos-y-letra-chica', '5-impuestos-y-retenciones', '6-cuotas-el-costo-que-no-se-ve', '7-cuanto-pagas-por-mes-segun-tu-comercio', '8-lo-que-no-pudimos-verificar'];
            return sectionIds.map((id) => {
                const section = document.getElementById(id).closest('.g-sec');
                const takeaways = [...section.querySelectorAll(':scope > .g-takeaway, :scope > .g-takeaways > li')];
                const drawers = [...section.querySelectorAll(':scope > details')];
                return {
                    id,
                    takeawayLines: takeaways.map(lines),
                    takeawayCount: takeaways.length,
                    drawers: drawers.map((d) => ({ open: d.open, summary: d.querySelector('summary').textContent.trim() })),
                    directTables: section.querySelectorAll(':scope > table').length,
                    directH3: section.querySelectorAll(':scope > h3').length,
                };
            });
        });
        for (const s of m) {
            const expectedTakeaways = s.id === '1-lo-esencial' ? 5 : 1;
            assert.equal(s.takeawayCount, expectedTakeaways, `${s.id}: visible takeaways`);
            assert.ok(s.takeawayLines.every((n) => n >= 1 && n <= 3), `${s.id}: takeaway lines ${s.takeawayLines.join(', ')}`);
            assert.equal(s.drawers.length, 1, `${s.id}: one closed drawer`);
            assert.equal(s.drawers[0].open, false, `${s.id}: drawer starts closed`);
            assert.ok(s.drawers[0].summary.length > 10, `${s.id}: summary names content`);
            assert.doesNotMatch(s.drawers[0].summary, /^ver m[aá]s/i, `${s.id}: summary is not "Ver más"`);
            assert.equal(s.directTables, 0, `${s.id}: tables stay inside the drawer`);
            assert.equal(s.directH3, 0, `${s.id}: H3s stay inside the drawer`);
        }
        await page.close();
    });
});

test('guia: at 320 and 390 px the example “% + IVA” subs stay on one line with no horizontal overflow', async (t) => {
    await withGuia(t, async (open) => {
        for (const width of [320, 390]) {
            const page = await open(width);
            const m = await page.evaluate(() => {
                const subs = [...document.querySelectorAll('.g-example-table .g-sub')].filter((el) => /\+\s*IVA/.test(el.textContent));
                const ivaLines = subs.map((el) => ({
                    text: el.textContent.trim(),
                    lineRects: el.getClientRects().length,
                }));
                return {
                    innerWidth: window.innerWidth,
                    scrollWidth: document.documentElement.scrollWidth,
                    ivaLines,
                };
            });
            assert.ok(m.scrollWidth <= m.innerWidth, `width ${width}: scroll ${m.scrollWidth} > viewport ${m.innerWidth}`);
            for (const line of m.ivaLines) {
                assert.equal(line.lineRects, 1, `width ${width}: "${line.text}" wrapped (${line.lineRects} line boxes)`);
            }
            await page.close();
        }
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
                    if (!el.closest('.page-band h1, .site-header .wordmark')) sizes.add(cs.fontSize);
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
            assert.deepEqual(m.families.sort(), FAMILIES, `font families ${at}`);
            assert.deepEqual(await sizesOf(page), bandSizes(width), `band and wordmark sizes ${at}`);
            assert.deepEqual(m.breaks, [], `mid-word breaks ${at}`);
            assert.ok(m.tableCount >= 7);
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
                out.push({ text: el.textContent.trim().slice(0, 30), keep: el.matches('.g-keep strong'), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
            }
            return out;
        });
        assert.deepEqual(ratios.filter((r) => r.ratio < 4.5), [], 'text under 4.5:1');
        const keeps = ratios.filter((r) => r.keep);
        assert.ok(keeps.length >= 2);
        for (const k of keeps) assert.ok(k.ratio >= 7, `${k.text} is ${k.ratio.toFixed(2)}:1`);
        await page.close();
    });
});

test('guia: guia-details.js opens the sources drawer for a footnote link', async (t) => {
    await withGuia(t, async (open) => {
        const page = await open(390);
        const opened = await page.evaluate(() => {
            document.querySelectorAll('details').forEach((d) => { d.open = false; });
            const a = document.querySelector('.g-example-table a[href^="#fn-"]');
            a.click();
            return document.querySelector('#notas').open;
        });
        assert.equal(opened, true);
        await page.close();
    });
});

test('guia: hash targets open every closed ancestor details on load, hashchange and click', async (t) => {
    await withGuia(t, async (open) => {
        const loadedDeep = await open(390, 900, '#terminal');
        assert.equal(await loadedDeep.evaluate(() => document.getElementById('terminal').closest('details').open), true, 'initial load opens the section 4 drawer');
        await loadedDeep.close();

        const loadedFootnote = await open(390, 900, '#fn-dnu70');
        assert.equal(await loadedFootnote.evaluate(() => document.getElementById('notas').open), true, 'initial load opens the sources drawer');
        await loadedFootnote.close();

        const page = await open(390);
        await page.evaluate(() => {
            document.querySelectorAll('details').forEach((d) => { d.open = false; });
            document.querySelector('.g-example-table a[href^="#fn-"]').click();
        });
        assert.equal(await page.evaluate(() => document.getElementById('notas').open), true, 'clicking a footnote link opens the sources drawer');

        await page.evaluate(() => {
            document.querySelectorAll('details').forEach((d) => { d.open = false; });
            location.hash = '#impuesto-sobre-los-creditos-y-debitos-impuesto-al-cheque';
        });
        await page.waitForFunction(() => document.getElementById('impuesto-sobre-los-creditos-y-debitos-impuesto-al-cheque').closest('details').open === true);
        assert.equal(await page.evaluate(() => document.getElementById('impuesto-sobre-los-creditos-y-debitos-impuesto-al-cheque').closest('details').open), true, 'hashchange opens the section 5 drawer');

        await page.evaluate(() => {
            const outer = document.createElement('details');
            const inner = document.createElement('details');
            const deep = document.createElement('span');
            deep.id = 'test-deep-target';
            deep.textContent = 'deep';
            inner.appendChild(deep);
            outer.appendChild(inner);
            document.querySelector('main').appendChild(outer);
            location.hash = '#test-deep-target';
        });
        await page.waitForFunction(() => {
            const target = document.getElementById('test-deep-target');
            return target && [...function* () {
                for (let el = target; el; el = el.parentElement) yield el;
            }()].filter((el) => el.tagName === 'DETAILS').every((d) => d.open);
        });
        const nested = await page.evaluate(() => {
            const target = document.getElementById('test-deep-target');
            const open = [];
            for (let el = target; el; el = el.parentElement) if (el.tagName === 'DETAILS') open.push(el.open);
            return open;
        });
        assert.deepEqual(nested, [true, true], 'nested closed details open for a deep hash target');
        await page.close();
    });
});


// ---- Home (issue 185). The home page has its own type sizes; /guia/ and the topic pages
// keep ALLOWED_SIZES.

const HOME_SIZES = ['13px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '36px', '40px', '48px', '56px', '64px'];

test('home: only its own font sizes and families, no overflow with menus open, no new inline style or handler', async (t) => {
    await withGuia(t, async (_open, origin, browser) => {
        for (const width of [320, 360, 390, 768, 1024, 1440]) {
            const page = await browser.newPage();
            await page.setRequestInterception(true);
            page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
            await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
            await page.goto(origin, { waitUntil: 'networkidle0', timeout: 120000 });
            await page.evaluate(() => document.fonts.ready);
            const m = await page.evaluate(() => {
                const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
                const closed = overflow();
                document.querySelectorAll('details').forEach((d) => { d.open = true; });
                const sizes = new Set();
                const families = new Set();
                for (const el of document.querySelectorAll('body *')) {
                    if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('.sr-only') || !el.getBoundingClientRect().width) continue;
                    sizes.add(cs.fontSize);
                    families.add(cs.fontFamily.split(',')[0].replace(/["']/g, ''));
                }
                return {
                    closed,
                    opened: overflow(),
                    sizes: [...sizes],
                    families: [...families].sort(),
                    styled: [...document.querySelectorAll('body [style]')].filter((el) => !el.closest('.ad-block')).length,
                    handlers: [...document.querySelectorAll('body *')].flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name)).map((a) => a.name)),
                };
            });
            const at = `at ${width}px`;
            assert.equal(m.closed, 0, `overflow, menus closed, ${at}`);
            assert.equal(m.opened, 0, `overflow, menus open, ${at}`);
            assert.deepEqual(m.sizes.filter((s) => !HOME_SIZES.includes(s)), [], `font sizes ${at}`);
            assert.deepEqual(m.families, FAMILIES, `font families ${at}`);
            assert.equal(m.styled, 0, `style attributes outside the ad units ${at}`);
            assert.deepEqual(m.handlers, ['onsubmit'], `inline handlers ${at}`);
            await page.close();
        }
    });
});

// ---- Provider topic pages (#161). Same browser setup as /guia/, every drawer open unless a test says closed.

async function withTopicPages(t, fn) {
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
    const open = async (slug, width, { height = 900, drawers = true } = {}) => {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
        await page.setViewport({ width, height, deviceScaleFactor: 1 });
        await page.goto(`${origin}${slug}/`, { waitUntil: 'networkidle0', timeout: 120000 });
        await page.evaluate(() => document.fonts.ready);
        if (drawers) await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
        return page;
    };
    try {
        await fn(open);
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
}

test('topic pages: at 390x844 the first screen shows the H1, the answer and the first "Te quedan" amount', async (t) => {
    await withTopicPages(t, async (open) => {
        for (const slug of TOPIC_SLUGS) {
            const page = await open(slug, 390, { height: 844, drawers: false });
            const m = await page.evaluate(() => {
                const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
                return {
                    h1Top: rect('h1').top,
                    answerBottom: rect('.topic-answer').bottom,
                    keepTop: rect('.g-keep strong').top,
                    keepBottom: rect('.g-keep strong').bottom,
                    keepText: document.querySelector('.g-keep strong').textContent,
                };
            });
            assert.match(m.keepText, /^\$\d{2}\.\d{3}$/, `${slug}: first amount is in pesos`);
            assert.ok(m.keepTop < 844, `${slug}: first amount starts at y=${Math.round(m.keepTop)}`);
            assert.ok(m.keepBottom <= 844, `${slug}: first amount ends at y=${Math.round(m.keepBottom)}, below the fold`);
            assert.ok(m.h1Top < m.answerBottom && m.answerBottom < m.keepTop, `${slug}: H1, answer, then amount`);
            await page.close();
        }
    });
});

test('topic pages: at 390 px no visible paragraph or list item runs past 3 lines (closed drawers excluded)', async (t) => {
    await withTopicPages(t, async (open) => {
        for (const slug of TOPIC_SLUGS) {
            const page = await open(slug, 390, { drawers: false });
            const long = await page.evaluate(() => [...document.querySelectorAll('main p, main li')]
                .filter((el) => el.getClientRects().length && !el.closest('.sr-only') && !el.closest('details:not([open])') && !el.querySelector('ul, ol'))
                .map((el) => ({ lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)), text: el.textContent.trim().slice(0, 60) }))
                .filter((x) => x.lines > 3));
            assert.deepEqual(long, [], `${slug}: paragraphs over 3 lines`);
            await page.close();
        }
    });
});

test('topic pages: with every drawer open there is no overflow, no odd type size, no wide table at 320, 360, 390 and 1440 px', async (t) => {
    await withTopicPages(t, async (open) => {
        for (const slug of TOPIC_SLUGS) {
            for (const width of TOPIC_WIDTHS) {
                const page = await open(slug, width);
                const m = await page.evaluate(() => {
                    const de = document.documentElement;
                    const sizes = new Set();
                    const families = new Set();
                    for (const el of document.querySelectorAll('body *')) {
                        if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
                        const cs = getComputedStyle(el);
                        if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('.sr-only') || !el.getBoundingClientRect().width) continue;
                        if (!el.closest('.page-band h1, .site-header .wordmark')) sizes.add(cs.fontSize);
                        families.add(cs.fontFamily.split(',')[0].replace(/["']/g, ''));
                    }
                    const tables = [...document.querySelectorAll('main table')];
                    return {
                        overflow: de.scrollWidth - de.clientWidth,
                        sizes: [...sizes],
                        families: [...families],
                        maxColumns: Math.max(...tables.map((tb) => Math.max(...[...tb.rows].map((r) => [...r.cells].reduce((n, c) => n + c.colSpan, 0))))),
                        tableOverflow: Math.max(...tables.map((tb) => tb.scrollWidth - tb.parentElement.clientWidth)),
                        scrollRegions: document.querySelectorAll('.faq-table-scroll').length,
                        styleAttrs: document.querySelectorAll('[style]').length,
                        handlers: [...document.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length,
                    };
                });
                const at = `${slug} at ${width}px`;
                assert.equal(m.overflow, 0, `horizontal overflow ${at}`);
                assert.deepEqual(m.sizes.filter((size) => !ALLOWED_SIZES.includes(size)), [], `font sizes ${at}`);
                assert.deepEqual(m.families.sort(), FAMILIES, `font families ${at}`);
                assert.deepEqual(await sizesOf(page), bandSizes(width), `band and wordmark sizes ${at}`);
                assert.ok(m.maxColumns <= 3, `${m.maxColumns} columns ${at}`);
                assert.ok(m.tableOverflow <= 0, `a table is ${m.tableOverflow}px wider than its box ${at}`);
                assert.equal(m.scrollRegions, 0, `sideways-scroll region ${at}`);
                assert.equal(m.styleAttrs, 0, `style attributes ${at}`);
                assert.equal(m.handlers, 0, `inline handlers ${at}`);
                await page.close();
            }
        }
    });
});

test('topic pages: text contrast is 4.5:1 or more and "Te quedan" amounts are 7:1 or more', async (t) => {
    await withTopicPages(t, async (open) => {
        for (const slug of TOPIC_SLUGS) {
            const page = await open(slug, 390);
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
                    out.push({ text: el.textContent.trim().slice(0, 30), keep: el.matches('.g-keep strong'), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
                }
                return out;
            });
            assert.deepEqual(ratios.filter((r) => r.ratio < 4.5), [], `${slug}: text under 4.5:1`);
            const keeps = ratios.filter((r) => r.keep);
            assert.equal(keeps.length, 2, `${slug}: two lead amounts`);
            for (const k of keeps) assert.ok(k.ratio >= 7, `${slug}: ${k.text} is ${k.ratio.toFixed(2)}:1`);
            await page.close();
        }
    });
});

test('topic pages: axe finds 0 violations at 320, 390 and 1440 px with every drawer open', async (t) => {
    if (!AxePuppeteer) {
        assert.ok(process.env.REQUIRE_BROWSER_TESTS !== '1', '@axe-core/puppeteer is required in CI');
        t.skip('axe not installed');
        return;
    }
    await withTopicPages(t, async (open) => {
        const failures = [];
        for (const slug of TOPIC_SLUGS) {
            for (const width of [320, 390, 1440]) {
                const page = await open(slug, width);
                const { violations } = await new AxePuppeteer(page).analyze();
                if (violations.length) failures.push(`${slug}@${width}px: ${violations.map((v) => `${v.id} (${v.impact})`).join(', ')}`);
                await page.close();
            }
        }
        assert.deepEqual(failures, []);
    });
});
