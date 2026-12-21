'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const ui = require('./guide-components');

test('numberFootnotes numbers by first appearance and keeps ids unique', () => {
    const notes = new Map([['a', 'A'], ['b', 'B']]);
    const body = `<p>x<sup><a href="#fn-a" id="ref-a">1</a></sup></p><ol>${ui.FOOTNOTES_SLOT}</ol>`;
    const { html, order } = ui.numberFootnotes(body, notes);
    assert.deepEqual(order, ['a']);
    assert.match(html, /<span class="guide-fn-num">1\.<\/span> A/);
    assert.match(html, /class="guide-fn-back">volver al texto<\/a>/);
});