'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build } = require('./build-pages');
const { guideMarkdown } = require('./pages/guia');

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