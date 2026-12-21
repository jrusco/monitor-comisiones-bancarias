const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WORDMARK_MARK, OG_IMAGE_HOME, OG_IMAGE_DEFAULT, OG_DEFAULT_IMAGE_ALT } = require('./layout');
const { publishedSecondaryPaths } = require('./page-registry');
const { extractPngFromIco } = require('./make-favicon-ico');

const root = path.join(__dirname, '..');

const BRIEF_WORDMARK_MARK =
    '<svg class="wordmark-mark" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M6,6H26A4,4 0 0 1 30,10A4,4 0 0 1 26,14H6A4,4 0 0 1 2,10A4,4 0 0 1 6,6ZM6,18H14A4,4 0 0 1 18,22A4,4 0 0 1 14,26H6A4,4 0 0 1 2,22A4,4 0 0 1 6,18ZM22,22A4,4 0 1 0 30,22A4,4 0 1 0 22,22Z"/></svg>';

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

function countOccurrences(haystack, needle) {
    let n = 0;
    let i = 0;
    while ((i = haystack.indexOf(needle, i)) !== -1) {
        n += 1;
        i += needle.length;
    }
    return n;
}

test('handoff image assets are byte-identical (issue 155)', () => {
    for (const [file, expected] of Object.entries(HANDOFF_SHA256)) {
        assert.equal(fileSha256(file), expected, file);
    }
});

test('WORDMARK_MARK matches the issue 155 brief inline SVG', () => {
    assert.equal(WORDMARK_MARK, BRIEF_WORDMARK_MARK);
});

test('index.html and 404.html embed the brief mark in header and footer', () => {
    for (const page of ['index.html', '404.html']) {
        const html = fs.readFileSync(path.join(root, page), 'utf8');
        assert.equal(countOccurrences(html, BRIEF_WORDMARK_MARK), 2, `${page} must contain the mark twice`);
    }
});

test('favicon.ico embeds favicon-32x32.png without re-encoding', () => {
    const png = fs.readFileSync(path.join(root, 'favicon-32x32.png'));
    const ico = fs.readFileSync(path.join(root, 'favicon.ico'));
    const embedded = extractPngFromIco(ico);
    assert.equal(embedded.length, png.length);
    assert.equal(Buffer.compare(embedded, png), 0);
});

test('home uses og-image-v5; secondary pages and 404 use og-default.png', () => {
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
function pngSize(file) {
    const buf = fs.readFileSync(path.join(root, file));
    assert.equal(buf.subarray(1, 4).toString('latin1'), 'PNG', `${file} is a PNG`);
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test('manifest icons and the home OG card are PNGs at the sizes they declare (issue 157)', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'site.webmanifest'), 'utf8'));
    assert.ok(manifest.icons.length >= 2);
    for (const icon of manifest.icons) {
        const [w, h] = pngSize(icon.src.replace(/^\//, ''));
        assert.equal(`${w}x${h}`, icon.sizes, icon.src);
    }
    assert.deepEqual(pngSize('og-image-v5.png'), [1200, 630]);
});

test('og-image-v5 replaces v4 on the home page; v4 stays for older shares (issue 157)', () => {
    const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.doesNotMatch(home, /og-image-v4/);
    assert.ok(fs.existsSync(path.join(root, 'og-image-v4.png')));
    assert.match(fs.readFileSync(path.join(root, 'scripts/og-image.html'), 'utf8'), /class="wordmark-mark" viewBox="0 0 32 32"/);
});
