'use strict';
// The province picker: one select in the Mercado Pago row on the home page and one in
// the sentence above the amounts on /mercado-pago/. Runs where puppeteer-core and Chrome
// exist (set CHROME). With REQUIRE_BROWSER_TESTS=1 (CI) a missing browser is a failure.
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

function staticServer() {
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        let file = url.pathname.replace(/^\//, '');
        if (file === '' || file.endsWith('/')) file += 'index.html';
        const full = path.join(root, file);
        if (file.includes('..') || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404);
            res.end();
            return;
        }
        const types = { '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
        res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'text/html' });
        res.end(fs.readFileSync(full));
    });
}

async function withBrowser(t, run) {
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is not installed');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}; set CHROME`);
        t.skip(`Chrome not found at ${CHROME}`);
        return;
    }
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
    try {
        await run(browser, base);
    } finally {
        await browser.close();
        server.close();
    }
}

test('/mercado-pago/: choosing a province swaps the lead amounts and the table', async (t) => {
    await withBrowser(t, async (browser, base) => {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
        await page.setViewport({ width: 390, height: 800 });
        await page.goto(`${base}/mercado-pago/`, { waitUntil: 'load' });
        await page.waitForFunction(() => !document.querySelector('#tu-provincia').disabled);
        const read = () => page.evaluate(() => ({
            lead: [...document.querySelectorAll('.topic-lead .g-keep strong')].map((n) => n.textContent),
            wait: [...document.querySelectorAll('.topic-lead-wait')].map((n) => n.textContent),
            cells: [...document.querySelectorAll('.topic-table .fee-table tbody td.num')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
            current: [...document.querySelectorAll('.topic-drawer tr[aria-current="true"]')].map((r) => r.dataset.province),
            status: document.querySelector('#provincia-estado').textContent,
            overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        }));
        const before = await read();
        assert.deepEqual(before.lead, ['$92.389', '$94.676']);
        assert.deepEqual(before.wait, ['Con crédito. Si descontás lo que pierde la plata por esperar 10 días, equivale a unos $93.953 de hoy.']);
        assert.ok(before.cells[0].startsWith('3,14'));
        await page.select('#tu-provincia', 'Chaco');
        const after = await read();
        assert.deepEqual(after.lead, ['$92.861', '$95.003']);
        assert.deepEqual(after.wait, ['Con crédito. Si descontás lo que pierde la plata por esperar 10 días, equivale a unos $94.280 de hoy.']);
        assert.ok(after.cells[0].startsWith('2,94'), after.cells[0]);
        assert.deepEqual(after.current, ['Chaco', 'Chaco']);
        assert.match(after.status, /Chaco/);
        assert.equal(after.overflow, false);
        await page.select('#tu-provincia', 'Buenos Aires');
        const back = await read();
        assert.deepEqual(back.lead, before.lead, 'back to the default restores the default amounts');
        assert.deepEqual(back.wait, before.wait, 'back to the default restores the default waiting note');
        assert.deepEqual(errors, []);
        await page.close();
    });
});

test('home: the province picker sits in the Mercado Pago row, works, keeps focus and a 44 px target', async (t) => {
    await withBrowser(t, async (browser, base) => {
        for (const width of [320, 390, 1440]) {
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await page.evaluateOnNewDocument(() => localStorage.clear()); // each width starts with no remembered province
            await page.setViewport({ width, height: 900 });
            await page.goto(`${base}/`, { waitUntil: 'load' });
            await page.waitForFunction(() => document.querySelector('#tu-provincia') && !document.querySelector('#tu-provincia').disabled);
            const inRow = await page.evaluate(() => !!document.querySelector('[data-entity="mercadopago"] #tu-provincia'));
            assert.ok(inRow, `${width}px: select is in the Mercado Pago row`);
            assert.equal(await page.evaluate(() => document.querySelectorAll('.province-field').length), 0);
            const rate = () => page.evaluate(() => document.querySelector('[data-entity="mercadopago"]').textContent.replace(/\s+/g, ' '));
            const table = () => page.evaluate(() => document.querySelector('#entidad-mercadopago').textContent.replace(/\s+/g, ' '));
            const before = await rate();
            const beforeTable = await table();
            assert.match(beforeTable, /Comisiones de la provincia de Buenos Aires: elegí la tuya\./);
            assert.match(beforeTable, /3,14/);
            await page.focus('#tu-provincia');
            await page.select('#tu-provincia', 'Santa Fe');
            const after = await rate();
            const afterTable = await table();
            assert.notEqual(after, before, `${width}px: the row changes with the province`);
            assert.match(after, /3,05/);
            assert.match(afterTable, /Comisiones de Santa Fe: elegí la tuya\./);
            assert.match(afterTable, /3,05/);
            assert.match(afterTable, /6,12/);
            assert.equal(await page.evaluate(() => document.querySelector('#entidad-mercadopago .u-sub-province a').getAttribute('href')), '#tu-provincia');
            assert.equal(await page.evaluate(() => document.activeElement.id), 'tu-provincia', `${width}px: focus stays on the select`);
            assert.equal(await page.evaluate(() => document.querySelector('#tu-provincia').value), 'Santa Fe');
            const box = await page.evaluate(() => {
                const r = document.querySelector('#tu-provincia').getBoundingClientRect();
                return { h: r.height, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
            });
            assert.ok(box.h >= 44, `${width}px: hit area is ${box.h}px`);
            assert.equal(box.overflow, false, `${width}px: no sideways scroll`);
            await page.evaluate(() => {
                document.activeElement.blur();
                document.querySelector('#entidad-mercadopago .u-sub-province a').click();
            });
            await page.waitForFunction(() => location.hash === '#tu-provincia' && document.activeElement.id === 'tu-provincia');
            assert.deepEqual(errors, []);
            await page.close();
        }
    });
});

test('the picked province follows the reader between the home page and /mercado-pago/', async (t) => {
    await withBrowser(t, async (browser, base) => {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.setViewport({ width: 390, height: 800 });
        await page.goto(`${base}/`, { waitUntil: 'load' });
        await page.waitForFunction(() => document.querySelector('#tu-provincia') && !document.querySelector('#tu-provincia').disabled);
        await page.select('#tu-provincia', 'Chaco');
        // Home -> picker page.
        await page.goto(`${base}/mercado-pago/`, { waitUntil: 'load' });
        await page.waitForFunction(() => !document.querySelector('#tu-provincia').disabled);
        assert.equal(await page.evaluate(() => document.querySelector('#tu-provincia').value), 'Chaco');
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.topic-lead .g-keep strong')].map((n) => n.textContent)), ['$92.861', '$95.003']);
        // Picker page -> home.
        await page.select('#tu-provincia', 'Santa Fe');
        await page.goto(`${base}/`, { waitUntil: 'load' });
        await page.waitForFunction(() => document.querySelector('#tu-provincia') && !document.querySelector('#tu-provincia').disabled);
        await page.waitForFunction(() => document.querySelector('#tu-provincia').value === 'Santa Fe');
        assert.match(await page.evaluate(() => document.querySelector('[data-entity="mercadopago"]').textContent.replace(/\s+/g, ' ')), /3,05/);
        const restoredTable = await page.evaluate(() => document.querySelector('#entidad-mercadopago').textContent.replace(/\s+/g, ' '));
        assert.match(restoredTable, /Comisiones de Santa Fe: elegí la tuya\./);
        assert.match(restoredTable, /3,05/);
        // A value the select does not offer is ignored, and blocked storage does not break the page.
        await page.evaluate(() => localStorage.setItem('cc:provincia', 'Atlantida'));
        await page.goto(`${base}/mercado-pago/`, { waitUntil: 'load' });
        await page.waitForFunction(() => !document.querySelector('#tu-provincia').disabled);
        assert.equal(await page.evaluate(() => document.querySelector('#tu-provincia').value), 'Buenos Aires');
        assert.deepEqual(errors, []);
        await page.close();
    });
});
