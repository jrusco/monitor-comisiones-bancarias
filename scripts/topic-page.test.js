'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build, buildPageHtml } = require('./build-pages');
const { PAGES, publishedPageDefs } = require('./page-registry');
const { inlineHashes } = require('./inline-hashes');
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

test('posnet topic section order: answer, verification, table, then facts (no duplicate table notes)', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'posnet'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const answerPos = main.indexOf('class="topic-answer"');
    const footPos = main.indexOf('class="provider-foot"');
    const tablePos = main.indexOf('class="topic-table"');
    const factsPos = main.indexOf('class="topic-facts"');
    assert.ok(answerPos >= 0 && footPos > answerPos && tablePos > footPos && factsPos > tablePos);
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

test('posnet direct answer uses feminine acreditación inmediata', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'posnet'), { entities, changelog: [] });
    assert.match(html, /acreditación inmediata/);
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

test('getnet topic section order: answer, verification, fee table, cuotas, then facts', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'getnet'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const answerPos = main.indexOf('class="topic-answer"');
    const footPos = main.indexOf('class="provider-foot"');
    const tablePos = main.indexOf('class="topic-table"');
    const cuotasPos = main.indexOf('class="topic-cuotas"');
    const ctaPos = main.indexOf('class="topic-cta"');
    const factsPos = main.indexOf('class="topic-facts"');
    assert.ok(answerPos >= 0 && footPos > answerPos && tablePos > footPos);
    assert.ok(cuotasPos > tablePos && ctaPos > cuotasPos && factsPos > ctaPos);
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
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const facts = main.slice(main.indexOf('class="topic-facts"'));
    assert.match(facts, /Son las comisiones máximas que publica la fuente/);
    const maxPublishedNote = html.match(/Son las comisiones máximas que publica la fuente/g) ?? [];
    assert.equal(maxPublishedNote.length, 1, 'maximum-published note should appear once, in Qué más hay que saber');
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

test('mercado-pago uses two stacked province tables, updated CTA, and matches data.json', () => {
    const entities = readData();
    const mp = entities.find((e) => e.id === 'mercadopago');
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'mercado-pago'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const tableBlock = main.slice(main.indexOf('class="topic-table"'));
    const tables = [...tableBlock.matchAll(/<table class="faq-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/g)];
    assert.equal(tables.length, 2);
    for (const [, tbody] of tables) {
        assert.equal((tbody.match(/<tr>/g) || []).length, 24);
    }
    for (const set of mercadoPago.TABLE_SETS) {
        assert.match(html, new RegExp(`<h2 class="topic-table-title">${set.heading.replace(/[()]/g, '\\$&')}</h2>`));
        assert.match(html, new RegExp(`aria-label="${set.ariaLabel.replace(/[():]/g, '\\$&')}"`));
    }
    const labels = [...html.matchAll(/aria-label="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((l) => l.startsWith('Mercado Pago:'));
    assert.equal(new Set(labels).size, labels.length, 'province table aria-labels must be unique');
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

test('mercado-pago province tables fit the viewport without horizontal overflow', async (t) => {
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

test('uala-bis topic section order and cuotas table', () => {
    const entities = readData();
    const html = buildPageHtml(publishedPageDefs().find((p) => p.id === 'uala-bis'), { entities, changelog: [] });
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? '';
    const answerPos = main.indexOf('class="topic-answer"');
    const footPos = main.indexOf('class="provider-foot"');
    const tablePos = main.indexOf('class="topic-table"');
    const ctaPos = main.indexOf('class="topic-cta"');
    const factsPos = main.indexOf('class="topic-facts"');
    const cuotasPos = main.indexOf('class="topic-cuotas"');
    assert.ok(answerPos >= 0 && footPos > answerPos && tablePos > footPos && ctaPos > tablePos);
    assert.ok(cuotasPos > tablePos && ctaPos > cuotasPos);
    if (factsPos >= 0) assert.ok(factsPos > ctaPos);
    assert.match(main, /topic-cuotas/);
    assert.match(main, /2 cuotas/);
    assert.match(main, /12 cuotas/);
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