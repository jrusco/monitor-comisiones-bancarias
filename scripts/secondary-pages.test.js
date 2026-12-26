'use strict';
// The 10 pages besides the home (issues 187 and 190): forest-green header and opening band, white
// ground, Archivo and IBM Plex Mono, versioned assets, the verification date in the footer.
// The weekly job runs this on whatever it scraped, so nothing here names a winner or
// expects every source to be fresh. The browser part needs CHROME, like site-sweep.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { build, verifiedFooterHtml } = require('./build-pages');
const { publishedFiles } = require('./build-site');
const { publishedPageDefs } = require('./page-registry');
const { plainText, collapseSelects, ANSWER_MAX } = require('./topic-page');
const { formatDate, verificationSummary, isStale, buildTime } = require('./verification-date');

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
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readData = () => JSON.parse(read('data.json'));
const SLUGS = publishedPageDefs().map((p) => p.slug);
const pageHtml = (slug) => read(`${slug}/index.html`);
const headerOf = (html) => html.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const footerOf = (html) => html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
const bandOf = (html) => html.match(/<div class="page-band">[\s\S]*?<\/p>/)[0];

test('the committed secondary pages match what build-pages makes', () => {
    assert.equal(SLUGS.length, 10);
    const { pages } = build({}, { write: false });
    for (const slug of SLUGS) {
        assert.ok(pages[slug] === pageHtml(slug), `${slug}/index.html is out of date. Run: node scripts/build-pages.js`);
    }
});

test('the header is the home header: same links and mark, only aria-current and the active section differ', () => {
    const neutral = (html) => headerOf(html)
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/ aria-current="page"| is-section/g, '')
        .replace(/\s+/g, ' ').replace(/> </g, '><');
    const home = neutral(read('index.html'));
    for (const slug of SLUGS) assert.equal(neutral(pageHtml(slug)), home, slug);
});

test('every page opens with one green band: breadcrumb, H1, one-line subtitle, no chart', () => {
    for (const slug of SLUGS) {
        const html = pageHtml(slug);
        assert.match(html, /<main id="contenido" tabindex="-1">\s*<div class="page-band">/, slug);
        assert.equal((html.match(/class="page-band"/g) || []).length, 1, slug);
        assert.equal((html.match(/<h1\b/g) || []).length, 1, slug);
        const band = bandOf(html);
        const at = ['<nav class="breadcrumb"', '<h1>', '<p class="'].map((n) => band.indexOf(n));
        assert.ok(at.every((i) => i > 0) && at[0] < at[1] && at[1] < at[2], `${slug}: band order`);
        const subtitle = plainText(collapseSelects(band.match(/<p class="[^"]+">([\s\S]*)<\/p>/)[1]));
        assert.ok(subtitle.length > 0 && subtitle.length <= ANSWER_MAX, `${slug}: subtitle is ${subtitle.length} characters`);
        assert.doesNotMatch(html, /class="bars"|bar-row|hero-band/, slug);
    }
});

test('band CSS: forest ground, white H1 at 32 and 48 px, mint subtitle', () => {
    const css = read('input.css');
    assert.match(css, /\.page-band \{[^}]*background: var\(--color-forest\); color: #ffffff;/);
    assert.match(css, /\.site-header \{[^}]*background: var\(--color-forest\)/);
    assert.match(css, /--color-forest: #064e3b;/);
    assert.match(css, /--color-mint-soft: #d1fae5;/);
    assert.match(css, /\.page-band p \{[^}]*color: var\(--color-mint-soft\)/);
    assert.deepEqual([...css.matchAll(/\.page-band h1 \{[^}]*font-size: ([\d.]+rem)/g)].map((m) => m[1]), ['2rem', '3rem']);
});

test('the verification date is in the footer, with the count of stale sources', () => {
    const data = readData();
    const { datetime } = verificationSummary(data);
    const stale = data.filter((e) => isStale(e.lastUpdated, buildTime(data))).length;
    for (const slug of SLUGS) {
        const html = pageHtml(slug);
        assert.doesNotMatch(headerOf(html), /Verificado|<time/, slug);
        assert.equal((html.match(/id="globalLastUpdated"/g) || []).length, 1, slug);
        const line = footerOf(html).match(/<p class="footer-verified">([\s\S]*?)<\/p>/)[1];
        assert.ok(line.includes(`datetime="${datetime}"`), slug);
        assert.ok(plainText(line).startsWith(`Comisiones publicadas por cada proveedor, verificadas el ${plainText(formatDate(datetime))}`), slug);
        assert.equal(/site-stale/.test(line), stale > 0, slug);
    }
});

test('the footer date line follows the data: fresh, one stale, two stale, no date', () => {
    const at = (iso) => readData().map((e) => ({ ...e, lastUpdated: iso }));
    const text = (data) => plainText(verifiedFooterHtml(data));
    const data = at('2026-11-30T12:00:00.000Z');
    assert.doesNotMatch(text(data), /sin verificar/);
    data[0].lastUpdated = '2026-11-01T12:00:00.000Z';
    assert.match(text(data), /verificadas el 1 de nov de 2026, 1 fuente sin verificar\.$/);
    data[1].lastUpdated = '2026-11-01T12:00:00.000Z';
    assert.match(text(data), /, 2 fuentes sin verificar\.$/);
    assert.equal(text(at(undefined)), 'Comisiones publicadas por cada proveedor, sin fecha de verificación.');
    assert.doesNotMatch(verifiedFooterHtml(at(undefined)), /datetime=/);
});

test('the stylesheet and every script carry the hash of the file they load', () => {
    for (const slug of SLUGS) {
        const urls = [...pageHtml(slug).matchAll(/<(?:link rel="stylesheet" href|script [^>]*?src)="(\/[^"]+)"/g)].map((m) => m[1]);
        assert.ok(urls.length >= 3, slug);
        for (const url of urls) {
            const [file, version] = url.slice(1).split('?v=');
            const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
            assert.equal(version, hash.slice(0, 10), `${slug}: ${file}. Run: node scripts/build-pages.js`);
        }
    }
});

test('no cream ground and no Figtree in anything the site publishes', () => {
    const files = publishedFiles();
    assert.deepEqual(files.filter((f) => /figtree/i.test(f)), []);
    for (const file of [...files.filter((f) => /\.(html|css|js|webmanifest)$/.test(f)), 'input.css', 'scripts/layout.js']) {
        assert.doesNotMatch(read(file), /#fffdf8|#f3f1ea|figtree/i, file);
    }
    assert.match(read('input.css'), /--color-paper: #ffffff;/);
    for (const file of [...SLUGS.map((s) => `${s}/index.html`), 'index.html', '404.html']) {
        assert.match(read(file), /<meta name="theme-color" content="#064e3b">/, file);
        assert.match(read(file), /rel="preload" href="\/assets\/fonts\/archivo-latin\.woff2"/, file);
    }
});

test('mono is for figures: headers, notes under a figure and payout terms stay in Archivo', () => {
    const css = read('input.css');
    assert.match(css, /\nth\.num, \.num \.fee-sub, \.num \.g-sub \{ font-family: var\(--font-sans\); \}/);
    for (const slug of SLUGS) {
        for (const [, cls] of pageHtml(slug).matchAll(/<td[^>]*class="([^"]*\bterm\b[^"]*)"/g)) assert.doesNotMatch(cls, /\bnum\b/, slug);
    }
});

test('guia: the deducted amounts are in the fee colour, the waiting cost is not', () => {
    const table = pageHtml('guia').match(/<table class="faq-table g-example-table">[\s\S]*?<\/table>/)[0];
    const rows = [...table.matchAll(/<tr><th scope="row">([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map((r) => (r.match(/class="g-fee"/g) || []).length), [2, 2, 0]);
    assert.match(read('input.css'), /\.g-example-table \.g-fee\{color:var\(--color-fee\)\}/);
    assert.match(read('input.css'), /--color-fee: #9a3412;/);
});

test('no middle dots on the 10 secondary pages, nor in the text the CSS adds', () => {
    for (const slug of SLUGS) assert.doesNotMatch(pageHtml(slug), /·|&middot;|&#183;|&#xb7;/i, slug);
    assert.doesNotMatch(read('input.css'), /content:[^;]*·/);
});

test('guia: the cost chart follows the example amounts and the larger total fills the track', () => {
    const { now, later } = require('./pages/guia').exampleAmounts(require('./build-guide').render().ctx);
    const chart = pageHtml('guia').match(/<figure class="g-cost">[\s\S]*?<\/figure>/)[0];
    const total = (o) => o.commission + o.vat + o.wait;
    const max = Math.max(total(now), total(later));
    const money = (n) => `$${String(n).replace(/\B(?=(\d{3})+$)/g, '.')}`;
    const rows = [...chart.matchAll(/<li class="g-cost-row">([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    assert.equal(rows.length, 2);
    [now, later].forEach((o, i) => {
        const widths = [...rows[i].matchAll(/<rect class="g-cost-(?:fee|vat|wait)" x="[\d.]+%" width="([\d.]+)%"/g)].map((m) => Number(m[1]));
        assert.equal(widths.length, [o.commission, o.vat, o.wait].filter(Boolean).length, 'a $0 part has no segment');
        assert.ok(Math.abs(widths.reduce((a, b) => a + b, 0) - (total(o) / max) * 100) < 0.05);
        assert.ok(rows[i].includes(`−${money(total(o))}<`));
    });
    const diff = Math.abs(total(now) - total(later));
    if (diff) assert.ok(chart.includes(`>${money(diff)}</strong>`));
});

test('guia: the narrow-screen figure padding comes after the drawer padding, so it wins inside drawers', () => {
    const css = read('tailwind.min.css');
    const drawer = css.lastIndexOf('.topic-drawer .faq-table .num{');
    const narrow = css.lastIndexOf('.g-strip .faq-table .num{padding-left:var(--space-1)}');
    assert.ok(drawer > -1 && narrow > -1, 'both rules are in the built CSS');
    assert.ok(narrow > drawer, 'equal specificity: the later rule applies');
});

test('focus rings: every ring uses --color-focus, which is mint on forest and green on white, at 3:1 or more', () => {
    const css = read('input.css');
    const color = (name) => css.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))[1];
    const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    };
    // A ring with its own colour would not follow the token on the band.
    const rings = [...css.matchAll(/([^{}]*:focus[^{}]*)\{([^}]*)\}/g)].filter(([, , body]) => /outline/.test(body) && !/outline: none/.test(body));
    assert.ok(rings.length >= 3);
    for (const [, selector, body] of rings) {
        assert.match(body, /outline: 3px solid var\(--color-focus\)/, selector.trim());
        assert.doesNotMatch(body, /outline-color/, selector.trim());
    }
    assert.match(css, /\n\.site-header, \.page-band \{ --color-focus: var\(--color-mint\); \}/);
    assert.match(css, /\n\.nav-panel \{ --color-focus: var\(--color-keep-deep\); \}/);
    assert.ok(ratio(color('mint'), color('forest')) >= 3, 'ring on the header and the band');
    assert.ok(ratio(color('keep-deep'), color('surface')) >= 3, 'ring on the white Proveedores panel');
    assert.ok(ratio(color('focus'), color('paper')) >= 3, 'ring on the page');
});

test('IBM Plex Mono is preloaded only on pages that have figures', () => {
    for (const slug of SLUGS) {
        const html = pageHtml(slug);
        assert.equal(/rel="preload" href="[^"]*ibm-plex-mono/.test(html), /class="[^"]*\b(?:num|g-keep)\b/.test(html), slug);
    }
});

// ---------- Chrome ----------

function staticServer() {
    const types = {
        '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
        '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
    };
    return http.createServer((req, res) => {
        let file = new URL(req.url, 'http://127.0.0.1').pathname.slice(1);
        if (!file || file.endsWith('/')) file += 'index.html';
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

test('browser: band colours, H1 size, one-line subtitle at 1440 px, fonts, no overflow, 0 axe violations', async (t) => {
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
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] });
    try {
        for (const slug of SLUGS) {
            for (const width of [320, 390, 768, 1024, 1440]) {
                const page = await browser.newPage();
                await page.setRequestInterception(true);
                page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
                await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
                await page.goto(`${origin}${slug}/`, { waitUntil: 'networkidle0', timeout: 120000 });
                await page.evaluate(() => document.fonts.ready);
                const m = await page.evaluate(() => {
                    const css = (sel) => getComputedStyle(document.querySelector(sel));
                    const family = (el) => getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '');
                    const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
                    const closed = overflow();
                    document.querySelectorAll('details').forEach((d) => { d.open = true; });
                    const opened = overflow();
                    document.querySelectorAll('.site-header details').forEach((d) => { d.open = false; });
                    const p = document.querySelector('.page-band p');
                    return {
                        body: css('body').backgroundColor,
                        header: css('.site-header').backgroundColor,
                        band: css('.page-band').backgroundColor,
                        bandWidth: document.querySelector('.page-band').getBoundingClientRect().width,
                        h1: [css('.page-band h1').color, css('.page-band h1').fontSize, family(document.querySelector('.page-band h1'))],
                        sub: css('.page-band p').color,
                        subLines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)),
                        figures: [...new Set([...document.querySelectorAll('.g-keep strong, td.num')].map(family))],
                        terms: [...new Set([...document.querySelectorAll('td.term')].map(family))],
                        closed,
                        opened,
                    };
                });
                const at = `${slug} at ${width}px`;
                assert.equal(m.body, 'rgb(255, 255, 255)', at);
                assert.equal(m.header, 'rgb(6, 78, 59)', at);
                assert.equal(m.band, 'rgb(6, 78, 59)', at);
                assert.equal(m.bandWidth, width, `band is full width: ${at}`);
                assert.deepEqual(m.h1, ['rgb(255, 255, 255)', width >= 768 ? '48px' : '32px', 'Archivo'], at);
                assert.equal(m.sub, 'rgb(209, 250, 229)', at);
                if (width === 1440) assert.equal(m.subLines, 1, `subtitle lines ${at}`);
                assert.ok(m.figures.every((f) => f === 'IBM Plex Mono'), `figures in ${m.figures} ${at}`);
                assert.ok(m.terms.every((f) => f === 'Archivo'), `terms in ${m.terms} ${at}`);
                assert.equal(m.closed, 0, `overflow, menus closed, ${at}`);
                assert.equal(m.opened, 0, `overflow, menus open, ${at}`);
                const { violations } = await new AxePuppeteer(page).analyze();
                assert.deepEqual(violations.map((v) => v.id), [], `axe ${at}`);
                await page.close();
            }
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
});
