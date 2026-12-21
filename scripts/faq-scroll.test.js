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

test('the home comparison is one table that wraps its cells, with no scroll container (issue 158)', () => {
    const html = readHtml();
    assert.equal((html.match(/<table class="u-table"/g) || []).length, 1);
    assert.equal((html.match(/class="faq-table/g) || []).length, 0);
    const thead = html.match(/<table class="u-table"[\s\S]*?<thead[^>]*>([\s\S]*?)<\/thead>/)[1];
    assert.doesNotMatch(thead, /(\u00a0|&nbsp;)/, 'column headers must wrap (no nbsp)');
});

test('the table CSS wraps with break-word, without fixed layout or a scroll cue gradient', () => {
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    const tableBlock = css.match(/\.u-table \{[\s\S]*?\}/)?.[0] || '';
    assert.ok(tableBlock, '.u-table rule exists');
    assert.doesNotMatch(tableBlock, /table-layout:\s*fixed|linear-gradient/);
    assert.match(css, /\.u-table th, \.u-table td \{[^}]*overflow-wrap:\s*break-word/);
    assert.doesNotMatch(css, /overflow-wrap:\s*anywhere/);
    assert.doesNotMatch(css, /html\s*\{[^}]*overflow-x:\s*clip/);
});

test('Ualá Bis shows its display name in the table and FAQ, never "Ualá (Bis)"', () => {
    const html = readHtml().replace(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/, '');
    assert.match(html, /<a class="u-name" href="\/uala-bis\/">Ualá[\s\u00a0]Bis<\/a>/);
    assert.doesNotMatch(html, /Ualá \(Bis\)/);
});

/** Runs in the browser via puppeteer page.evaluate */
function sweepFaqLayout() {
    const vw = document.documentElement.clientWidth;
    const edgeViolations = [];
    const wordViolations = [];

    const within = (right, limit, label) => {
        if (right > limit + 1) edgeViolations.push({ label, right, limit });
    };

    document.querySelectorAll('.u-table').forEach((table, wi) => {
        table.querySelectorAll('th, td').forEach((cell, ci) => {
            if (cell.closest('thead') && getComputedStyle(cell.closest('thead')).position === 'absolute') return; // visually hidden below 768 px
            if (!cell.getBoundingClientRect().width) return;
            within(cell.getBoundingClientRect().right, vw, `table ${wi} cell ${ci} viewport`);
        });
    });

    document.querySelectorAll('.qa').forEach((body) => {
        body.querySelectorAll('*').forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) within(r.right, vw, 'qa');
        });
    });

    document.querySelectorAll('.u-table, .qa-list').forEach((table, ti) => {
        const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
            const text = node.textContent;
            if (!text || !text.trim()) continue;
            const hiddenHead = node.parentElement?.closest('thead');
            if (hiddenHead && getComputedStyle(hiddenHead).position === 'absolute') continue;
            if (node.parentElement?.closest('.sr-only')) continue; // clipped to 1 px, only read aloud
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
                if (cell && endRect.width > 0) {
                    within(endRect.right, cell.getBoundingClientRect().right, `table ${ti} text end in cell`);
                }
                if (endRect.width > 0) within(endRect.right, vw, `table ${ti} text end viewport`);
            }
        }
    });

    const doc = document.documentElement;
    return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        // The table must fit the viewport at every width: no sideways scroll to reach a column.
        overflowingTables: [...document.querySelectorAll('.u-table')].filter(
            (el) => el.getBoundingClientRect().right > doc.clientWidth + 1
        ).length,
        overflowingTableDetails: [...document.querySelectorAll('.u-table')]
            .filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1)
            .map((el) => ({ right: el.getBoundingClientRect().right, clientWidth: doc.clientWidth })),
        edgeViolations: edgeViolations.slice(0, 20),
        edgeViolationCount: edgeViolations.length,
        wordViolations: wordViolations.slice(0, 20),
        wordViolationCount: wordViolations.length,
    };
}

test('home table and FAQ: viewport fit, cell edges, and no mid-word breaks', async (t) => {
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
            await page.evaluate(() => document.fonts.ready);
            await new Promise((r) => setTimeout(r, 400));
            const metrics = await page.evaluate(sweepFaqLayout);
            results.push({ width: w, ...metrics });
            assert.equal(metrics.scrollWidth, metrics.clientWidth, `horizontal page scroll at ${w}px`);
            assert.equal(metrics.overflowingTables, 0, `table wider than the viewport at ${w}px: ${JSON.stringify(metrics.overflowingTableDetails)}`);
            assert.equal(metrics.edgeViolationCount, 0, `cell past viewport/wrapper at ${w}px: ${JSON.stringify(metrics.edgeViolations)}`);
            assert.equal(metrics.wordViolationCount, 0, `mid-word breaks at ${w}px: ${JSON.stringify(metrics.wordViolations)}`);
            await page.close();
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }

    t.diagnostic(`Home layout sweep: ${JSON.stringify(results.map(({ width, scrollWidth, clientWidth, overflowingTables, edgeViolationCount, wordViolationCount }) => ({ width, scrollWidth, clientWidth, overflowingTables, edgeViolationCount, wordViolationCount })))}`);
});