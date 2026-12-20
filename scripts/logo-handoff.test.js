const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WORDMARK_MARK, OG_IMAGE_HOME, OG_IMAGE_DEFAULT, OG_DEFAULT_IMAGE_ALT, headerHtml, footerHtml } = require('./layout');
const { publishedSecondaryPaths } = require('./page-registry');

const root = path.join(__dirname, '..');

const HANDOFF_SHA256 = {
    'favicon.svg': '7cf428014b8f1f9fe347dbd060fc0f6c3a37319d6be5cd30480149969314019d',
    'favicon-32x32.png': '792c3ee0c88934b94fe5561f2bb6c5a8242979199ff9febdbb6de3972b664784',
    'apple-touch-icon.png': '84b656dd756f70286be8f2713f03810c1de85ebbf15a9ad9fbefb54ff0220bd9',
    'og-default.png': '5dc4724b735fab4390f786fb354a47080fce0d87e0ed8d3c8b72f29be99704e3',
};

function fileSha256(file) {
    const buf = fs.readFileSync(path.join(root, file));
    return crypto.createHash('sha256').update(buf).digest('hex');
}

test('handoff image assets are byte-identical (issue 155)', () => {
    for (const [file, expected] of Object.entries(HANDOFF_SHA256)) {
        assert.equal(fileSha256(file), expected, file);
    }
});

const MARK_RE = /<svg class="wordmark-mark"[^>]*>[\s\S]*?<\/svg>/;

test('layout header and footer embed the Variant 3A mark', () => {
    assert.match(headerHtml(''), MARK_RE);
    assert.match(footerHtml(), MARK_RE);
    assert.doesNotMatch(headerHtml(''), /<span class="wordmark-mark"/);
    assert.match(headerHtml(''), /aria-hidden="true"/);
    assert.match(headerHtml(''), /focusable="false"/);
    assert.equal(WORDMARK_MARK.includes('style='), false);
});

test('home keeps og-image-v4; secondary pages and 404 use og-default.png', () => {
    const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.match(home, new RegExp(`og:image" content="${OG_IMAGE_HOME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
    assert.doesNotMatch(home, /og-default\.png/);

    for (const pagePath of [...publishedSecondaryPaths(), '404.html']) {
        const html = fs.readFileSync(path.join(root, pagePath), 'utf8');
        assert.match(html, /og:image" content="https:\/\/cobrocontarjeta\.com\.ar\/og-default\.png"/, pagePath);
        assert.match(html, new RegExp(`og:image:alt" content="${OG_DEFAULT_IMAGE_ALT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`), pagePath);
    }
});

test('published pages ship the new favicon links without the old green-square ico link', () => {
    const pages = ['index.html', '404.html', ...publishedSecondaryPaths()];
    for (const pagePath of pages) {
        const html = fs.readFileSync(path.join(root, pagePath), 'utf8');
        assert.match(html, /href="\/favicon\.svg" type="image\/svg\+xml"/, pagePath);
        assert.match(html, /href="\/favicon-32x32\.png" type="image\/png" sizes="32x32"/, pagePath);
        assert.doesNotMatch(html, /href="\/favicon\.ico"/, pagePath);
    }
});

test('_headers style-src allows favicon.svg dark-mode style hash (issue 155)', () => {
    const headers = fs.readFileSync(path.join(root, '_headers'), 'utf8');
    assert.match(headers, /sha256-TmMn8alk\/DvckqVgxb\/0l6K4QI1lev\+vU2c3qg5fhMg=/);
});