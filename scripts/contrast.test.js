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

function themeColors(css) {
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

test('home page keeps the pairs that were under 4.5:1', () => {
    const html = fs.readFileSync(process.env.INDEX_HTML || 'index.html', 'utf8');
    assert.doesNotMatch(html, /text-blue-100|text-blue-200/, 'Hero and chart labels are text-white. text-blue-100 on the blue hero was under 4.5:1.');
    assert.match(html, /bg-emerald-700 text-white[^"]*">Menor costo/, 'The Menor costo badge is bg-emerald-700, not bg-emerald-500.');
    assert.match(html, /ad-label text-xs text-slate-600[^"]*">Publicidad/, 'The Publicidad label is text-slate-600, not text-slate-400.');
});

test('status pulse does not fade the 12px label below the AA floor', () => {
    const css = fs.readFileSync(process.env.INPUT_CSS || 'input.css', 'utf8');
    const pulse = css.match(/@keyframes pulse-subtle \{[\s\S]*?\}/);
    assert.ok(pulse, 'input.css is missing @keyframes pulse-subtle');
    const opacities = [...pulse[0].matchAll(/opacity:\s*([0-9.]+)/g)].map((match) => Number(match[1]));
    assert.ok(opacities.length > 0, 'pulse-subtle declares no opacity');
    for (const opacity of opacities) {
        assert.ok(opacity >= 0.85, `pulse-subtle opacity ${opacity} drops the 12px label under 4.5:1. Keep the floor at 0.85.`);
    }
});
