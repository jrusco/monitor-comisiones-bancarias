const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { PUBLISHED, KEPT_OUT, build } = require('./build-site');

const root = path.join(__dirname, '..');

function trackedFiles() {
    try {
        return execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
    } catch {
        return null;
    }
}

const covers = (entry, file) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry);

function buildTmp() {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
    return { out, files: build(out) };
}

test('the published site leaves out agent instructions, docs, notes and tests (issue 82)', () => {
    const { files } = buildTmp();
    for (const file of files) {
        assert.doesNotMatch(file, /(^|\/)\.|\.md$|\.test\.js$|\.go$|^(cmd|internal|docs)\//, file);
    }
    for (const secret of ['CLAUDE.md', 'README.md', '.cursor/skills/verify-monitor/SKILL.md', 'scripts/prerender.js', 'scripts/fees.test.js', 'go.mod']) {
        assert.ok(!files.includes(secret), secret);
    }
});

test('every tracked file is either published or kept out on purpose', (t) => {
    const tracked = trackedFiles();
    if (!tracked) return t.skip('git is not available');
    const published = new Set(PUBLISHED.flatMap((entry) => tracked.filter((f) => covers(entry, f))));
    const loose = tracked.filter((f) => !published.has(f) && !Object.keys(KEPT_OUT).some((entry) => covers(entry, f)));
    assert.deepEqual(loose, [], 'Add these to PUBLISHED or KEPT_OUT in scripts/build-site.js');
});

test('manifest and head icon paths resolve in the published site', () => {
    const { out } = buildTmp();
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'site.webmanifest'), 'utf8'));
    for (const icon of manifest.icons) {
        assert.match(icon.src, /^\//);
        const file = path.join(out, icon.src.replace(/^\//, ''));
        assert.ok(fs.existsSync(file), `site.webmanifest -> ${icon.src}`);
    }
    for (const page of ['index.html', '404.html']) {
        const html = fs.readFileSync(path.join(out, page), 'utf8');
        for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
            const el = tag[0];
            if (!/rel="[^"]*(?:icon|manifest)/i.test(el)) continue;
            const href = el.match(/\bhref="([^"]+)"/)?.[1];
            if (!href || !href.startsWith('/')) continue;
            assert.ok(fs.existsSync(path.join(out, href.replace(/^\//, ''))), `${page} -> ${href}`);
        }
    }
});

test('every local file the pages load is in the published site', () => {
    const { out } = buildTmp();
    const { publishedSecondaryPaths } = require('./page-registry');
    for (const page of ['index.html', '404.html', ...publishedSecondaryPaths()]) {
        const html = fs.readFileSync(path.join(out, page), 'utf8');
        const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1])
            .map((ref) => ref.replace(/#.*$/, ''))
            .filter((ref) => ref && !/^(https?:|mailto:|data:)/.test(ref) && ref !== '/');
        assert.ok(refs.length > 3, page);
        for (const ref of refs) {
            assert.ok(fs.existsSync(path.join(out, ref.replace(/^\//, ''))), `${page} -> ${ref}`);
        }
    }
    const css = fs.readFileSync(path.join(out, 'tailwind.min.css'), 'utf8');
    for (const [, url] of css.matchAll(/url\(['"]?(\/[^'")]+)['"]?\)/g)) {
        assert.ok(fs.existsSync(path.join(out, url)), `tailwind.min.css -> ${url}`);
    }
});

test('guia loads guia-details.js as an external deferred script and ships it (issue 153)', () => {
    const { out, files } = buildTmp();
    assert.ok(files.includes('scripts/guia-details.js'));
    const html = fs.readFileSync(path.join(out, 'guia/index.html'), 'utf8');
    assert.match(html, /<script src="\/scripts\/guia-details\.js" defer><\/script>/);
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)[^>]*>/g)];
    // Only the layout's analytics block is inline, and _headers hashes it.
    assert.equal(inline.length, 1);
    assert.equal(KEPT_OUT['scripts/'].includes('five'), true);
});

test('the 404 page is Spanish, noindex, with the wordmark and a link home (issue 82)', () => {
    const html = fs.readFileSync(path.join(root, '404.html'), 'utf8');
    assert.match(html, /<html lang="es-AR">/);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, /class="wordmark"/);
    assert.match(html, /No encontramos esta página\./);
    assert.match(html, /<a href="\/">Volver al inicio<\/a>/);
    // Any missing path can serve it, so no relative URLs.
    for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        assert.match(ref, /^(\/|https:)/, ref);
    }
});
