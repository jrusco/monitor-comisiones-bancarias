'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ui = require('./guide-components');

const root = path.join(__dirname, '..');

test('receipt: line items add up to the sale and the label names every amount', () => {
    const { html, keep } = ui.receipt({
        titleHtml: 'Cobrás en el momento',
        sale: 100000,
        items: [
            { name: 'comisión', cls: 'fee', labelHtml: 'Comisión', amount: 6290 },
            { name: 'IVA', cls: 'iva', labelHtml: 'IVA', amount: 1321 },
            { name: 'costo de esperar', cls: 'wait', labelHtml: 'Espera', amount: 0 },
        ],
    });
    assert.equal(keep, 92389);
    assert.match(html, /role="img" aria-label="De \$100\.000: te quedan \$92\.389; comisión \$6\.290; IVA \$1\.321\."/);
    assert.doesNotMatch(html, /seg-wait/, 'a zero amount draws no segment');
    assert.match(html, /<dd>\$0<\/dd>/);
    assert.match(html, /Te quedan <strong>\$92\.389<\/strong>/);
    assert.doesNotMatch(html, /style=/);
});

test('widthClass clamps to 1..100 so a small segment stays visible', () => {
    assert.equal(ui.widthClass(0), 'g-w-1');
    assert.equal(ui.widthClass(0.2), 'g-w-1');
    assert.equal(ui.widthClass(36.6), 'g-w-37');
    assert.equal(ui.widthClass(180), 'g-w-100');
});

test('rankList tags only the row marked best and never an incomplete one', () => {
    const html = ui.rankList([
        { name: 'A', totalText: '$1', widthPercent: 10, subText: 'x', best: true },
        { name: 'B', totalText: '$9 + terminal', widthPercent: 90, subText: 'y', noteText: 'Falta sumar la terminal.' },
    ]);
    assert.equal((html.match(/Menor costo/g) || []).length, 1);
    assert.match(html, /g-rank-bar" aria-hidden="true"><span class="g-w-10">/);
    assert.match(html, /Falta sumar la terminal\./);
});

test('case switcher: two groups nest outputs by the first group, every combination in the HTML', () => {
    const groups = [
        { name: 'sit', legend: 'S', options: [{ key: 'mono', label: 'M' }, { key: 'ri', label: 'R' }] },
        { name: 'com', legend: 'C', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }] },
    ];
    const seen = [];
    const sw = ui.caseSwitcher({ groups, renderCase: (keys) => { seen.push(keys.join('-')); return { headingHtml: keys.join('/'), bodyHtml: '<p>b</p>' }; } });
    assert.deepEqual(seen, ['mono-a', 'mono-b', 'mono-c', 'ri-a', 'ri-b', 'ri-c']);
    assert.equal((sw.controlsHtml.match(/type="radio"/g) || []).length, 5);
    assert.equal((sw.controlsHtml.match(/ checked>/g) || []).length, 2, 'first option of each group is checked');
    assert.match(sw.controlsHtml, /class="segmented g-sw-1"/);
    assert.match(sw.controlsHtml, /class="segmented g-sw-2"/);
    assert.equal((sw.outputsHtml.match(/<div class="g-case-set">/g) || []).length, 2);
    assert.equal((sw.outputsHtml.match(/<div class="g-case-out"/g) || []).length, 6);
    assert.doesNotMatch(sw.controlsHtml + sw.outputsHtml, /style=/);
});

test('case switcher: one group makes one output per option; bad sizes are refused', () => {
    const one = { name: 'prov', legend: 'P', options: [{ key: 'x', label: 'X' }, { key: 'y', label: 'Y' }] };
    const sw = ui.caseSwitcher({ groups: [one], renderCase: (keys) => ({ headingHtml: keys[0], bodyHtml: '' }) });
    assert.equal((sw.outputsHtml.match(/class="g-case-set"/g) || []).length, 2);
    assert.equal((sw.outputsHtml.match(/class="g-case-out"/g) || []).length, 2);
    const many = { name: 'p', legend: 'P', options: Array.from({ length: ui.MAX_SWITCH_OPTIONS + 1 }, (_, i) => ({ key: `k${i}`, label: `K${i}` })) };
    assert.throws(() => ui.caseSwitcher({ groups: [many], renderCase: () => ({}) }), /needs 1 to 24 options/);
    assert.throws(() => ui.caseSwitcher({ groups: [one, one, one], renderCase: () => ({}) }), /one or two groups/);
});

test('input.css switcher rules are generic: positions 1..24 for both groups, inside @supports :has', () => {
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    for (let n = 1; n <= ui.MAX_SWITCH_OPTIONS; n += 1) {
        assert.ok(css.includes(`.g-case:has(.g-sw-1 label:nth-child(${n}) input:checked) .g-case-sets>:nth-child(${n}){display:block}`), `group 1 position ${n}`);
        assert.ok(css.includes(`.g-case:has(.g-sw-2 label:nth-child(${n}) input:checked) .g-case-set>:nth-child(${n}){display:block}`), `group 2 position ${n}`);
    }
    assert.match(css, /@supports selector\(:has\(\*\)\)\{\n \.g-case-set\{display:none\}\n \.g-case:has\(\.g-sw-2\) \.g-case-out\{display:none\}/);
    assert.doesNotMatch(css, /#sit-|#com-/, 'no rule may name a page-specific id');
});

test('input.css defines every width class the bars can use', () => {
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    for (let n = 1; n <= 100; n += 1) assert.ok(css.includes(`.g-w-${n}{inline-size:${n}%}`), `g-w-${n}`);
});

test('numberFootnotes numbers by first appearance and keeps ids unique', () => {
    const marker = (id) => `<sup><a href="#fn-${id}" id="ref-${id}">${id}</a></sup>`;
    const notes = new Map([['b', 'Nota B'], ['a', 'Nota A']]);
    const out = ui.numberFootnotes(`<p>${marker('b')}${marker('a')}${marker('b')}</p>${ui.FOOTNOTES_SLOT}${ui.FOOTNOTE_COUNT_SLOT}`, notes);
    assert.deepEqual(out.order, ['b', 'a']);
    assert.match(out.html, /id="ref-b" aria-label="Nota 1">1<\/a>/);
    assert.match(out.html, /id="ref-b-2" aria-label="Nota 1">1<\/a>/);
    assert.match(out.html, /<li id="fn-b"><span class="g-fn-num">1\.<\/span> Nota B <a href="#ref-b" class="g-fn-back">volver al texto<\/a><\/li>/);
    assert.match(out.html, /<\/ol>2$/);
    assert.deepEqual(out.unused, []);
    assert.throws(() => ui.numberFootnotes(marker('zz'), notes), /without a note: zz/);
    assert.deepEqual(ui.numberFootnotes(marker('a'), notes).unused, ['b']);
});

test('dataTable keeps a number and its % sign together', () => {
    const html = ui.dataTable({
        caption: 'c',
        head: [{ html: 'P' }, { html: 'V', num: true }],
        rows: [[{ html: 'x' }, { html: 'hasta 14,03 %', num: true }]],
    });
    assert.ok(html.includes('14,03 %'));
});
