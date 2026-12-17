const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build } = require('./build-site');
const { inlineHashes } = require('./inline-hashes');

const root = path.join(__dirname, '..');
const headersText = fs.readFileSync(path.join(root, '_headers'), 'utf8');

// Cloudflare _headers: a path line, then indented "Name: value" lines.
function parseRules(text) {
    const rules = [];
    for (const line of text.split('\n')) {
        if (!line.trim() || line.startsWith('#')) continue;
        if (/^\s/.test(line)) {
            const i = line.indexOf(':');
            rules[rules.length - 1].headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
        } else {
            rules.push({ pattern: line.trim(), headers: [] });
        }
    }
    return rules;
}

// "*" is a splat that crosses slashes, as in Cloudflare.
const matches = (pattern, url) =>
    new RegExp('^' + pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(url);

const rules = parseRules(headersText);
const cacheRules = rules.filter((r) => r.headers.some(([n]) => n.toLowerCase() === 'cache-control'));

test('the published site ships _headers and _redirects, not deploy config (issue 89)', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
    const files = build(out);
    for (const f of ['_headers', '_redirects', 'CNAME']) assert.ok(files.includes(f), f);
    for (const f of ['wrangler.jsonc', '.node-version', 'package.json', 'package-lock.json']) {
        assert.ok(!files.includes(f), f);
        assert.ok(!fs.existsSync(path.join(out, f)), f);
    }
});

test('every sha256 in _headers matches an inline block or attribute in a page', () => {
    const present = new Set(['index.html', '404.html'].flatMap((page) =>
        inlineHashes(fs.readFileSync(path.join(root, page), 'utf8')).map((h) => h.hash)));
    const used = [...headersText.matchAll(/'(sha256-[A-Za-z0-9+/=]+)'/g)].map((m) => m[1]);
    assert.ok(used.length >= 5, 'expected the inline script, style and handler hashes');
    for (const hash of used) assert.ok(present.has(hash), `${hash} matches nothing in index.html or 404.html`);
});

test('CSP is Report-Only, HSTS is short, and nothing is immutable', () => {
    assert.match(headersText, /^\s+Content-Security-Policy-Report-Only: /m);
    assert.doesNotMatch(headersText, /^\s+Content-Security-Policy:/im);
    const hsts = headersText.match(/^\s+Strict-Transport-Security: (.+)$/m)?.[1];
    assert.equal(hsts, 'max-age=300');
    assert.doesNotMatch(hsts, /includeSubDomains|preload/i);
    assert.doesNotMatch(headersText, /immutable/i);
    const csp = headersText.match(/Content-Security-Policy-Report-Only: (.+)$/m)[1];
    const script = csp.match(/script-src ([^;]+)/)[1];
    assert.doesNotMatch(script, /'unsafe-inline'|'unsafe-eval'/);
    assert.ok(csp.length < 2000, `CSP is ${csp.length} characters`);
});

test('no published file matches two Cache-Control rules', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
    for (const file of build(out)) {
        const urls = file === 'index.html' ? ['/'] : [`/${file}`];
        for (const url of urls) {
            const hit = cacheRules.filter((r) => matches(r.pattern, url)).map((r) => r.pattern);
            assert.ok(hit.length <= 1, `${url} matches ${hit.join(' and ')}`);
        }
    }
});

test('HTML and data revalidate; hashed-name-free assets cache for one day', () => {
    const cache = (url) => {
        const hit = cacheRules.filter((r) => matches(r.pattern, url));
        return hit.length ? hit[0].headers.find(([n]) => n.toLowerCase() === 'cache-control')[1] : null;
    };
    for (const url of ['/', '/index.html', '/404.html', '/guia/', '/data.json']) {
        assert.equal(cache(url), 'public, max-age=0, must-revalidate', url);
    }
    for (const url of ['/tailwind.min.css', '/scripts/app.js', '/scripts/fees.js', '/assets/fonts/x.woff2',
        '/site.webmanifest', '/favicon.ico', '/favicon.svg', '/icon-192.png', '/og-image-v4.png', '/apple-touch-icon.png']) {
        assert.equal(cache(url), 'public, max-age=86400', url);
    }
});
