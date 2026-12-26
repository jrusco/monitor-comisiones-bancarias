// Copies the files the public site needs into _site/, which wrangler.jsonc serves
// as Cloudflare Workers static assets. Everything else in the
// repo (agent instructions, docs, scrapers, tests, notes) stays on GitHub
// only. The list is an allowlist: a new file is private until it is added
// here, and scripts/build-site.test.js makes every tracked file pick a side.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Served at cobrocontarjeta.com.ar. A directory entry publishes every file in it.
const PUBLISHED = [
    'index.html',
    'guia/index.html',
    'cambios/index.html',
    'clover/index.html',
    'mercado-pago/index.html',
    'uala-bis/index.html',
    'getnet/index.html',
    'naranja-x/index.html',
    'payway/index.html',
    'privacidad/index.html',
    'terminos/index.html',
    '404.html',
    '_headers',              // Cloudflare reads it from the asset root
    '_redirects',            // Cloudflare reads it from the asset root
    'ads.txt',
    'robots.txt',
    'sitemap.xml',
    'favicon.svg',
    'favicon-32x32.png',
    'favicon.ico',
    'apple-touch-icon.png',
    'icon-192.png',
    'icon-512.png',
    'site.webmanifest',
    'og-image.png',          // older shares of the link still point here
    'og-image-v2.png',
    'og-image-v3.png',
    'og-image-v4.png',
    'og-image-v5.png',
    'og-default.png',
    'tailwind.min.css',
    'data.json',             // the Dataset download in the page's JSON-LD
    'assets/fonts/',
    'assets/logos/',
    'scripts/app.js',
    'scripts/fees.js',
    'scripts/faq-table-focus.js',
    'scripts/site-menu.js',  // closes the header menu on Escape and outside click
    'scripts/guia-details.js',  // opens the drawer that holds a footnote or section target
    'scripts/province-memory.js',  // remembers the picked province across pages and visits
    'scripts/mercado-pago-province.js',  // /mercado-pago/: swaps the amounts when the reader picks a province
    'scripts/verification-date.js'
];

// Tracked files that are not served, and why. The test fails on a tracked
// file that is in neither list.
const KEPT_OUT = {
    '.cursor/': 'agent skill for driving the site in Chrome',
    '.github/': 'CI and scheduled workflows',
    '.gitignore': 'git config',
    '.nojekyll': 'only used by branch-based Pages builds',
    'CLAUDE.md': 'agent instructions',
    'README.md': 'repo readme, read on GitHub',
    'LICENSE': 'read on GitHub; the footer names the license',
    'adsense-further-improvements.md': 'internal notes',
    'sprint-1-completion-summary.md': 'internal notes',
    'changelog.json': 'fee change log the update job writes; rendered into /cambios/ at build time, not served',
    'docs/': 'internal docs and the guide source, read on GitHub',
    'design/': 'design bias list for reviews',
    'cmd/': 'Go scrapers',
    'internal/': 'Go scraper code',
    'go.mod': 'Go module',
    'go.sum': 'Go module',
    'package.json': 'dev dependencies for CI and fee-update builds',
    'package-lock.json': 'locks dev dependency versions for reproducible CI',
    'wrangler.jsonc': 'Cloudflare Workers deploy config, not a page asset',
    '.node-version': 'pins the Node version for Cloudflare builds',
    'input.css': 'Tailwind source of tailwind.min.css',
    'scripts/': 'build scripts and tests (except the ones the pages load)'
};

function listFiles(entry) {
    const full = path.join(ROOT, entry);
    if (!entry.endsWith('/')) return [entry];
    return fs.readdirSync(full, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? listFiles(`${entry}${d.name}/`) : [`${entry}${d.name}`]);
}

function publishedFiles() {
    return PUBLISHED.flatMap(listFiles);
}

function build(outDir = path.join(ROOT, '_site')) {
    fs.rmSync(outDir, { recursive: true, force: true });
    const files = publishedFiles();
    for (const file of files) {
        const from = path.join(ROOT, file);
        if (!fs.existsSync(from)) throw new Error(`build-site: ${file} is listed in PUBLISHED but missing`);
        const to = path.join(outDir, file);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
    }
    return files;
}

module.exports = { PUBLISHED, KEPT_OUT, publishedFiles, build };

if (require.main === module) {
    const files = build(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
    console.log(`✓ _site: ${files.length} files`);
    for (const file of files) console.log(`  ${file}`);
}
