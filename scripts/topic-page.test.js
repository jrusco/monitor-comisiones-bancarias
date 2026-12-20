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
    const maxPublishedNote = html.match(/Son las comisiones máximas que publica la fuente/g) ?? [];
    assert.equal(maxPublishedNote.length, 1, 'maximum-published note should appear once, under the fee table');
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