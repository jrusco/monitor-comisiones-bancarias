#!/usr/bin/env node
'use strict';

// Renders published secondary pages from the shared layout and writes sitemap.xml.
// index.html stays in scripts/prerender.js; this script adds slug/index.html pages
// when their publish flag is true (#95–#97).
const fs = require('fs');
const path = require('path');
const { publishedSecondaryPaths, publishedPageDefs } = require('./page-registry');
const { generateSitemap } = require('./sitemap');
const { renderPage } = require('./layout');
const { versionAssets } = require('./asset-version');
const { verificationSummary, isStale, buildTime, verifiedStripHtml } = require('./verification-date');
const fees = require('./fees/index.js');

const ROOT = path.join(__dirname, '..');

function readJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// The footer line with the oldest verification in the data and the count of stale sources.
// Same wording as the home's sources strip, and stale against the data, not the clock.
function verifiedFooterHtml(entities) {
    const { datetime } = verificationSummary(entities);
    const now = buildTime(entities);
    const staleCount = entities.filter((e) => isStale(e.lastUpdated, now)).length;
    const attr = datetime ? ` datetime="${fees.escapeHtml(datetime)}"` : '';
    return `Comisiones publicadas por cada proveedor, <time id="globalLastUpdated"${attr}>${verifiedStripHtml(datetime, staleCount)}</time>.`;
}

function resolvePublishedPage(page) {
    if (typeof page.pageMeta === 'function' && typeof page.renderBody === 'function') {
        return page;
    }
    const resolved = publishedPageDefs().find((p) => p.id === page.id);
    if (!resolved) {
        throw new Error(`build-pages: page "${page.id}" is marked published but has no pageMeta/renderBody`);
    }
    return resolved;
}

function buildPageHtml(page, context) {
    const { entities } = context;
    const impl = resolvePublishedPage(page);
    const meta = impl.pageMeta(context);
    return versionAssets(renderPage({
        slug: page.slug,
        title: meta.title,
        description: meta.description,
        ogTitle: meta.ogTitle,
        ogDescription: meta.ogDescription,
        ogImageAlt: meta.ogImageAlt,
        ogType: meta.ogType || 'website',
        breadcrumbNames: meta.breadcrumbNames,
        extraJsonLd: meta.extraJsonLd || [],
        mainHtml: impl.renderBody({ ...context, guideMeta: meta.guideMeta }),
        verifiedHtml: verifiedFooterHtml(entities),
        ads: meta.ads ?? 'none',
        scripts: meta.scripts || [],
        robots: meta.robots,
    }));
}

function build(context = {}, { write = true, root = ROOT } = {}) {
    const entities = context.entities ?? readJson(path.join(root, 'data.json'), null);
    if (!entities) throw new Error('build-pages: data.json missing');
    const changelog = context.changelog ?? readJson(path.join(root, 'changelog.json'), []);

    const sitemapXml = generateSitemap({ entities, changelog });
    const outputs = { sitemapXml, pages: {} };

    if (write) {
        fs.writeFileSync(path.join(root, 'sitemap.xml'), sitemapXml, 'utf8');
    }

    for (const page of publishedPageDefs()) {
        const html = buildPageHtml(page, { entities, changelog });
        outputs.pages[page.slug] = html;
        if (write) {
            const dir = path.join(root, page.slug);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
        }
    }

    return outputs;
}

function check({ root = ROOT } = {}) {
    const outputs = build({}, { write: false, root });
    const expected = [
        ['sitemap.xml', outputs.sitemapXml],
        ...Object.entries(outputs.pages).map(([slug, html]) => [`${slug}/index.html`, html]),
    ];
    const stale = [];
    for (const [rel, content] of expected) {
        const file = path.join(root, rel);
        if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) stale.push(rel);
    }
    return stale;
}

// Paths the Update Fees job commits when generated content changes.
function commitArtifacts() {
    return [
        'data.json',
        'index.html',
        'sitemap.xml',
        'tailwind.min.css',
        'changelog.json',
        'docs/guia-costos-reales-comercios.md',
        ...publishedSecondaryPaths(),
    ];
}

module.exports = {
    build,
    check,
    buildPageHtml,
    verifiedFooterHtml,
    commitArtifacts,
    publishedSecondaryPaths,
};

if (require.main === module) {
    if (process.argv.includes('--check')) {
        const rootIndex = process.argv.indexOf('--root');
        const root = rootIndex > -1 ? path.resolve(process.argv[rootIndex + 1]) : ROOT;
        const stale = check({ root });
        if (stale.length) {
            console.error(`✗ ${stale.length} generated file(s) out of date:`);
            for (const rel of stale) console.error(`  ${rel}`);
            console.error('Run: node scripts/build-pages.js');
            process.exit(1);
        }
        const out = build({}, { write: false, root });
        const count = Object.keys(out.pages).length;
        console.log(`✓ sitemap.xml and ${count} secondary page(s) match the files on disk`);
        process.exit(0);
    }
    const out = build();
    const count = Object.keys(out.pages).length;
    const urlCount = (out.sitemapXml.match(/<url>/g) || []).length;
    console.log(`✓ sitemap.xml (${urlCount} URLs)`);
    if (count) console.log(`✓ ${count} secondary page(s)`);
    else console.log('✓ no secondary pages published yet');
}