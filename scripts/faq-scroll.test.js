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

test('FAQ table CSS does not allow mid-word breaks', () => {
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    const block = css.match(/\.faq-table-scroll[\s\S]*?\.faq-sub \{/)?.[0] || '';
    assert.doesNotMatch(block, /overflow-wrap:\s*anywhere|word-break:\s*break-all/);
});

test('Ualá Bis display alias uses nbsp in FAQ prose without renaming', () => {
    const html = readHtml();
    const faq = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)?.[0] || '';
    assert.match(faq, /Ualá\u00a0Bis usa un lector/);
    assert.doesNotMatch(faq, /Ualá\u00a0\(Bis\) usa un lector/);
});

test('FAQ table row labels use normal spaces between provider name words', () => {
    const html = readHtml();
    const faq = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)?.[0] || '';
    const tableBodies = [...faq.matchAll(/<table class="faq-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/g)];
    for (const [, tbody] of tableBodies) {
        assert.doesNotMatch(tbody, /Banco\u00a0/, 'FAQ table cells must not use nbsp in provider names');
    }
});

/** Runs in the browser via puppeteer page.evaluate */
function sweepFaqLayout() {
    const vw = document.documentElement.clientWidth;
    const edgeViolations = [];
    const wordViolations = [];

    const within = (right, limit, label) => {
        if (right > limit + 1) edgeViolations.push({ label, right, limit });
    };

    document.querySelectorAll('.faq-table-scroll').forEach((wrap, wi) => {
        const limit = wrap.getBoundingClientRect().right;
        wrap.querySelectorAll('th, td').forEach((cell, ci) => {
            within(cell.getBoundingClientRect().right, limit, `table ${wi} cell ${ci}`);
            within(cell.getBoundingClientRect().right, vw, `table ${wi} cell ${ci} viewport`);
        });
    });

  document.querySelectorAll('.faq-body').forEach((body) => {
        body.querySelectorAll('*').forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) within(r.right, vw, 'faq-body');
        });
    });

    document.querySelectorAll('.faq-table').forEach((table, ti) => {
        const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
            const text = node.textContent;
            if (!text || !text.trim()) continue;
            const wordRe = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
            let m;
            while ((m = wordRe.exec(text)) !== null) {
                const word = m[0];
                if (word.length < 2) continue;
                const range = document.createRange();
                range.setStart(node, m.index);
                range.setEnd(node, m.index + word.length);
                const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
                if (rects.length > 1) {
                    wordViolations.push({ table: ti, word, rects: rects.length });
                }
            }
        }
    });

    const doc = document.documentElement;
    return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        overflowingTables: [...document.querySelectorAll('.faq-table-scroll')].filter(
            (el) => el.scrollWidth > el.clientWidth + 1
        ).length,
        edgeViolations: edgeViolations.slice(0, 20),
        edgeViolationCount: edgeViolations.length,
        wordViolations: wordViolations.slice(0, 20),
        wordViolationCount: wordViolations.length,
    };
}

test('all FAQ open: viewport fit, cell edges, and no mid-word breaks in tables', async (t) => {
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
            await new Promise((r) => setTimeout(r, 400));
            const metrics = await page.evaluate(sweepFaqLayout);
            results.push({ width: w, ...metrics });
            assert.equal(metrics.scrollWidth, metrics.clientWidth, `horizontal page scroll at ${w}px`);
            assert.equal(metrics.edgeViolationCount, 0, `cell past viewport/wrapper at ${w}px: ${JSON.stringify(metrics.edgeViolations)}`);
            assert.equal(metrics.wordViolationCount, 0, `mid-word breaks at ${w}px: ${JSON.stringify(metrics.wordViolations)}`);
            await page.close();
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }

    t.diagnostic(`FAQ layout sweep: ${JSON.stringify(results.map(({ width, scrollWidth, clientWidth, overflowingTables, edgeViolationCount, wordViolationCount }) => ({ width, scrollWidth, clientWidth, overflowingTables, edgeViolationCount, wordViolationCount })))}`);
});