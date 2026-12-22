'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build, buildPageHtml } = require('./build-pages');
const { PAGES, publishedPageDefs } = require('./page-registry');
const { inlineHashes } = require('./inline-hashes');
const { topicSectionHtml, drawerHtml, plainText, collapseSelects, sharedValue, ANSWER_MAX } = require('./topic-page');
const { RI_NOTE } = require('./topic-lead');
const { inflationSource, waitingCost, termCalendarDays } = require('./waiting-cost');
const { buildTime } = require('./verification-date');
const clover = require('./pages/clover');
const getnet = require('./pages/getnet');
const mercadoPago = require('./pages/mercado-pago');
const ualaBis = require('./pages/uala-bis');
const naranjaX = require('./pages/naranja-x');
const payway = require('./pages/payway');

const root = path.join(__dirname, '..');
const headersText = fs.readFileSync(path.join(root, '_headers'), 'utf8');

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

const cspPolicy = headersText.match(/Content-Security-Policy(?:-Report-Only)?: (.+)$/m)[1];
const readData = () => JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));

test('clover page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'clover');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${clover.TITLE.replace(/[()]/g, '\\$&')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${clover.DESCRIPTION.replace(/[()]/g, '\\$&').replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/clover\/">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/cobrocontarjeta\.com\.ar\/clover\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /"@type": "BreadcrumbList"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${clover.H1.replace(/[()]/g, '\\$&')}</h1>`));
});

test('clover page: the answer sentence gives the range of the two lead amounts', () => {
    const main = topicMain('clover');
    const keeps = [...main.matchAll(/<dd><strong>(\$[\d.]+)<\/strong><\/dd>/g)].map((m) => m[1]);
    assert.equal(keeps.length, 2);
    const [low, high] = [...keeps].sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')));
    assert.match(main, new RegExp(`<p class="topic-answer">Con Clover te quedan entre \\${low} y \\${high} de cada \\$100\\.000\\.</p>`));
    assert.match(main, /<h1>Comisiones de Clover \(Fiserv\)<\/h1>/);
});

test('clover page: lead before the table, source line under it, notes only in drawers', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'clover'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const at = ['class="topic-answer"', 'class="topic-lead"', 'class="topic-table"', 'class="provider-foot"', 'class="topic-drawers"'].map((n) => main.indexOf(n));
    assert.ok(at.every((n) => n >= 0) && [...at].sort((x, y) => x - y).join() === at.join());
    const tableBlock = main.slice(at[2], at[4]);
    assert.doesNotMatch(tableBlock, /<ul class="provider-notes">/);
});

test('clover reaches /guia/ through the header and footer links', () => {
    const entities = readData();
    const guiaPage = PAGES.find((p) => p.id === 'guia');
    assert.equal(guiaPage?.publish, true, 'registry must mark guia published for this check');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'clover'), { entities, changelog: [] });
    assert.match(html, /href="\/guia\/"/);
});

test('clover never writes the masculine "acreditación inmediato"', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'clover'), { entities, changelog: [] });
    assert.doesNotMatch(html, /acreditación inmediato/);
});

test('clover page is ad-free, states terminal fee gap, and matches data.json rates', () => {
    const entities = readData();
    const cloverEntity = entities.find((e) => e.id === 'clover');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'clover'), { entities, changelog: [] });
    assert.doesNotMatch(html, /adsbygoogle/);
    assert.match(html, /Fiserv no publica la comisión de la terminal/);
    for (const fee of cloverEntity.fees) {
        const pct = fee.rate.match(/[\d.,]+/)?.[0]?.replace('.', ',');
        if (pct) assert.match(html, new RegExp(`${pct.replace('.', '\\.')}.*%`));
    }
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('build-pages writes clover/index.html and updates sitemap', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'clover', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/clover\/<\/loc>/);
});

test('getnet page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'getnet');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${getnet.TITLE.replace(/[()]/g, '\\$&')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${getnet.DESCRIPTION.replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/getnet\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /"@type": "BreadcrumbList"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${getnet.H1}</h1>`));
});

test('getnet topic section order: answer, lead, fee table, source line, notes drawer, then the cuotas drawer', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'getnet'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const pos = (needle) => main.indexOf(needle);
    const order = ['class="topic-answer"', 'class="topic-lead"', 'class="topic-table"', 'class="provider-foot"', 'class="topic-drawers"', 'Cosas a tener en cuenta', 'Ver las 5 opciones de cuotas sin interés'];
    const at = order.map((n) => pos(n));
    assert.ok(at.every((n) => n >= 0), `missing section: ${at}`);
    assert.deepEqual([...at].sort((x, y) => x - y), at);
});

test('getnet page is ad-free, lists cuotas plans, and matches data.json rates', () => {
    const entities = readData();
    const row = entities.find((e) => e.id === 'getnet');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'getnet'), { entities, changelog: [] });
    assert.doesNotMatch(html, /adsbygoogle/);
    for (const plan of row.cuotas.plans) {
        assert.match(html, new RegExp(`${plan.cuotas} cuotas`));
    }
    for (const fee of row.fees) {
        const pct = fee.rate.match(/[\d.,]+/)?.[0]?.replace('.', ',');
        if (pct) assert.match(html, new RegExp(`${pct.replace('.', '\\.')}.*%`));
    }
    assert.match(html, /solo para cuentas en Santander/);
    assert.doesNotMatch(html, /Crédito en cuotas sin interés \(comisión \+ costo financiero/);
    const ceilingLine = html.match(/Calculado con la comisión máxima publicada\. Con tu contrato puede quedarte más\./g) ?? [];
    assert.equal(ceilingLine.length, 1, 'the ceiling disclaimer appears once, under the lead amounts');
    assert.doesNotMatch(html, /Son las comisiones máximas que publica la fuente/);
    assert.doesNotMatch(html, /Te quedan al menos/);
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('build-pages writes getnet/index.html and updates sitemap', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'getnet', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/getnet\/<\/loc>/);
});

test('mercado-pago page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'mercado-pago');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${mercadoPago.TITLE.replace(/[()]/g, '\\$&')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${mercadoPago.DESCRIPTION.replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/mercado-pago\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${mercadoPago.H1}</h1>`));
});

test('mercado-pago keeps its two province tables in closed drawers and matches data.json', () => {
    const entities = readData();
    const mp = entities.find((e) => e.id === 'mercadopago');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'mercado-pago'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const drawers = main.slice(main.indexOf('class="topic-drawers"'));
    const tables = [...drawers.matchAll(/<table class="faq-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/g)];
    assert.equal(tables.length, 3, 'two province tables, then the cuotas table');
    for (const [, tbody] of tables.slice(0, 2)) {
        assert.equal((tbody.match(/<tr\b/g) || []).length, 24);
    }
    assert.equal((tables[2][1].match(/<tr\b/g) || []).length, mp.cuotas.plans.length, 'one cuotas row per published plan');
    assert.doesNotMatch(drawers, /<details[^>]* open/, 'province drawers start closed');
    assert.doesNotMatch(main, /faq-table-scroll/, 'no sideways-scroll wrapper');
    for (const set of mercadoPago.TABLE_SETS) {
        assert.match(html, new RegExp(`<summary>Comisión según tu provincia: ${set.heading.replace(/[()]/g, '\\$&')}</summary>`));
        assert.match(html, new RegExp(`<caption class="sr-only">${set.ariaLabel.replace(/[():]/g, '\\$&')}</caption>`));
    }
    const captions = [...html.matchAll(/<caption class="sr-only">([^<]+)<\/caption>/g)].map((m) => m[1]);
    assert.equal(new Set(captions).size, captions.length, 'table captions must be unique');
    assert.doesNotMatch(html, /Calculá cuánto te queda de una venta/);
    assert.doesNotMatch(html, /href="\/#tu-provincia"/, 'the picker is on the page, no link to the home select');
    // The picker sits in the answer, disabled until the script runs, and the payload carries every province.
    const answer = main.match(/<p class="topic-answer">([\s\S]*?)<\/p>/)[1];
    const select = answer.match(/<select id="tu-provincia"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(select && /aria-label="Tu provincia"/.test(select[0]) && /disabled/.test(select[0]));
    assert.equal((select[1].match(/<option /g) || []).length, 24);
    assert.match(select[1], /^<option value="Buenos Aires" selected>Provincia de Buenos Aires<\/option><option value="Ciudad de Buenos Aires">CABA<\/option>/);
    assert.match(html, /<script src="\/scripts\/mercado-pago-province\.js"/);
    const { default: defaultProvince, provinces: payload } = JSON.parse(html.match(/<script type="application\/json" id="provincias-mp">([\s\S]*?)<\/script>/)[1]);
    assert.equal(defaultProvince, 'Buenos Aires');
    assert.equal(Object.keys(payload).length, 24);
    const lead = main.match(/<div class="topic-lead"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? main;
    for (const cell of payload['Buenos Aires'].keep) assert.ok(lead.includes(cell), `default lead shows ${cell}`);
    assert.deepEqual(payload['Buenos Aires'].keep, ['$92.389', '$94.676']);
    assert.deepEqual(payload['Buenos Aires'].wait, ['Con crédito. Si descontás lo que pierde la plata por esperar 10 días, equivale a unos $93.953 de hoy.']);
    assert.equal(payload['Buenos Aires'].cells.length, 4);
    assert.match(html, /<p class="sr-only" id="provincia-estado" role="status"><\/p>/);
    const provinces = require('./fees').provinces(entities);
    assert.equal(provinces.length, 24);
    for (const province of provinces) {
        const label = require('./fees').provinceLabel(province);
        const rowCount = (html.match(new RegExp(`<tr data-province="${province}"><th scope="row">${label.replace(/[()]/g, '\\$&')}</th>`, 'g')) || []).length;
        assert.equal(rowCount, 2, `${province} should appear in both tables`);
        const debit = mp.ratesByProvince[province].find((f) => f.concept === 'Point - Débito').rate.match(/[\d.,]+/)?.[0];
        if (debit) assert.match(html, new RegExp(debit.replace('.', '[.,]')));
    }
    assert.match(html, /href="\/clover\/"/);
    assert.match(html, /href="\/guia\/"/);
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('mercado-pago province tables fit the viewport with every drawer open', async (t) => {
    let puppeteer;
    try {
        puppeteer = require('puppeteer-core');
    } catch {
        puppeteer = null;
    }
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is not installed');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}`);
        t.skip(`Chrome not found at ${CHROME}`);
        return;
    }
    const http = require('http');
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
    const base = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: true,
        args: ['--no-sandbox', '--font-render-hinting=none'],
    });
    const widths = [320, 360, 390, 1440];
    try {
        for (const w of widths) {
            const page = await browser.newPage();
            await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1 });
            await page.goto(`${base}mercado-pago/index.html`, { waitUntil: 'networkidle0', timeout: 60000 });
            await page.evaluate(() => document.fonts.ready);
            await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
            const metrics = await page.evaluate(() => {
                const vw = document.documentElement.clientWidth;
                const edgeViolations = [];
                const within = (right, limit, label) => {
                    if (right > limit + 1) edgeViolations.push({ label, right, limit });
                };
                document.querySelectorAll('.faq-table-scroll').forEach((wrap, wi) => {
                    const contentRight = wrap.getBoundingClientRect().left + wrap.scrollWidth;
                    wrap.querySelectorAll('th, td').forEach((cell, ci) => {
                        within(cell.getBoundingClientRect().right, contentRight, `table ${wi} cell ${ci}`);
                        within(cell.getBoundingClientRect().right, vw, `table ${wi} cell ${ci} viewport`);
                    });
                });
                return {
                    scrollWidth: document.documentElement.scrollWidth,
                    clientWidth: document.documentElement.clientWidth,
                    overflowingTables: [...document.querySelectorAll('.faq-table-scroll')].filter(
                        (el) => el.scrollWidth > el.clientWidth
                    ).map((el) => ({
                        table: el.getAttribute('aria-label'),
                        scrollWidth: el.scrollWidth,
                        clientWidth: el.clientWidth,
                    })),
                    edgeViolationCount: edgeViolations.length,
                };
            });
            assert.equal(metrics.scrollWidth, metrics.clientWidth, `page horizontal scroll at ${w}px`);
            assert.deepEqual(metrics.overflowingTables, [], `table overflow at ${w}px`);
            assert.equal(metrics.edgeViolationCount, 0, `clipped cells at ${w}px`);
            await page.close();
        }
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
});

test('build-pages writes mercado-pago/index.html and sitemap entry', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'mercado-pago', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/mercado-pago\/<\/loc>/);
});

test('uala-bis page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'uala-bis');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${ualaBis.TITLE.replace(/[()]/g, '\\$&')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${ualaBis.DESCRIPTION.replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/uala-bis\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /"@type": "BreadcrumbList"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${ualaBis.H1.replace(/:/g, ':')}</h1>`));
});

test('uala-bis topic section order and cuotas drawer', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'uala-bis'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const at = ['class="topic-answer"', 'class="topic-lead"', 'class="topic-table"', 'class="provider-foot"', 'class="topic-drawers"'].map((n) => main.indexOf(n));
    assert.ok(at.every((n) => n >= 0) && [...at].sort((x, y) => x - y).join() === at.join());
    assert.match(main, /<summary>Ver las 5 opciones de cuotas sin interés<\/summary>/);
    assert.match(main, /2 cuotas/);
    assert.match(main, /12 cuotas/);
    assert.doesNotMatch(main, /<th scope="col">Acreditación<\/th>[\s\S]*cuotas/, 'cuotas table has no Acreditación column');
    assert.doesNotMatch(html, /adsbygoogle/);
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('uala-bis rates match data.json', () => {
    const entities = readData();
    const uala = entities.find((e) => e.id === 'uala');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'uala-bis'), { entities, changelog: [] });
    for (const fee of uala.fees) {
        const pct = fee.rate.match(/[\d.,]+/)?.[0]?.replace('.', ',');
        if (pct) assert.match(html, new RegExp(`${pct.replace('.', '\\.')}.*%`));
    }
});

test('build-pages writes uala-bis/index.html and updates sitemap', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'uala-bis', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/uala-bis\/<\/loc>/);
});

test('naranja-x page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'naranja-x');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${naranjaX.TITLE.replace(/[()]/g, '\\$&')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${naranjaX.DESCRIPTION.replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/naranja-x\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /"@type": "BreadcrumbList"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${naranjaX.H1}</h1>`));
});

test('naranja-x page is ad-free, links siblings and matches data.json rates', () => {
    const entities = readData();
    const nx = entities.find((e) => e.id === 'naranjax');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'naranja-x'), { entities, changelog: [] });
    assert.doesNotMatch(html, /adsbygoogle/);
    assert.match(html, /href="\/clover\/"/);
    assert.match(html, /href="\/guia\/"/);
    assert.match(html, /href="https:\/\/www\.naranjax\.com\/codigo-qr-comercios"/);
    for (const fee of nx.fees) {
        const pct = fee.rate.match(/[\d.,]+/)?.[0]?.replace('.', ',');
        if (pct) assert.match(html, new RegExp(`${pct.replace('.', '\\.')}.*%`));
    }
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('build-pages writes naranja-x/index.html and lists it in sitemap', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'naranja-x', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/naranja-x\/<\/loc>/);
});

test('payway page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'payway');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${payway.TITLE.replace(/[()]/g, '\\$&')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${payway.DESCRIPTION.replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/payway\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /"@type": "BreadcrumbList"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${payway.H1}</h1>`));
});

test('payway page is ad-free, cites Payway maxima not BNA contract, and matches data.json rates', () => {
    const entities = readData();
    const bna = entities.find((e) => e.id === 'bna');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'payway'), { entities, changelog: [] });
    assert.doesNotMatch(html, /adsbygoogle/);
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    assert.ok(main.includes('Calculado con la comisión máxima publicada. Con tu contrato puede quedarte más.'), 'main states the figures are a ceiling');
    assert.doesNotMatch(html, /Los números son los máximos/, 'the maximums disclaimer is not repeated in the notes');
    assert.doesNotMatch(html, /class="provider-name">Payway \(vía BNA\)/);
    for (const fee of bna.fees) {
        const pct = fee.rate.match(/[\d.,]+/)?.[0]?.replace('.', ',');
        if (pct) assert.match(html, new RegExp(`${pct.replace('.', '\\.')}.*%`));
    }
    assert.match(html, /Costos de cuotas vigentes desde el 30 de mar de 2026/);
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('build-pages writes payway/index.html and lists it in sitemap', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'payway', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/payway\/<\/loc>/);
});

test('home Payway FAQ links to /payway/ in visible copy and JSON-LD', () => {
    const { build } = require('./prerender');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const { html: out } = build(readData(), html);
    const faqBlock = out.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    assert.match(faqBlock, /href="\/payway\/">Ver todas las comisiones de Payway<\/a>/);
    const ld = JSON.parse(out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const paywayFaq = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity
        .find((q) => q.name === '¿Cuáles son las comisiones de Payway si adherís por Banco Nación?');
    assert.match(paywayFaq.acceptedAnswer.text, /Ver todas las comisiones de Payway/);
});

// ---- Shared template (#161): one layout for the six provider pages.

const TOPIC_IDS = ['clover', 'mercado-pago', 'uala-bis', 'getnet', 'naranja-x', 'payway'];
const topicMain = (id) => {
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === id), { entities: readData(), changelog: [] });
    return html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
};

test('template: every provider page renders breadcrumb, H1, answer, lead, table, source line, drawers, in that order', () => {
    const sections = ['<nav class="breadcrumb"', '<h1>', 'class="topic-answer"', 'class="topic-lead"', 'class="topic-table"', 'class="provider-foot"', 'class="topic-drawers"'];
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        const at = sections.map((needle) => main.indexOf(needle));
        assert.ok(at.every((n) => n >= 0), `${id}: missing section ${sections[at.findIndex((n) => n < 0)]}`);
        assert.deepEqual([...at].sort((a, b) => a - b), at, `${id}: sections out of order`);
        assert.match(main, /<h2 id="topic-table-title" class="sr-only">Comisiones de [^<]+<\/h2>/, `${id}: table H2 names the provider`);
        for (const gone of ['topic-cta', 'topic-guide', 'topic-siblings', 'topic-facts', 'Otras comisiones por tema', 'Qué más hay que saber']) {
            assert.doesNotMatch(main, new RegExp(gone), `${id}: "${gone}" is stripped; the header and footer carry those links`);
        }
    }
});

test('template: .topic-answer is one short sentence of at most 150 characters of plain text', () => {
    assert.equal(ANSWER_MAX, 150);
    for (const id of TOPIC_IDS) {
        const answer = topicMain(id).match(/<p class="topic-answer">([\s\S]*?)<\/p>/)[1];
        const text = plainText(collapseSelects(answer));
        assert.ok(text.length <= ANSWER_MAX, `${id}: answer is ${text.length} characters`);
        assert.doesNotMatch(answer, /\d\s?%/, `${id}: rates live in the table, not in the answer`);
    }
});

test('template: an answer over 150 characters fails the build', () => {
    const base = { pageId: 'x', h1: 'H', leadHtml: '<p>lead</p>', metaHtml: '', providerName: 'X', tableHtml: '' };
    assert.throws(() => topicSectionHtml({ ...base, answerHtml: 'a'.repeat(151) }), /151 characters; the limit is 150/);
    assert.doesNotThrow(() => topicSectionHtml({ ...base, answerHtml: `${'a'.repeat(139)} <strong>${'b'.repeat(10)}</strong>` }));
    assert.equal(plainText('Uno&nbsp;dos <strong>tres</strong> &amp; cuatro'), 'Uno dos tres & cuatro');
});

test('template: a page without lead amounts or a provider name fails the build', () => {
    const base = { pageId: 'x', h1: 'H', answerHtml: 'ok', metaHtml: '', tableHtml: '' };
    assert.throws(() => topicSectionHtml({ ...base, providerName: 'X' }), /needs the lead amounts/);
    assert.throws(() => topicSectionHtml({ ...base, leadHtml: '<p>l</p>' }), /needs a provider name/);
});

test('template: drawerHtml makes a closed details.faq-item whose summary names its content', () => {
    const html = drawerHtml({ summary: 'Ver las 5 opciones de cuotas sin interés', bodyHtml: '<p>x</p>' });
    assert.match(html, /^<details class="faq-item topic-drawer"><summary>Ver las 5 opciones de cuotas sin interés<\/summary>/);
    assert.match(drawerHtml({ summary: 'Ver 2 notas', bodyHtml: '', open: true }), /^<details class="faq-item topic-drawer" open>/);
    assert.throws(() => drawerHtml({ summary: 'Ver más', bodyHtml: '' }), /not "Ver más"/);
    assert.throws(() => drawerHtml({ summary: '', bodyHtml: '' }), /names what is inside/);
});

test('template: every drawer summary on the provider pages names its content', () => {
    for (const id of TOPIC_IDS) {
        const summaries = [...topicMain(id).matchAll(/<summary>([^<]*)<\/summary>/g)].map((m) => m[1]);
        for (const text of summaries) {
            assert.ok(text.length > 8, `${id}: "${text}" is too short to name its content`);
            assert.doesNotMatch(text, /^Ver más$/i, `${id}: "Ver más"`);
        }
    }
});

test('template: every note sits in one closed drawer that starts with the responsable inscripto sentence', () => {
    const base = { pageId: 'x', h1: 'H', answerHtml: 'ok', leadHtml: '<p>l</p>', metaHtml: '', providerName: 'Prov', tableHtml: '' };
    const html = topicSectionHtml({ ...base, extraFacts: ['a', 'b', 'c', 'd'] });
    assert.match(html, /<summary>Cosas a tener en cuenta<\/summary>/);
    assert.equal((html.match(/<details/g) || []).length, 1);
    assert.doesNotMatch(html, /<details[^>]* open/);
    assert.ok(html.indexOf(RI_NOTE) < html.indexOf('<li>a</li>'));
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        assert.match(main, /<summary>Cosas a tener en cuenta<\/summary>/, `${id}: notes drawer`);
        assert.ok(main.indexOf(RI_NOTE) >= 0, `${id}: responsable inscripto sentence`);
        assert.equal((main.match(/<summary>Cosas a tener en cuenta<\/summary>/g) || []).length, 1, `${id}: one notes drawer`);
        assert.doesNotMatch(main.replace(/<details[\s\S]*?<\/details>/g, ''), /provider-notes/, `${id}: notes are not shown outside a drawer`);
    }
});

test('template: no provider table has more than 3 columns', () => {
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        const tables = [...main.matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => m[0]);
        assert.ok(tables.length >= 1, `${id}: has a table`);
        for (const table of tables) {
            for (const row of table.match(/<tr[\s\S]*?<\/tr>/g)) {
                const cells = [...row.matchAll(/<t[hd]\b([^>]*)>/g)]
                    .reduce((n, m) => n + Number(m[1].match(/colspan="(\d+)"/)?.[1] ?? 1), 0);
                assert.ok(cells <= 3, `${id}: a row has ${cells} columns`);
            }
        }
    }
});

test('template: a column that repeats one value on every row is dropped and printed once in the caption', () => {
    assert.equal(sharedValue(['Inmediata', 'Inmediata', 'Inmediata']), 'Inmediata');
    assert.equal(sharedValue(['Inmediata', '1 día hábil']), null);
    assert.equal(sharedValue(['Inmediata']), null, 'a single row has nothing to share');
    assert.equal(sharedValue(['', '']), null);
    const naranja = topicMain('naranja-x');
    assert.doesNotMatch(naranja, /<th scope="col" role="columnheader" class="term">Acreditación<\/th>/);
    assert.match(naranja, /<caption class="g-caption">Acreditación en todos los medios: en el momento\.<\/caption>/);
    const cloverMain = topicMain('clover');
    assert.match(cloverMain, /<th scope="col" role="columnheader" class="term">Acreditación<\/th>/, 'terms differ, so the column stays');
    const getnet = topicMain('getnet');
    assert.match(getnet, /<caption class="g-caption">Cuotas sin interés de Getnet\. Acreditación: en [^<]+\.<\/caption>/);
    const cuotas = getnet.match(/Ver las 5 opciones[\s\S]*?<\/table>/)[0];
    assert.equal((cuotas.match(/<th scope="col"/g) || []).length, 2, 'cuotas table: Plan and one cost column');
});

test('template: no style attribute, inline handler or inline script in the page body', () => {
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        assert.doesNotMatch(main, /\sstyle=/, `${id}: style attribute`);
        assert.doesNotMatch(main, /\son[a-z]+=/i, `${id}: inline handler`);
        assert.doesNotMatch(main, /<script(?![^>]*type="application\/json")/i, `${id}: executable script in main`);
    }
});

test('template: the lead is two amounts with no switcher and no :has() rule', () => {
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        const dl = main.match(/<dl class="g-keep">([\s\S]*?)<\/dl>/)[1];
        assert.equal((dl.match(/<div>/g) || []).length, 2, `${id}: two lead amounts`);
        assert.doesNotMatch(main, /type="radio"|segmented|<fieldset/, `${id}: no switcher`);
    }
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    assert.doesNotMatch(css.match(/\.topic-[^{]*\{[^}]*\}/g).join('\n'), /:has\(/);
});

// Gaps found against #162, #163, #165 and #167.

const plansOf = (id) => readData().find((e) => e.id === id).cuotas.plans.map((plan) => plan.cuotas);
const cuotasDrawer = (id) => topicMain(id).match(/<details[^>]*><summary>Ver las \d+ opciones de cuotas sin interés<\/summary>[\s\S]*?<\/details>/)?.[0] ?? '';

test('cuotas drawers: clover, mercado-pago, payway, getnet and uala-bis list every published plan, closed', () => {
    for (const [page, entityId] of [['clover', 'clover'], ['mercado-pago', 'mercadopago'], ['payway', 'bna'], ['getnet', 'getnet'], ['uala-bis', 'uala']]) {
        const drawer = cuotasDrawer(page);
        assert.ok(drawer, `${page}: cuotas drawer`);
        assert.doesNotMatch(drawer, /^<details[^>]* open/, `${page}: closed`);
        const plans = plansOf(entityId);
        assert.match(drawer, new RegExp(`Ver las ${plans.length} opciones`));
        for (const n of plans) assert.match(drawer, new RegExp(`<th scope="row">${n} cuotas</th>`), `${page}: ${n} cuotas`);
        assert.equal((drawer.match(/<th scope="row">/g) || []).length, plans.length, `${page}: no extra rows`);
        assert.doesNotMatch(topicMain(page).replace(/<details[\s\S]*?<\/details>/g, ''), /Crédito en cuotas sin interés \(/, `${page}: the old cuotas bullet is gone`);
    }
});

test('cuotas drawers hold the cuotas notes, and the notes drawer no longer repeats them', () => {
    assert.match(cuotasDrawer('clover'), /Monotributistas: 2 y 3 cuotas sin costo financiero/);
    assert.match(cuotasDrawer('mercado-pago'), /Costos de cuotas vigentes desde el 10 de febrero de 2026/);
    assert.match(cuotasDrawer('payway'), /Costos de cuotas vigentes desde el 30 de mar de 2026/);
    assert.match(cuotasDrawer('payway'), /Cuotas MiPyME/);
    assert.match(cuotasDrawer('getnet'), /hasta 3,06\s%\s\+\sIVA/);
    for (const page of ['clover', 'mercado-pago', 'payway', 'getnet']) {
        const outside = topicMain(page).replace(cuotasDrawer(page), '');
        assert.doesNotMatch(outside, /Costos de cuotas vigentes|Cuotas MiPyME|2 y 3 cuotas sin costo|hasta 3,06\s%/, `${page}: cuotas notes live in the cuotas drawer`);
    }
});

test('clover and payway: the monotributista line gives the full deposit and the wait as a separate note', () => {
    const inflation = inflationSource().monthly;
    for (const [page, entityId] of [['clover', 'clover'], ['payway', 'bna']]) {
        const entity = readData().find((e) => e.id === entityId);
        const debit = entity.fees.find((f) => /Débito/.test(f.concept));
        const expected = Math.round(100000 - waitingCost(100000, termCalendarDays(debit.term), inflation));
        const pesosText = `$${String(expected).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
        assert.match(topicMain(page), new RegExp(`<p class="topic-lead-note topic-lead-fork">Si sos monotributista, el débito cuesta 0&nbsp;%\\. Te quedan&nbsp;\\$100\\.000\\. Si descontás lo que pierde la plata por esperar 1 día hábil, equivale a unos \\${pesosText} de hoy\\.</p>`), page);
    }
    assert.doesNotMatch(topicMain('getnet'), /Si sos monotributista/);
});

test('clover: "Fiserv no publica la comisión de la terminal" is visible under the table, not in a drawer', () => {
    const main = topicMain('clover');
    assert.match(main, /<p class="topic-terminal">Fiserv no publica la comisión de la terminal\.<\/p>/);
    assert.equal((main.replace(/<details[\s\S]*?<\/details>/g, '').match(/Fiserv no publica/g) || []).length, 1);
    assert.equal((main.match(/Fiserv no publica/g) || []).length, 1, 'said once');
});

test('getnet: the terminal line shows the price, the cut-off and its own verification date from fuentes.json', () => {
    const main = topicMain('getnet');
    const sources = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'guia-costos', 'fuentes.json'), 'utf8'));
    const cutoff = sources.getnet_terminal.vigente.match(/\d{4}-\d{2}-\d{2}/)[0];
    const promo = buildTime(readData()) > new Date(`${cutoff}T23:59:59-03:00`).getTime()
        ? 'La bonificación de 12 meses era para altas hasta el 31 de dic de 2026.'
        : 'Los primeros 12 meses son gratis si te das de alta hasta el 31 de dic de 2026.';
    const line = `<p class="topic-terminal">La terminal de Getnet cuesta $51.500 + IVA por mes. ${promo} Verificado el 10 de dic de 2026.</p>`;
    assert.ok(main.includes(line), line);
});

test('payway: the terminal line links to the guide section and prints no price', () => {
    const main = topicMain('payway');
    assert.match(main, /<p class="topic-terminal">La terminal tiene un costo mensual aparte\. <a href="\/guia\/#4-costos-fijos-y-letra-chica">Ver costos fijos<\/a>\.<\/p>/);
    assert.doesNotMatch(main, /\$6\.100/);
    const guide = fs.readFileSync(path.join(root, 'guia', 'index.html'), 'utf8');
    assert.match(guide, /id="4-costos-fijos-y-letra-chica"/, 'the anchor exists on the guide');
});

test('mercado-pago: the spread line is recomputed from ratesByProvince', () => {
    const entities = readData();
    const fees = require('./fees');
    const mp = entities.find((e) => e.id === 'mercadopago');
    const ranges = [['crédito al instante', 'En el momento'], ['crédito a 10 días', '10 días']].map(([name, term]) => {
        const keeps = Object.values(mp.ratesByProvince).map((rows) => {
            const fee = rows.find((f) => f.concept === 'Point - Crédito' && f.term === term);
            const rate = Math.max(...fees.parseRates(fee.rate));
            const commission = 100000 * (rate / 100) * (fees.lacksIVA(fee) ? 1 : 1.21);
            return Math.round(100000 - commission);
        });
        return { name, low: Math.min(...keeps), high: Math.max(...keeps) };
    });
    const { name, low, high } = ranges.sort((a, b) => (b.high - b.low) - (a.high - a.low))[0];
    const money = (n) => `$${n.toLocaleString('es-AR')}`;
    const line = `En otras provincias la diferencia es de hasta ${money(high - low)} por cada $100.000 (${name}: de ${money(low)} a ${money(high)}).`;
    assert.ok(topicMain('mercado-pago').includes(line), line);
});

test('every topic page with a cuotas source links it inside the cuotas drawer', () => {
    const entities = readData();
    const slugs = { mercadopago: 'mercado-pago', bna: 'payway', clover: 'clover', uala: 'uala-bis', getnet: 'getnet', naranjax: 'naranja-x' };
    for (const [id, slug] of Object.entries(slugs)) {
        const { cuotas } = entities.find((e) => e.id === id);
        if (!cuotas?.url || !cuotas.plans?.length) continue;
        const drawer = topicMain(slug).match(/<summary>Ver las \d+ opciones de cuotas sin interés<\/summary>[\s\S]*?<\/details>/)?.[0] ?? '';
        assert.ok(drawer.includes(`<a href="${cuotas.url}" rel="noopener" target="_blank">Fuente</a>`), slug);
    }
});
