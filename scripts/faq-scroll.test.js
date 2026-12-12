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
const WIDTHS = [320, 360, 390, 414, 1440];
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

function readHtml() {
    return fs.readFileSync(path.join(root, 'index.html'), 'utf8');
}

test('FAQ tables ship in a horizontal scroll container with wrapping cells', () => {
    const html = readHtml();
    const tables = html.match(/<table class="faq-table">/g) || [];
    const wraps = html.match(/<div class="faq-table-scroll">/g) || [];
    assert.equal(wraps.length, tables.length);
    assert.ok(tables.length > 0);
    for (const thead of html.matchAll(/<div class="faq-table-scroll">[\s\S]*?<thead>([\s\S]*?)<\/thead>/g)) {
        assert.doesNotMatch(thead[1], /(\u00a0|&nbsp;)/, 'FAQ column headers must wrap (no nbsp)');
    }
});

test('Ualá Bis display alias uses nbsp in FAQ prose', () => {
    const html = readHtml();
    const faq = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)?.[0] || '';
    assert.match(faq, /Ualá\u00a0\(Bis\) usa un lector/);
});

test('all FAQ open: document width fits the viewport', async (t) => {
    if (!puppeteer) {
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        t.skip(`Chrome not found at ${CHROME}; set CHROME to run the layout sweep`);
        return;
    }

    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        let file = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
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
        const type = full.endsWith('.css') ? 'text/css' : full.endsWith('.js') ? 'application/javascript' : 'text/html';
        res.writeHead(200, { 'Content-Type': type });
        res.end(fs.readFileSync(full));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}/`;

    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: true,
        args: ['--no-sandbox', '--font-render-hinting=none'],
    });

    const results = [];
    try {
        for (const w of WIDTHS) {
            const page = await browser.newPage();
            await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1 });
            await page.goto(base, { waitUntil: 'networkidle0', timeout: 60000 });
            await page.evaluate(() => {
                document.querySelectorAll('.faq-item').forEach((item) => { item.open = true; });
            });
            await page.evaluate(() => document.fonts.ready);
            await new Promise((r) => setTimeout(r, 300));
            const metrics = await page.evaluate(() => {
                const doc = document.documentElement;
                const overflowingTables = [...document.querySelectorAll('.faq-table-scroll')].filter(
                    (el) => el.scrollWidth > el.clientWidth + 1
                ).length;
                return {
                    scrollWidth: doc.scrollWidth,
                    clientWidth: doc.clientWidth,
                    overflowingTables,
                };
            });
            results.push({ width: w, ...metrics });
            assert.equal(metrics.scrollWidth, metrics.clientWidth, `horizontal page scroll at ${w}px`);
            await page.close();
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }

    t.diagnostic(`FAQ scroll sweep: ${JSON.stringify(results)}`);
});