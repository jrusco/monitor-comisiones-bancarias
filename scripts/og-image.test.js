// The link preview image (issue 65): right size, matches the meta tags, and
// its source carries no rate that the weekly update could make stale.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const png = fs.readFileSync(path.join(root, 'og-image.png'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const template = fs.readFileSync(path.join(root, 'docs/og-image/og-image.html'), 'utf8');

test('og-image.png is a 1200×630 PNG under 1 MB', () => {
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    assert.ok(png.length < 1024 * 1024, `${png.length} bytes`);
});

test('the meta tags point at og-image.png with its real size', () => {
    assert.match(html, /<meta property="og:image" content="https:\/\/cobrocontarjeta\.com\.ar\/og-image\.png">/);
    assert.match(html, /<meta name="twitter:image" content="https:\/\/cobrocontarjeta\.com\.ar\/og-image\.png">/);
    assert.match(html, /<meta property="og:image:width" content="1200">/);
    assert.match(html, /<meta property="og:image:height" content="630">/);
});

test('the image source shows no rates and no BNA row', () => {
    const body = template.slice(template.indexOf('<body>'));
    assert.doesNotMatch(body, /\d\s*%/);
    assert.doesNotMatch(body, /\bBNA\b/);
});
