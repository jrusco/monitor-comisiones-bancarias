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

test('case switcher: one rule per combination, every combination in the HTML', () => {
    const groups = [
        { name: 'sit', legend: 'S', options: [{ key: 'mono', label: 'M' }, { key: 'ri', label: 'R' }] },
        { name: 'com', legend: 'C', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }] },
    ];
    const rules = ui.caseSwitcherRules(groups);
    assert.equal(rules.length, 6);
    assert.equal(rules[0], '.g-case:has(#sit-mono:checked):has(#com-a:checked) .g-case-out[data-case="mono-a"]{display:block}');
    const sw = ui.caseSwitcher({ groups, cases: [{ keys: ['mono', 'a'], headingHtml: 'h', bodyHtml: '<p>b</p>' }] });
    assert.equal((sw.controlsHtml.match(/type="radio"/g) || []).length, 5);
    assert.equal((sw.controlsHtml.match(/ checked>/g) || []).length, 2, 'first option of each group is checked');
});

test('input.css holds the switcher rules for /guia/ inside @supports :has', () => {
    const css = fs.readFileSync(path.join(root, 'input.css'), 'utf8');
    const groups = [
        { name: 'sit', options: [{ key: 'mono' }, { key: 'ri' }] },
        { name: 'com', options: [{ key: 'kiosco' }, { key: 'almacen' }, { key: 'ferreteria' }] },
    ];
    for (const rule of ui.caseSwitcherRules(groups)) assert.ok(css.includes(rule), rule);
    assert.match(css, /@supports selector\(:has\(\*\)\)\{\.g-case-out\{display:none\}\}/);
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
