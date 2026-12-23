const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

function linear(channel) {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
    const value = parseInt(hex.slice(1), 16);
    const r = linear((value >> 16) & 255);
    const g = linear((value >> 8) & 255);
    const b = linear(value & 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground, background) {
    const a = luminance(foreground);
    const b = luminance(background);
    const [hi, lo] = a > b ? [a, b] : [b, a];
    return (hi + 0.05) / (lo + 0.05);
}

// The site palette. The home page overrides some tokens inside .home;
// scripts/home-hero.test.js checks those pairs.
function themeColors(source) {
    const css = source.replace(/\n\.home \{[^}]*\}/, '');
    const colors = {};
    for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) {
        colors[match[1]] = match[2].toLowerCase();
    }
    return colors;
}

function assertTextContrast(dataJSON, css) {
    const colors = themeColors(css);
    const backgrounds = ['#ffffff', '#f8fafc'];
    for (const entity of JSON.parse(dataJSON)) {
        const name = entity.textColor.replace(/^text-/, '');
        const hex = colors[name];
        if (!hex) {
            throw new Error(
                `${entity.id} textColor ${entity.textColor} has no --color-${name} in input.css. ` +
                'Add the darker text color there. Small text on white needs at least 4.5:1.'
            );
        }
        for (const background of backgrounds) {
            const ratio = contrast(hex, background);
            if (ratio < 4.5) {
                throw new Error(
                    `${entity.id} ${entity.textColor} ${hex} on ${background} is ${ratio.toFixed(2)}:1. ` +
                    'Use the dark text token (text-bna-dark, text-mercadopago-dark). #057ea3 on #f8fafc is 4.44:1 and #00bcff on white is 2.18:1.'
                );
            }
        }
    }
}

test('entity text colors meet WCAG AA on white and slate-50', () => {
    const dataPath = process.env.DATA_JSON || 'data.json';
    const cssPath = process.env.INPUT_CSS || 'input.css';
    assertTextContrast(fs.readFileSync(dataPath, 'utf8'), fs.readFileSync(cssPath, 'utf8'));
});

test('page palette text pairs meet WCAG AA (4.5:1)', () => {
    const colors = themeColors(fs.readFileSync(process.env.INPUT_CSS || 'input.css', 'utf8'));
    const text = ['ink', 'ink-soft', 'ink-muted', 'keep', 'keep-deep', 'fee', 'link', 'stale'];
    const backgrounds = ['paper', 'surface', 'sunken', 'keep-tint', 'stale-tint'];
    for (const fg of text) {
        for (const bg of backgrounds) {
            assert.ok(colors[fg] && colors[bg], `input.css is missing --color-${fg} or --color-${bg}`);
            const ratio = contrast(colors[fg], colors[bg]);
            assert.ok(ratio >= 4.5, `--color-${fg} on --color-${bg} is ${ratio.toFixed(2)}:1, under 4.5:1.`);
        }
    }
    assert.ok(contrast(colors.paper, colors.ink) >= 4.5, 'The selected payment chip (paper on ink) is under 4.5:1.');
    assert.ok(contrast(colors['keep-deep'], colors['keep-tint']) >= 7, 'Best amount on keep-tint is under 7:1.');
    assert.ok(contrast(colors.stale, colors['stale-tint']) >= 4.5, 'Stale chip is under 4.5:1.');
});

test('home page has no low-contrast leftovers from the old design', () => {
    const html = fs.readFileSync(process.env.INDEX_HTML || 'index.html', 'utf8');
    assert.doesNotMatch(html, /text-blue-100|text-blue-200|text-slate-400/, 'Use the page palette tokens; these classes were under 4.5:1 on the old backgrounds.');
});
