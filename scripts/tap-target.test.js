'use strict';
// Static guards for two layout rules a browser test would also catch
// (scripts/page-width.test.js runs where Chrome exists): the cuotas chips are
// at least 44 px wide, and the province jump leaves room for its label.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('size-target is 44 px and every segmented chip is at least that wide and tall (PR #117)', () => {
    const css = read('input.css');
    assert.match(css, /--size-target:\s*44px/);
    const rule = css.match(/\.segmented-options span \{([^}]*)\}/)[1];
    assert.match(rule, /min-height:\s*var\(--size-target\)/);
    assert.match(rule, /min-width:\s*var\(--size-target\)/);
    assert.match(rule, /justify-content:\s*center/);
});

test('the province picker has a 44 px target and leaves the row in view after the jump (PR #117)', () => {
    const css = read('input.css');
    const rule = css.match(/\.province-inline select \{([^}]*)\}/)[1];
    assert.match(rule, /padding: calc\(\(var\(--size-target\) - 1lh\) \/ 2\) 18px calc\(\(var\(--size-target\) - 1lh\) \/ 2\) 0;/);
    assert.match(rule, /margin-block: calc\(\(var\(--size-target\) - 1lh\) \/ -2\)/);
    assert.match(rule, /scroll-margin-top: calc\(var\(--space-16\) \+ var\(--space-4\)\)/);
    assert.doesNotMatch(css, /province-field|province-help/);
});

test('the compiled stylesheet carries the chip and picker rules (PR #117)', () => {
    const min = read('tailwind.min.css');
    assert.match(min, /\.province-inline select\{[^}]*scroll-margin-top:calc\(var\(--space-16\) \+ var\(--space-4\)\)/);
    assert.doesNotMatch(min, /province-field/);
});

test('the cuotas picker sits 8 px (--space-2) under the Crédito chips, and wins over the 16 px group gap (PR #117)', () => {
    const css = read('input.css');
    assert.match(css, /\.calc-main \.segmented\.cuotas-picker \{[^}]*margin-top: var\(--space-2\);/);
    assert.doesNotMatch(css, /\.cuotas-picker \{ margin-top: var\(--space-4\)/);
    assert.match(css, /--space-2:\s*0\.5rem/);
    // Other groups keep 16 px, and the picker rule is more specific than that one.
    assert.match(css, /\.segmented \+ \.segmented \{ margin-top: var\(--space-4\); \}/);
    const min = read('tailwind.min.css');
    assert.match(min, /\.calc-main \.segmented\.cuotas-picker\{[^}]*margin-top:var\(--space-2\)/);
    assert.doesNotMatch(min, /cuotas-picker\{margin-top:var\(--space-4\)/);
});

test('the home page ships no FAQ table or cuotas-until styles it no longer uses (issue 158)', () => {
    // The header menus are the only <details> on the home (issue 183).
    const html = read('index.html').replace(/<header class="site-header">[\s\S]*?<\/header>/, '');
    assert.doesNotMatch(html, /faq-until|class="faq-table"|<details/);
    const css = read('input.css');
    assert.doesNotMatch(css, /\.faq-until|\.faq-sub/);
});
