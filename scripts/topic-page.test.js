'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build, buildPageHtml } = require('./build-pages');
const { PAGES, publishedPageDefs } = require('./page-registry');
const { inlineHashes } = require('./inline-hashes');
const { topicSectionHtml, drawerHtml, plainText, sharedValue, ANSWER_MAX, FACTS_VISIBLE } = require('./topic-page');
const posnet = require('./pages/posnet');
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

test('posnet page matches SEO title, description and WebPage JSON-LD', () => {
    const entities = readData();
    const page = publishedPageDefs().find((p) => p.id === 'posnet');
    const html = buildPageHtml(page, { entities, changelog: [] });
    assert.match(html, new RegExp(`<title>${posnet.TITLE.replace(/[?]/g, '\\?')}</title>`));
    assert.match(html, new RegExp(`<meta name="description" content="${posnet.DESCRIPTION.replace(/"/g, '&quot;')}">`));
    assert.match(html, /<link rel="canonical" href="https:\/\/cobrocontarjeta\.com\.ar\/posnet\/">/);
    assert.match(html, /"@type": "WebPage"/);
    assert.match(html, /"@type": "BreadcrumbList"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.match(html, new RegExp(`<h1>${posnet.H1.replace(/[?]/g, '\\?')}</h1>`));
});

test('posnet topic section order: answer, lead, verification, table, cta, then facts (no duplicate table notes)', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'posnet'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const tablePos = main.indexOf('class="topic-table"');
    const factsPos = main.indexOf('class="topic-facts"');
    assert.ok(tablePos >= 0 && factsPos > tablePos);
    const tableBlock = main.slice(tablePos, factsPos);
    assert.doesNotMatch(tableBlock, /<ul class="provider-notes">/);
});

test('posnet links to /guia/ when the guide page is published', () => {
    const entities = readData();
    const guiaPage = PAGES.find((p) => p.id === 'guia');
    assert.equal(guiaPage?.publish, true, 'registry must mark guia published for this check');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'posnet'), { entities, changelog: [] });
    assert.match(html, /class="topic-guide"/);
    assert.match(html, /href="\/guia\/"/);
});

test('posnet never writes the masculine "acreditación inmediato"', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'posnet'), { entities, changelog: [] });
    assert.doesNotMatch(html, /acreditación inmediato/);
});

test('posnet page is ad-free, states terminal fee gap, and matches data.json rates', () => {
    const entities = readData();
    const clover = entities.find((e) => e.id === 'clover');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'posnet'), { entities, changelog: [] });
    assert.doesNotMatch(html, /adsbygoogle/);
    assert.match(html, /Fiserv no publica la comisión de la terminal/);
    for (const fee of clover.fees) {
        const pct = fee.rate.match(/[\d.,]+/)?.[0]?.replace('.', ',');
        if (pct) assert.match(html, new RegExp(`${pct.replace('.', '\\.')}.*%`));
    }
    assert.deepEqual(unhashedInline(html, cspPolicy), []);
});

test('build-pages writes posnet/index.html and updates sitemap', () => {
    const entities = readData();
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    build({ entities, changelog }, { write: true, root });
    assert.ok(fs.existsSync(path.join(root, 'posnet', 'index.html')));
    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/cobrocontarjeta\.com\.ar\/posnet\/<\/loc>/);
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

test('getnet topic section order: answer, lead, verification, fee table, cta, facts, then the cuotas drawer', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'getnet'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const pos = (needle) => main.indexOf(needle);
    const order = ['class="topic-answer"', 'class="topic-lead"', 'class="provider-foot"', 'class="topic-table"', 'class="topic-cta"', 'class="topic-facts"', 'Ver las 5 opciones de cuotas sin interés'].map(pos);
    assert.ok(order.every((n) => n >= 0), `missing section: ${order}`);
    assert.deepEqual([...order].sort((x, y) => x - y), order);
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
    const ceilingLine = html.match(/Tu contrato puede tener una comisión menor/g) ?? [];
    assert.equal(ceilingLine.length, 1, 'the ceiling disclaimer appears once, under the lead amounts');
    assert.doesNotMatch(html, /Son las comisiones máximas que publica la fuente/);
    assert.match(html, /Te quedan al menos/);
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

test('mercado-pago keeps its two province tables in closed drawers, with the updated CTA, and matches data.json', () => {
    const entities = readData();
    const mp = entities.find((e) => e.id === 'mercadopago');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'mercado-pago'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const drawers = main.slice(main.indexOf('class="topic-drawers"'));
    const tables = [...drawers.matchAll(/<table class="faq-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/g)];
    assert.equal(tables.length, 2);
    for (const [, tbody] of tables) {
        assert.equal((tbody.match(/<tr>/g) || []).length, 24);
    }
    assert.doesNotMatch(drawers, /<details[^>]* open/, 'province drawers start closed');
    assert.doesNotMatch(main, /faq-table-scroll/, 'no sideways-scroll wrapper');
    for (const set of mercadoPago.TABLE_SETS) {
        assert.match(html, new RegExp(`<summary>Ver las 24 provincias: ${set.heading.replace(/[()]/g, '\\$&')}</summary>`));
        assert.match(html, new RegExp(`<caption class="sr-only">${set.ariaLabel.replace(/[():]/g, '\\$&')}</caption>`));
    }
    const captions = [...html.matchAll(/<caption class="sr-only">([^<]+)<\/caption>/g)].map((m) => m[1]);
    assert.equal(new Set(captions).size, captions.length, 'table captions must be unique');
    assert.match(html, new RegExp(`>${mercadoPago.CTA_TEXT}</a>`));
    assert.doesNotMatch(html, /Calculá cuánto te queda de una venta/);
    assert.match(html, /href="\/#tu-provincia"/);
    const provinces = require('./fees').provinces(entities);
    assert.equal(provinces.length, 24);
    for (const province of provinces) {
        const label = require('./fees').provinceLabel(province);
        const rowCount = (html.match(new RegExp(`<th scope="row">${label.replace(/[()]/g, '\\$&')}</th>`, 'g')) || []).length;
        assert.equal(rowCount, 2, `${province} should appear in both tables`);
        const debit = mp.ratesByProvince[province].find((f) => f.concept === 'Point - Débito').rate.match(/[\d.,]+/)?.[0];
        if (debit) assert.match(html, new RegExp(debit.replace('.', '[.,]')));
    }
    assert.match(html, /href="\/posnet\/"/);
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
    const answerPos = main.indexOf('class="topic-answer"');
    const leadPos = main.indexOf('class="topic-lead"');
    const footPos = main.indexOf('class="provider-foot"');
    const tablePos = main.indexOf('class="topic-table"');
    const ctaPos = main.indexOf('class="topic-cta"');
    const drawerPos = main.indexOf('class="topic-drawers"');
    assert.ok(answerPos >= 0 && leadPos > answerPos && footPos > leadPos && tablePos > footPos && ctaPos > tablePos && drawerPos > ctaPos);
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
    assert.match(html, /href="\/posnet\/"/);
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
    assert.match(html, /máximos que Payway publica/);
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

const TOPIC_IDS = ['posnet', 'mercado-pago', 'uala-bis', 'getnet', 'naranja-x', 'payway'];
const topicMain = (id) => {
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === id), { entities: readData(), changelog: [] });
    return html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
};

test('template: every provider page renders the section map in order', () => {
    const sections = [
        '<nav class="breadcrumb"', '<h1>', 'class="topic-answer"', 'class="topic-lead"', 'class="provider-foot"',
        'class="topic-table"', 'class="topic-cta"', 'class="topic-facts"', 'class="topic-guide"', 'class="topic-siblings"',
    ];
    const optional = new Set(['class="topic-facts"']);
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        const found = sections.map((needle) => ({ needle, pos: main.indexOf(needle) }));
        const present = found.filter((f) => f.pos >= 0 || !optional.has(f.needle));
        assert.ok(present.every((f) => f.pos >= 0), `${id}: missing section ${present.find((f) => f.pos < 0)?.needle}`);
        const at = present.map((f) => f.pos);
        assert.deepEqual([...at].sort((a, b) => a - b), at, `${id}: sections out of order`);
        const drawers = main.indexOf('class="topic-drawers"');
        const guide = main.indexOf('class="topic-guide"');
        const cta = main.indexOf('class="topic-cta"');
        if (drawers >= 0) assert.ok(drawers > cta && drawers < guide, `${id}: drawers sit after the cta and before the guide link`);
        assert.match(main, /<h2 id="topic-table-title" class="section-title">Comisiones de [^<]+<\/h2>/, `${id}: table H2 names the provider`);
    }
});

test('template: .topic-answer is one short sentence of at most 150 characters of plain text', () => {
    assert.equal(ANSWER_MAX, 150);
    for (const id of TOPIC_IDS) {
        const answer = topicMain(id).match(/<p class="topic-answer">([\s\S]*?)<\/p>/)[1];
        assert.ok(plainText(answer).length <= ANSWER_MAX, `${id}: answer is ${plainText(answer).length} characters`);
        assert.doesNotMatch(answer, /\d\s?%/, `${id}: rates live in the table, not in the answer`);
    }
});

test('template: an answer over 150 characters fails the build', () => {
    const base = { pageId: 'x', h1: 'H', leadHtml: '<p>lead</p>', metaHtml: '', tableTitle: 'T', tableHtml: '' };
    assert.throws(() => topicSectionHtml({ ...base, answerHtml: 'a'.repeat(151) }), /151 characters; the limit is 150/);
    assert.doesNotThrow(() => topicSectionHtml({ ...base, answerHtml: `${'a'.repeat(139)} <strong>${'b'.repeat(10)}</strong>` }));
    assert.equal(plainText('Uno&nbsp;dos <strong>tres</strong> &amp; cuatro'), 'Uno dos tres & cuatro');
});

test('template: a page without lead amounts or a table title fails the build', () => {
    const base = { pageId: 'x', h1: 'H', answerHtml: 'ok', metaHtml: '', tableHtml: '' };
    assert.throws(() => topicSectionHtml({ ...base, tableTitle: 'T' }), /needs the lead amounts/);
    assert.throws(() => topicSectionHtml({ ...base, leadHtml: '<p>l</p>' }), /needs a table title/);
});

test('template: drawerHtml makes a closed details.faq-item whose summary names its content with a count', () => {
    const html = drawerHtml({ summary: 'Ver las 5 opciones de cuotas sin interés', bodyHtml: '<p>x</p>' });
    assert.match(html, /^<details class="faq-item topic-drawer"><summary>Ver las 5 opciones de cuotas sin interés<\/summary>/);
    assert.match(drawerHtml({ summary: 'Ver 2 notas', bodyHtml: '', open: true }), /^<details class="faq-item topic-drawer" open>/);
    assert.throws(() => drawerHtml({ summary: 'Ver más', bodyHtml: '' }), /needs the count/);
    assert.throws(() => drawerHtml({ summary: 'Ver notas', bodyHtml: '' }), /needs the count/);
    assert.throws(() => drawerHtml({ summary: '', bodyHtml: '' }), /needs the count/);
});

test('template: every drawer summary on the provider pages names its content with a count', () => {
    for (const id of TOPIC_IDS) {
        const summaries = [...topicMain(id).matchAll(/<summary>([^<]*)<\/summary>/g)].map((m) => m[1]);
        for (const text of summaries) {
            assert.match(text, /\d/, `${id}: "${text}" has no count`);
            assert.doesNotMatch(text, /^Ver más$/i, `${id}: "Ver más"`);
        }
    }
});

test('template: at most 3 facts show, and bullets 4 and up share one drawer', () => {
    assert.equal(FACTS_VISIBLE, 3);
    const facts = ['a', 'b', 'c', 'd', 'e'];
    const html = topicSectionHtml({ pageId: 'x', h1: 'H', answerHtml: 'ok', leadHtml: '<p>l</p>', metaHtml: '', tableTitle: 'T', tableHtml: '', extraFacts: facts });
    const visible = html.slice(html.indexOf('class="topic-facts"'), html.indexOf('<details'));
    assert.equal((visible.match(/<li>/g) || []).length, 3);
    assert.equal((html.match(/<details/g) || []).length, 1);
    assert.match(html, /<summary>Ver 2 notas más<\/summary>/);
    const one = topicSectionHtml({ pageId: 'x', h1: 'H', answerHtml: 'ok', leadHtml: '<p>l</p>', metaHtml: '', tableTitle: 'T', tableHtml: '', extraFacts: ['a', 'b', 'c', 'd'] });
    assert.match(one, /<summary>Ver 1 nota más<\/summary>/);
    const none = topicSectionHtml({ pageId: 'x', h1: 'H', answerHtml: 'ok', leadHtml: '<p>l</p>', metaHtml: '', tableTitle: 'T', tableHtml: '', extraFacts: ['a', 'b', 'c'] });
    assert.doesNotMatch(none, /<details/);
    for (const id of TOPIC_IDS) {
        const main = topicMain(id);
        const block = main.match(/class="topic-facts"[\s\S]*?<\/section>/)?.[0] ?? '';
        const shown = block.replace(/<details[\s\S]*?<\/details>/, '');
        assert.ok((shown.match(/<li>/g) || []).length <= 3, `${id}: more than 3 facts visible`);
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
    const posnet = topicMain('posnet');
    assert.match(posnet, /<th scope="col" role="columnheader" class="term">Acreditación<\/th>/, 'terms differ, so the column stays');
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
        assert.doesNotMatch(main, /<script/i, `${id}: script in main`);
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
