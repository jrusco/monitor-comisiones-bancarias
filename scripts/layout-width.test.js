'use strict';
// Site-wide layout width and prose measure guards (issue 179).
// Static check: the built CSS has no ch caps, no 48rem container caps and carries the tokens.
// Browser check: all 9 pages at 320, 360, 390, 768, 1024 and 1440 px, details closed and open.
// Runs where puppeteer-core and Chrome exist (set CHROME), like site-sweep.test.js.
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

const PAGES = [
    { name: 'home', route: '/', kind: 'home' },
    { name: 'clover', route: '/clover/', kind: 'topic' },
    { name: 'payway', route: '/payway/', kind: 'topic' },
    { name: 'getnet', route: '/getnet/', kind: 'topic' },
    { name: 'mercado-pago', route: '/mercado-pago/', kind: 'topic' },
    { name: 'uala-bis', route: '/uala-bis/', kind: 'topic' },
    { name: 'naranja-x', route: '/naranja-x/', kind: 'topic' },
    { name: 'guia', route: '/guia/', kind: 'guide' },
    { name: 'cambios', route: '/cambios/', kind: 'cambios' },
];

test('built CSS: no ch or 48rem max-width caps, and layout tokens are present', () => {
    const css = fs.readFileSync(path.join(root, 'tailwind.min.css'), 'utf8');
    assert.equal((css.match(/max-width:[0-9.]+ch/g) || []).length, 0, 'built CSS has a ch max-width cap');
    assert.equal((css.match(/max-width:48rem/g) || []).length, 0, 'built CSS has a 48rem max-width cap');
    for (const [token, value] of [
        ['shell-max', '72rem'],
        ['prose-max', '44rem'],
        ['lead-pair-min', '64rem'],
        ['keep-gap', '3rem'],
    ]) {
        assert.match(css, new RegExp(`--${token}:\\s*${value}(?=[;}])`), `missing --${token}: ${value}`);
    }
    assert.match(css, /\.wrap\{max-width:var\(--shell-max\)/);
    assert.match(css, /\.g-sec p,\.g-sec \.guide-list li\{max-width:var\(--prose-max\)\}/);
    assert.match(css, /\.qa p\{[^}]*max-width:var\(--prose-max\)/);
    assert.match(css, /\.page-intro\{[^}]*max-width:var\(--prose-max\)/);
});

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

test('all 9 pages: shell edges, no ch caps, prose measure and lead labels at 320-1440 px', async (t) => {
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
    const origin = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: true,
        args: ['--no-sandbox', '--font-render-hinting=none'],
    });

    const failures = {
        overflow: [],
        required: [],
        left: [],
        right: [],
        containers: [],
        notes: [],
        prose: [],
        labels: [],
    };

    try {
        for (const pageDef of PAGES) {
            const page = await browser.newPage();
            await page.setRequestInterception(true);
            page.on('request', (req) => {
                const u = req.url();
                if (u.startsWith(origin) || u.startsWith('data:')) return req.continue();
                return req.abort();
            });
            await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
            await page.goto(`${origin}${pageDef.route.replace(/^\//, '')}`, {
                waitUntil: 'networkidle0',
                timeout: 120000,
            });
            await page.evaluate(() => document.fonts.ready);

            for (const width of WIDTHS) {
                await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
                for (const detailsState of ['closed', 'open']) {
                    const metrics = await page.evaluate(({ kind, state }) => {
                        const details = [...document.querySelectorAll('details')];
                        for (const d of details) d.open = state === 'open';

                        const header = document.querySelector('.site-header-inner');
                        const hcs = getComputedStyle(header);
                        const hr = header.getBoundingClientRect();
                        const H = {
                            left: hr.left + (parseFloat(hcs.paddingLeft) || 0),
                            right: hr.right - (parseFloat(hcs.paddingRight) || 0),
                            width: hr.width - (parseFloat(hcs.paddingLeft) || 0) - (parseFloat(hcs.paddingRight) || 0),
                        };

                        const visible = (el) => {
                            if (!el || el.closest('.sr-only')) return false;
                            const cs = getComputedStyle(el);
                            if (cs.display === 'none' || cs.visibility === 'hidden') return false;
                            const r = el.getBoundingClientRect();
                            return r.width > 1 && r.height > 1;
                        };
                        const edges = (el) => {
                            const r = el.getBoundingClientRect();
                            const cs = getComputedStyle(el);
                            const pl = parseFloat(cs.paddingLeft) || 0;
                            const pr = parseFloat(cs.paddingRight) || 0;
                            if (el.classList.contains('wrap')) {
                                return { left: r.left + pl, right: r.right - pr, width: r.width - pl - pr };
                            }
                            return { left: r.left, right: r.right, width: r.width };
                        };
                        const unique = (selectors) => {
                            const seen = new Set();
                            const out = [];
                            for (const sel of selectors) {
                                for (const el of document.querySelectorAll(sel)) {
                                    if (seen.has(el) || !visible(el)) continue;
                                    seen.add(el);
                                    out.push({ sel, el });
                                }
                            }
                            return out;
                        };

                        const common = ['.site-header-inner', '.site-footer > .wrap', 'main .wrap', '.breadcrumb', 'h1', 'h2'];
                        // Home (issue 185): the H1 shares its row with the calculator card, and
                        // these two titles sit in a flex row or a two-column strip.
                        const notFullWidth = kind === 'home' ? ['h1', '#comparacion-titulo', '#fuentes-titulo'] : [];
                        const byKind = {
                            home: {
                                left: ['.hero', '.compare', '.rank', '.trust-inner', '.u-table', '.home-answer', '.lead', '.section-lead', '.u-notes', '.u-verified', '.qa-list', '.qa p', 'main table'],
                                right: ['.hero', '.calc-card', '.compare', '.results', '.rank', '.trust-inner', '.sources', '.u-table', '.home-answer', '.lead', '.section-lead', '.u-notes', '.u-verified', '.qa-list', '.qa', 'main table'],
                            },
                            topic: {
                                left: ['.topic-page', '.topic-answer', '.topic-lead', '.topic-lead .g-keep', '.topic-lead-note', '.topic-lead-fork', '.topic-terminal', '.topic-table', '.fee-table', '.provider-foot', '.topic-drawers', '.topic-drawer', '.topic-drawer-body', '.provider-notes', 'main table', '.topic-siblings', '.topic-links', '.topic-cta'],
                                right: ['.topic-page', '.topic-answer', '.topic-lead', '.topic-lead .g-keep', '.topic-lead-note', '.topic-lead-fork', '.topic-terminal', '.topic-table', '.fee-table', '.provider-foot', '.topic-drawers', '.topic-drawer', '.topic-drawer-body', '.provider-notes', 'main table', '.topic-siblings', '.topic-links', '.topic-cta'],
                            },
                            guide: {
                                left: ['.guide-page', '.g-answer', '.guide-meta', '.g-sec', '.g-sec p', '.g-sec .guide-list', '.g-keep', '.g-jump', 'main table', '.g-notes', '.topic-siblings', '.guide-footnotes', '.guide-h3'],
                                right: ['.guide-page', '.g-answer', '.guide-meta', '.g-keep', '.g-jump', 'main table', '.g-notes', '.topic-siblings', '.g-sec', '.g-sec .guide-list', '.guide-footnotes', '.guide-h3'],
                            },
                            cambios: {
                                left: ['.page-column', '.page-intro', '.faq-table-scroll', '.changelog-list', '.changelog-entry', '.topic-links', 'main table'],
                                right: ['.page-column', '.faq-table-scroll', '.changelog-list', '.changelog-entry', '.topic-links', 'main table'],
                            },
                        };
                        const leftSels = [...common, ...byKind[kind].left];
                        if (kind === 'home') leftSels.push('.results');

                        const left = unique(leftSels).map(({ sel, el }) => ({ sel, left: edges(el).left }));
                        const right = unique([...common, ...byKind[kind].right])
                            .filter(({ el }) => !notFullWidth.some((sel) => el.matches(sel))).map(({ sel, el }) => ({ sel, right: edges(el).right }));

                        const containers = unique(['.topic-page', '.guide-page', '.page-column', '.qa-list']).map(({ sel, el }) => ({
                            sel,
                            maxWidth: getComputedStyle(el).maxWidth,
                            width: el.getBoundingClientRect().width,
                        }));

                        const requiredByKind = {
                            home: ['.hero', '.calc-card', '.rank', '.sources', '.qa-list', '.qa p', '.u-table', '.u-notes', '.u-verified'],
                            topic: ['.topic-page', '.topic-answer', '.topic-lead .g-keep', '.topic-lead-note', '.topic-table'],
                            guide: ['.guide-page', '.g-answer', '.guide-meta', '.g-keep', '.g-sec p', '.g-sec .guide-list li'],
                            cambios: ['.page-column', '.page-intro', '.changelog-list'],
                        };
                        const missingRequired = requiredByKind[kind].filter(
                            (sel) => ![...document.querySelectorAll(sel)].some(visible)
                        );

                        const notes = unique(['.topic-lead-note', '.topic-lead-fork', '.topic-lead .provider-stale', '.topic-terminal', '.guide-meta', '.u-notes', '.u-verified']).map(({ sel, el }) => ({
                            sel,
                            maxWidth: getComputedStyle(el).maxWidth,
                            width: el.getBoundingClientRect().width,
                        }));

                        const prose = unique(['.g-sec p', '.g-sec .guide-list li', '.qa p', '.page-intro']).map(({ sel, el }) => ({
                            sel,
                            textLength: el.textContent.trim().length,
                            width: el.getBoundingClientRect().width,
                        }));

                        const lineInfo = (dt) => {
                            const range = document.createRange();
                            range.selectNodeContents(dt);
                            const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
                            const tops = [];
                            for (const r of rects) {
                                if (!tops.some((t) => Math.abs(t - r.top) < 1.5)) tops.push(r.top);
                            }
                            tops.sort((a, b) => a - b);
                            const lastTop = tops.length ? tops[tops.length - 1] : 0;
                            const lastRects = rects.filter((r) => Math.abs(r.top - lastTop) < 1.5);
                            const lastLineWidth = lastRects.length
                                ? Math.max(...lastRects.map((r) => r.right)) - Math.min(...lastRects.map((r) => r.left))
                                : 0;
                            return {
                                text: dt.textContent.trim(),
                                lines: tops.length,
                                lastLineWidth,
                                dtWidth: dt.getBoundingClientRect().width,
                            };
                        };

                        const keep = document.querySelector('.topic-lead .g-keep');
                        const lead = keep ? {
                            columns: getComputedStyle(keep).gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length,
                            dts: [...keep.querySelectorAll('dt')].map(lineInfo),
                            ddBottoms: [...keep.querySelectorAll('dd')].map((dd) => dd.getBoundingClientRect().bottom),
                        } : null;

                        return {
                            H,
                            left,
                            right,
                            containers,
                            notes,
                            prose,
                            lead,
                            missingRequired,
                            overflow: {
                                scrollWidth: document.documentElement.scrollWidth,
                                innerWidth: window.innerWidth,
                            },
                        };
                    }, { kind: pageDef.kind, state: detailsState });

                    const at = `${pageDef.name}@${width}px (${detailsState})`;
                    const { H } = metrics;

                    if (metrics.overflow.scrollWidth !== metrics.overflow.innerWidth) {
                        failures.overflow.push(`${at}: scrollWidth ${metrics.overflow.scrollWidth} != innerWidth ${metrics.overflow.innerWidth}`);
                    }

                    for (const sel of metrics.missingRequired) {
                        failures.required.push(`${at}: required selector ${sel} matched no visible element`);
                    }

                    for (const item of metrics.left) {
                        if (Math.abs(item.left - H.left) > 2) {
                            failures.left.push(`${at}: ${item.sel} left ${item.left.toFixed(1)} != H.left ${H.left.toFixed(1)}`);
                        }
                    }

                    if (width >= 1024) {
                        for (const item of metrics.right) {
                            if (Math.abs(item.right - H.right) > 2) {
                                failures.right.push(`${at}: ${item.sel} right ${item.right.toFixed(1)} != H.right ${H.right.toFixed(1)}`);
                            }
                        }
                    }

                    for (const c of metrics.containers) {
                        if (c.maxWidth !== 'none') failures.containers.push(`${at}: ${c.sel} max-width ${c.maxWidth}`);
                        if (Math.abs(c.width - H.width) > 2) {
                            failures.containers.push(`${at}: ${c.sel} width ${c.width.toFixed(1)} != H.width ${H.width.toFixed(1)}`);
                        }
                    }

                    if (width >= 1024) {
                        for (const n of metrics.notes) {
                            if (n.maxWidth !== 'none') failures.notes.push(`${at}: ${n.sel} max-width ${n.maxWidth}`);
                            if (n.width < H.width - 2) {
                                failures.notes.push(`${at}: ${n.sel} width ${n.width.toFixed(1)} < H.width ${H.width.toFixed(1)}`);
                            }
                        }
                    }

                    if (width === 1024 || width === 1440) {
                        for (const p of metrics.prose) {
                            if (p.width > 706) {
                                failures.prose.push(`${at}: ${p.sel} width ${p.width.toFixed(1)} > 706px`);
                            }
                            if (width === 1440 && p.textLength > 80 && p.width < 640) {
                                failures.prose.push(`${at}: ${p.sel} (${p.textLength} chars) width ${p.width.toFixed(1)} < 640px`);
                            }
                            if (width === 1440 && p.width > H.width - 2) {
                                failures.prose.push(`${at}: ${p.sel} runs the full shell (${p.width.toFixed(1)}px)`);
                            }
                        }
                    }

                    if (pageDef.kind === 'topic') {
                        if (!metrics.lead) {
                            failures.labels.push(`${at}: .topic-lead .g-keep missing`);
                        } else {
                            const { lead } = metrics;
                            if (width < 1024) {
                                if (lead.columns !== 1) failures.labels.push(`${at}: .topic-lead .g-keep has ${lead.columns} columns below 1024px`);
                                for (const dt of lead.dts) {
                                    if (dt.dtWidth < H.width - 2) {
                                        failures.labels.push(`${at}: dt "${dt.text.slice(0, 40)}" width ${dt.dtWidth.toFixed(1)} < H.width ${H.width.toFixed(1)}`);
                                    }
                                }
                            } else {
                                if (lead.columns !== 2) failures.labels.push(`${at}: .topic-lead .g-keep has ${lead.columns} columns at >=1024px`);
                                if (lead.ddBottoms.length !== 2 || Math.abs(lead.ddBottoms[0] - lead.ddBottoms[1]) > 1) {
                                    failures.labels.push(`${at}: dd bottoms differ (${lead.ddBottoms.map((b) => b.toFixed(1)).join(', ')})`);
                                }
                                if (['clover', 'payway', 'uala-bis', 'naranja-x'].includes(pageDef.name)) {
                                    for (const dt of lead.dts) {
                                        if (dt.lines !== 1) failures.labels.push(`${at}: "${dt.text.slice(0, 50)}" is ${dt.lines} lines, expected 1`);
                                    }
                                }
                                if (width === 1440 && pageDef.name === 'mercado-pago') {
                                    for (const dt of lead.dts) {
                                        if (dt.lines !== 1) failures.labels.push(`${at}: mercado-pago "${dt.text.slice(0, 50)}" is ${dt.lines} lines, expected 1`);
                                    }
                                }
                                for (const dt of lead.dts) {
                                    if (dt.lines > 2) failures.labels.push(`${at}: "${dt.text.slice(0, 50)}" is ${dt.lines} lines, max 2`);
                                }
                            }
                            for (const dt of lead.dts) {
                                if (dt.lines > 1 && !(dt.lastLineWidth > 0.25 * dt.dtWidth)) {
                                    failures.labels.push(`${at}: orphan last line in "${dt.text.slice(0, 50)}" (${dt.lastLineWidth.toFixed(1)}px of ${dt.dtWidth.toFixed(1)}px)`);
                                }
                            }
                            if (width >= 1024 && pageDef.name === 'clover') {
                                const longLabel = lead.dts.find((dt) => /crédito en 1 pago/.test(dt.text));
                                if (!longLabel) failures.labels.push(`${at}: clover long credit label missing`);
                                else if (longLabel.lines !== 1) failures.labels.push(`${at}: clover long credit label is ${longLabel.lines} lines`);
                            }
                        }
                    }
                }
            }
            await page.close();
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }

    assert.deepEqual(failures.overflow, [], 'no horizontal overflow');
    assert.deepEqual(failures.required, [], 'required selectors present and visible');
    assert.deepEqual(failures.left, [], 'shared left edge');
    assert.deepEqual(failures.right, [], 'no dead right gutter on shell elements at >=1024px');
    assert.deepEqual(failures.containers, [], 'containers fill the shell');
    assert.deepEqual(failures.notes, [], 'notes have no cap and fill the shell at >=1024px');
    assert.deepEqual(failures.prose, [], 'prose measure');
    assert.deepEqual(failures.labels, [], 'lead labels');
});
