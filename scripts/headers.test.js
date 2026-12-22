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
    for (const f of ['_headers', '_redirects']) assert.ok(files.includes(f), f);
    for (const f of ['wrangler.jsonc', '.node-version', 'package.json', 'package-lock.json']) {
        assert.ok(!files.includes(f), f);
        assert.ok(!fs.existsSync(path.join(out, f)), f);
    }
});

const publishedHtmlPages = () => {
    const { publishedSecondaryPaths } = require('./page-registry');
    return ['index.html', '404.html', ...publishedSecondaryPaths()].filter((p) => fs.existsSync(path.join(root, p)));
};

test('_redirects sends the old /posnet/ URLs to /clover/ with 301', () => {
    const redirects = fs.readFileSync(path.join(root, '_redirects'), 'utf8');
    for (const from of ['/posnet/', '/posnet', '/posnet/index.html']) {
        const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        assert.match(redirects, new RegExp(`^${escaped} /clover/ 301$`, 'm'));
    }
});

test('every sha256 in _headers matches an inline block or attribute in a page or favicon.svg', () => {
    const present = new Set(publishedHtmlPages().flatMap((page) =>
        inlineHashes(fs.readFileSync(path.join(root, page), 'utf8')).map((h) => h.hash)));
    const faviconSvg = path.join(root, 'favicon.svg');
    if (fs.existsSync(faviconSvg)) {
        for (const h of inlineHashes(fs.readFileSync(faviconSvg, 'utf8'))) present.add(h.hash);
    }
    const used = [...headersText.matchAll(/'(sha256-[A-Za-z0-9+/=]+)'/g)].map((m) => m[1]);
    assert.ok(used.length >= 5, 'expected the inline script, style and handler hashes');
    for (const hash of used) assert.ok(present.has(hash), `${hash} matches nothing in a published HTML page or favicon.svg`);
});

// Directive name -> source tokens, from one policy string.
function parseCsp(policy) {
    const directives = {};
    for (const part of policy.split(';')) {
        const [name, ...sources] = part.trim().split(/\s+/);
        if (name) directives[name.toLowerCase()] = sources;
    }
    return directives;
}

// Inline code in `html` whose hash is missing from the directive that governs it.
// A specific directive (script-src-elem, script-src-attr, style-src-elem) wins over
// its parent, as in browsers. style="" attributes are skipped on purpose: the
// policy covers them with style-src-attr 'unsafe-inline'.
function unhashedInline(html, csp) {
    const d = parseCsp(csp);
    const governing = {
        script: d['script-src-elem'] ?? d['script-src'] ?? [],
        style: d['style-src-elem'] ?? d['style-src'] ?? [],
        handler: d['script-src-attr'] ?? d['script-src'] ?? [],
    };
    const missing = [];
    for (const h of inlineHashes(html)) {
        const group = h.kind === 'script' ? 'script' : h.kind === 'style' ? 'style' : h.kind.startsWith('on') ? 'handler' : null;
        if (group && !governing[group].includes(`'${h.hash}'`)) {
            missing.push({ kind: group, excerpt: h.text.trim().replace(/\s+/g, ' ').slice(0, 60) });
        }
    }
    return missing;
}

const cspPolicy = headersText.match(/^\s+Content-Security-Policy: (.+)$/m)[1];

test('every inline script, style block and event handler is hashed in its CSP directive', () => {
    for (const page of publishedHtmlPages()) {
        const missing = unhashedInline(fs.readFileSync(path.join(root, page), 'utf8'), cspPolicy);
        assert.deepEqual(missing.map((m) => `${page}: unhashed inline ${m.kind}: ${m.excerpt}`), [],
            'Add the hash to the matching directive in _headers (node scripts/inline-hashes.js <page> lists them)');
    }
});

test('the unhashed-inline check catches new code and wrong-directive hashes', () => {
    const csp = "script-src 'self' 'sha256-aaa'; style-src 'self' 'sha256-bbb'; style-src-attr 'unsafe-inline'";
    const hashOf = (s) => require('./inline-hashes').sha256(s);
    const ok = `<script>x()</script><style>p{}</style>`;
    const goodCsp = `script-src '${hashOf('x()')}'; style-src '${hashOf('p{}')}'`;
    assert.deepEqual(unhashedInline(ok, goodCsp), []);
    assert.deepEqual(unhashedInline('<script>alert(1)</script>', csp), [{ kind: 'script', excerpt: 'alert(1)' }]);
    assert.deepEqual(unhashedInline('<style>a{}</style>', csp), [{ kind: 'style', excerpt: 'a{}' }]);
    assert.deepEqual(unhashedInline('<form onsubmit="go()"></form>', csp), [{ kind: 'handler', excerpt: 'go()' }]);
    // A script hash listed only under style-src does not count.
    assert.equal(unhashedInline('<script>x()</script>', `style-src '${hashOf('x()')}'`).length, 1);
    // style="" attributes and JSON data blocks need no hash.
    assert.deepEqual(unhashedInline('<p style="color:red"></p><script type="application/ld+json">{}</script>', csp), []);
});

test('CSP is enforced, HSTS is one year, framing is denied, and nothing is immutable', () => {
    assert.match(headersText, /^\s+Content-Security-Policy: /m);
    assert.doesNotMatch(headersText, /^\s+Content-Security-Policy-Report-Only:/im);
    const hsts = headersText.match(/^\s+Strict-Transport-Security: (.+)$/m)?.[1];
    assert.equal(hsts, 'max-age=31536000');
    assert.doesNotMatch(hsts, /includeSubDomains|preload/i);
    const deny = rules.filter((r) => r.headers.some(([n, v]) => n.toLowerCase() === 'x-frame-options' && v === 'DENY'));
    for (const url of ['/', '/404.html', '/no-existe']) {
        assert.ok(deny.some((r) => matches(r.pattern, url)), `X-Frame-Options DENY on ${url}`);
    }
    assert.doesNotMatch(headersText, /immutable/i);
    const csp = headersText.match(/Content-Security-Policy: (.+)$/m)[1];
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
    for (const url of ['/', '/index.html', '/404.html', '/guia/', '/cambios/', '/clover/', '/mercado-pago/', '/uala-bis/', '/getnet/', '/naranja-x/', '/payway/', '/data.json']) {
        assert.equal(cache(url), 'public, max-age=0, must-revalidate', url);
    }
    for (const url of ['/tailwind.min.css', '/scripts/app.js', '/scripts/fees.js', '/scripts/guia-details.js', '/assets/fonts/x.woff2',
        '/site.webmanifest', '/favicon.ico', '/favicon.svg', '/favicon-32x32.png', '/icon-192.png',
        '/og-image-v4.png', '/og-image-v5.png', '/og-default.png', '/apple-touch-icon.png']) {
        assert.equal(cache(url), 'public, max-age=86400', url);
    }
});