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
    const wraps = html.match(/<div class="faq-table-scroll"[^>]*role="region"/g) || [];
    assert.equal(wraps.length, tables.length);
    assert.ok(tables.length > 0);
    for (const thead of html.matchAll(/<div class="faq-table-scroll">[\s\S]*?<thead>([\s\S]*?)<\/thead>/g)) {
        assert.doesNotMatch(thead[1], /(\u00a0|&nbsp;)/, 'FAQ column headers must wrap (no nbsp)');
    }
});

test('FAQ table CSS uses break-word without fixed layout or scroll cue gradient', () => {
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    const scrollBlock = css.match(/\.faq-table-scroll \{[\s\S]*?\}/)?.[0] || '';
    const tableBlock = css.match(/\.faq-table \{[\s\S]*?\}/)?.[0] || '';
    assert.doesNotMatch(scrollBlock, /linear-gradient/);
    assert.doesNotMatch(tableBlock, /table-layout:\s*fixed/);
    assert.match(css, /\.faq-table th, \.faq-table td[\s\S]*overflow-wrap:\s*break-word/);
    assert.doesNotMatch(css, /overflow-wrap:\s*anywhere/);
    assert.doesNotMatch(css, /html\s*\{[^}]*overflow-x:\s*clip/);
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
        const wrapBox = wrap.getBoundingClientRect();
        const contentRight = wrapBox.left + wrap.scrollWidth;
        wrap.querySelectorAll('th, td').forEach((cell, ci) => {
            within(cell.getBoundingClientRect().right, contentRight, `table ${wi} cell ${ci}`);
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
            const endRange = document.createRange();
            const trimmed = text.replace(/\s+$/, '');
            if (trimmed.length > 0) {
                endRange.setStart(node, trimmed.length - 1);
                endRange.setEnd(node, trimmed.length);
                const endRect = endRange.getBoundingClientRect();
                const cell = node.parentElement?.closest('th, td');
                const wrap = node.parentElement?.closest('.faq-table-scroll');
                if (cell && endRect.width > 0) {
                    within(endRect.right, cell.getBoundingClientRect().right, `table ${ti} text end in cell`);
                    within(endRect.right, vw, `table ${ti} text end viewport`);
                }
                if (wrap && endRect.width > 0) {
                    const wrapBox = wrap.getBoundingClientRect();
                    within(endRect.right, wrapBox.left + wrap.scrollWidth, `table ${ti} text end in wrapper`);
                }
            }
        }
    });

    const doc = document.documentElement;
    return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        // A table wider than its wrapper scrolls sideways and clips its last column.
        overflowingTables: [...document.querySelectorAll('.faq-table-scroll')].filter(
            (el) => el.scrollWidth > el.clientWidth
        ).length,
        overflowingTableDetails: [...document.querySelectorAll('.faq-table-scroll')]
            .filter((el) => el.scrollWidth > el.clientWidth)
            .map((el) => ({ table: el.getAttribute('aria-label'), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth })),
        edgeViolations: edgeViolations.slice(0, 20),
        edgeViolationCount: edgeViolations.length,
        wordViolations: wordViolations.slice(0, 20),
        wordViolationCount: wordViolations.length,
    };
}

test('all FAQ open: viewport fit, cell edges, and no mid-word breaks in tables', async (t) => {
    // CI sets REQUIRE_BROWSER_TESTS: a missing browser is a failure there, not a skip.
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is not installed; the CI step "Install puppeteer-core" must run first');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}; set CHROME`);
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
                document.querySelectorAll('details').forEach((item) => { item.open = true; });
            });
            await page.evaluate(() => document.fonts.ready);
            await new Promise((r) => setTimeout(r, 400));
            const metrics = await page.evaluate(sweepFaqLayout);
            results.push({ width: w, ...metrics });
            assert.equal(metrics.scrollWidth, metrics.clientWidth, `horizontal page scroll at ${w}px`);
            assert.equal(metrics.overflowingTables, 0, `FAQ table wider than its wrapper at ${w}px: ${JSON.stringify(metrics.overflowingTableDetails)}`);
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