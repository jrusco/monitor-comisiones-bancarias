'use strict';
// Issue 155 acceptance: mark geometry, overflow, axe on /, /guia/, /mercado-pago/.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
let puppeteer;
let AxePuppeteer;
try {
    puppeteer = require('puppeteer-core');
    AxePuppeteer = require('@axe-core/puppeteer').default;
} catch {
    puppeteer = null;
}

const root = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const PATHS = ['/', '/guia/', '/mercado-pago/'];
const WIDTHS = [320, 360, 390, 1440];

function staticServer() {
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        let file = url.pathname;
        if (file.endsWith('/')) file += 'index.html';
        file = file.replace(/^\//, '');
        const full = path.join(root, file);
        if (file.includes('..') || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404);
            res.end();
            return;
        }
        const types = {
            '.css': 'text/css',
            '.js': 'application/javascript',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.ico': 'image/x-icon',
            '.json': 'application/json',
            '.woff2': 'font/woff2',
        };
        res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'text/html' });
        res.end(fs.readFileSync(full));
    });
}

test('issue 155: mark alignment, overflow and axe on key pages', async (t) => {
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core missing');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}`);
        t.skip(`Chrome not found at ${CHROME}`);
        return;
    }

    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', (req) => (req.url().startsWith(base) ? req.continue() : req.abort()));

    try {
        for (const rel of PATHS) {
            for (const width of WIDTHS) {
                await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
                await page.goto(`${base}${rel === '/' ? '/' : rel}`, { waitUntil: 'networkidle0', timeout: 60000 });
                await page.evaluate(() => document.fonts.ready);
                const overflow = await page.evaluate(() => ({
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth,
                }));
                assert.ok(
                    overflow.scrollWidth <= overflow.innerWidth,
                    `${rel} @ ${width}px: scrollWidth ${overflow.scrollWidth} > ${overflow.innerWidth}`,
                );
            }

            await page.setViewport({ width: 320, height: 900, deviceScaleFactor: 1 });
            await page.goto(`${base}${rel === '/' ? '/' : rel}`, { waitUntil: 'networkidle0', timeout: 60000 });
            await page.evaluate(() => document.fonts.ready);
            const wordmarkWrap = await page.evaluate(() => {
                const link = document.querySelector('header .wordmark');
                if (!link) return { error: 'no header wordmark' };
                const mark = link.querySelector('.wordmark-mark');
                const text = [...link.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.includes('cobrocontarjeta'));
                const range = document.createRange();
                range.selectNodeContents(text);
                const textRect = range.getBoundingClientRect();
                const markRect = mark.getBoundingClientRect();
                const path = mark.querySelector('path');
                const ink = path.getBBox();
                const scale = markRect.height / 32;
                const markHeight = ink.height * scale;
                const inkTop = markRect.top + ink.y * scale;
                const capCenterY = textRect.top + textRect.height / 2;
                const markCenterY = inkTop + markHeight / 2;
                return {
                    markHeight,
                    capDelta: Math.abs(markCenterY - capCenterY),
                    linkScrollWidth: link.scrollWidth,
                    linkClientWidth: link.clientWidth,
                };
            });
            assert.ok(!wordmarkWrap.error, wordmarkWrap.error);
            // Home mark (issue 185): 28 px box, 17.5 px of ink. Other pages: 18 px box, 11.25 px.
            const [ink, tolerance] = rel === '/' ? [17.5, 1] : [11.25, 0.5];
            assert.ok(Math.abs(wordmarkWrap.markHeight - ink) <= 0.5,
                `${rel}: mark ink height ${wordmarkWrap.markHeight}px (want ${ink}±0.5)`);
            assert.ok(wordmarkWrap.capDelta <= tolerance,
                `${rel}: mark/text center delta ${wordmarkWrap.capDelta}px (want ≤${tolerance})`);
            assert.ok(wordmarkWrap.linkScrollWidth <= wordmarkWrap.linkClientWidth + 1,
                `${rel}: wordmark wraps at 320px`);

            const axe = await new AxePuppeteer(page).analyze();
            assert.equal(axe.violations.length, 0, `${rel}: ${JSON.stringify(axe.violations.map((v) => v.id))}`);
        }
    } finally {
        await browser.close();
        server.close();
    }
});