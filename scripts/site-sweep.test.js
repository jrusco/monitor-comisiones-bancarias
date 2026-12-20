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
    AxePuppeteer = require('@axe-core/puppeteer').default;
} catch {
    puppeteer = null;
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
                if (rel === 'index.html') {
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