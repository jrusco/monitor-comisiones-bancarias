'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build } = require('./build-pages');
const { guideMarkdown, SEO_TITLE, pageMeta } = require('./pages/guia');

const root = path.join(__dirname, '..');

test('published guia HTML matches guide markdown figures', () => {
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    const out = build({ entities, changelog }, { write: false, root });
    const html = out.pages.guia;
    assert.ok(html, 'guia page must be built');
    const md = guideMarkdown(root);
    const figures = [...md.matchAll(/\d+[.,]\d+\s*%/g)].map((m) => m[0].replace(/\s+/g, ' '));
    assert.ok(figures.length > 10, 'fixture markdown should contain rate figures');
    for (const fig of figures.slice(0, 40)) {
        const compact = fig.replace(' ', '\u00a0');
        assert.ok(html.includes(fig) || html.includes(compact), `missing figure ${fig}`);
    }
    assert.doesNotMatch(html, /el monitor/i);
    assert.doesNotMatch(html, /⚠️/);
    assert.match(html, /application\/ld\+json/);
    assert.match(html, /"@type":\s*"Article"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.doesNotMatch(html, /&lt;https:\/\//);
    assert.doesNotMatch(html, /<code>data\.json<\/code>/);
    assert.doesNotMatch(html, /aria-label="Tabla"/);
    assert.doesNotMatch(html, /<title>[^<]+ · cobrocontarjeta\.com\.ar<\/title>/);
    assert.doesNotMatch(html, /Vigente: 20\d{2}-\d{2}-\d{2}/);
    assert.doesNotMatch(html, /<td>20\d{2}-\d{2}-\d{2}<\/td>/);
    const main = html.match(/<main[\s\S]*<\/main>/)?.[0] || html;
    const bodyText = main
        .replace(/<script[\s\S]*?<\/script>/g, '')
        .replace(/<time[^>]*datetime="[^"]*"[^>]*>/g, '<time>')
        .replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(bodyText, /\b20\d{2}-\d{2}-\d{2}\b/);
    const tableLabels = [...html.matchAll(/faq-table-scroll[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(tableLabels).size, tableLabels.length, `duplicate table labels: ${tableLabels.join(' | ')}`);
    const datosAl = html.match(/class="guide-meta">Datos al/g) || [];
    assert.equal(datosAl.length, 1, 'guide date line should appear once near the top');
    assert.doesNotMatch(html, /<p><strong>Datos al /);
});

test('guide page title omits the domain suffix', () => {
    const meta = pageMeta();
    assert.equal(meta.title, SEO_TITLE);
    assert.doesNotMatch(meta.title, /cobrocontarjeta\.com\.ar/);
});

test('whole-word banned terms do not appear in the published guide prose', () => {
    const raw = guideMarkdown(root);
    const text = raw
        .replace(/\[\^[^\]]+\]/g, '')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[`*_]/g, '');
    for (const term of ['tarifa', 'tarifas', 'arancel', 'aranceles']) {
        assert.doesNotMatch(text, new RegExp(`\\b${term}\\b`, 'i'), term);
    }
});