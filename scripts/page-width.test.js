'use strict';
// The page must never scroll sideways on a phone, whatever the calculator shows.
// Runs where puppeteer-core and Chrome exist (set CHROME), like faq-scroll.test.js.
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
const WIDTHS = [320, 360, 375];
// A method with a number picks that many cuotas.
const METHODS = ['debito', 'credito', 'qr', 'credito-3', 'credito-6', 'credito-12'];
const SORTS = ['costo', 'rapido'];
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

function staticServer() {
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        const file = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
        const full = path.join(root, file);
        if (file.includes('..') || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404);
            res.end();
            return;
        }
        const types = { '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
        res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'text/html' });
        res.end(fs.readFileSync(full));
    });
}

test('no sideways scroll at 320, 360 and 375 px on any tab and sort order', async (t) => {
    // CI sets REQUIRE_BROWSER_TESTS: a missing browser is a failure there, not a skip.
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is not installed; the CI step "Install puppeteer-core" must run first');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}; set CHROME`);
        t.skip(`Chrome not found at ${CHROME}; set CHROME to run the width sweep`);
        return;
    }

    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });

    const failures = [];
    const seen = [];
    try {
        for (const width of WIDTHS) {
            const page = await browser.newPage();
            await page.setRequestInterception(true);
            // Only the local page: ads and analytics would make the sweep flaky.
            page.on('request', (req) => (req.url().startsWith(base) ? req.continue() : req.abort()));
            await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
            await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 });
            await page.evaluate(() => document.fonts.ready);
            for (const method of METHODS) {
                for (const sort of SORTS) {
                    const [medio, cuotas] = method.split('-');
                    await page.click(`input[name="medio"][value="${medio}"]`);
                    if (cuotas) await page.click(`input[name="cuotas"][value="${cuotas}"]`);
                    await page.click(`input[name="orden"][value="${sort}"]`);
                    await new Promise((r) => setTimeout(r, 150));
                    const m = await page.evaluate(() => ({
                        scrollWidth: document.documentElement.scrollWidth,
                        innerWidth: window.innerWidth,
                    }));
                    seen.push(`${width}/${method}/${sort}=${m.scrollWidth}`);
                    if (m.scrollWidth > m.innerWidth) failures.push(`${method} × ${sort} at ${width}px: scrollWidth ${m.scrollWidth}`);
                }
            }
            await page.close();
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
    t.diagnostic(seen.join(' '));
    assert.deepEqual(failures, []);
});
