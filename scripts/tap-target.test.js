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

test('the province select keeps its label below the top edge after the jump (PR #117)', () => {
    const css = read('input.css');
    // label line height (20 px) + gap (8 px) = 28 px; html scroll-padding-top adds 16 px.
    assert.match(css, /\.province-field select \{ scroll-margin-top: calc\(var\(--text-meta--line-height\) \+ var\(--space-2\)\); \}/);
    assert.match(css, /html \{[^}]*scroll-padding-top:\s*var\(--space-4\)/);
});

test('the compiled stylesheet carries both rules (PR #117)', () => {
    const min = read('tailwind.min.css');
    assert.match(min, /\.segmented-options span\{[^}]*min-width:var\(--size-target\)/);
    assert.match(min, /\.province-field select\{scroll-margin-top:calc\(var\(--text-meta--line-height\) \+ var\(--space-2\)\)/);
});

test('the cuotas picker sits 8 px (--space-2) under the Crédito chips, and wins over the 16 px group gap (PR #117)', () => {
    const css = read('input.css');
    assert.match(css, /\.calc-card \.segmented\.cuotas-picker \{ margin-top: var\(--space-2\); \}/);
    assert.doesNotMatch(css, /\.cuotas-picker \{ margin-top: var\(--space-4\)/);
    assert.match(css, /--space-2:\s*0\.5rem/);
    // Other groups keep 16 px, and the picker rule is more specific than that one.
    assert.match(css, /\.segmented \+ \.segmented \{ margin-top: var\(--space-4\); \}/);
    const min = read('tailwind.min.css');
    assert.match(min, /\.calc-card \.segmented\.cuotas-picker\{margin-top:var\(--space-2\)\}/);
    assert.doesNotMatch(min, /cuotas-picker\{margin-top:var\(--space-4\)/);
});

test('the cuotas FAQ table gets tighter cells below 360 px only, in input.css and tailwind.min.css (PR #117)', () => {
    const css = read('input.css');
    const block = css.match(/@media \(max-width: 359px\) \{\s*\.faq-until \{([^}]*)\}\s*\.faq-table:has\(\.faq-until\) th, \.faq-table:has\(\.faq-until\) td \{ padding-right: 2px; \}\s*\}/);
    assert.ok(block, 'the 320 px rules for the end date are missing');
    // The date keeps the 13 px of .faq-sub: no font-size or line-height here.
    assert.doesNotMatch(block[1], /font-size|line-height/);
    assert.match(block[1], /proportional-nums/);
    assert.doesNotMatch(block[1], /word-break|overflow-wrap/, 'words are never broken');
    assert.match(css, /\.faq-sub \{ display: block; font-weight: 400; font-size: var\(--text-meta\)/, 'the 13 px sub-line stays elsewhere');
    const min = read('tailwind.min.css');
    assert.match(min, /@media \(max-width:359px\)\{\.faq-until\{font-variant-numeric:proportional-nums\}\.faq-table:has\(\.faq-until\) th,\.faq-table:has\(\.faq-until\) td\{padding-right:2px\}\}/);
    assert.doesNotMatch(min, /\.faq-until\{font-size/);
    assert.match(read('index.html'), /<span class="faq-sub faq-until">\(vence el\u00a031\/12\/2026\)<\/span>/);
});
