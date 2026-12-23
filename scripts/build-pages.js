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
const { formatDate, verificationSummary } = require('./verification-date');
const fees = require('./fees/index.js');

const ROOT = path.join(__dirname, '..');

function readJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function updatedHeaderHtml(entities) {
    const summary = verificationSummary(entities);
    const dateText = summary.datetime
        ? `<span class="updated-date">${fees.escapeHtml(formatDate(summary.datetime))}</span>`
        : 'Sin fecha de verificación';
    const html = summary.datetime
        ? `<time id="globalLastUpdated" datetime="${fees.escapeHtml(summary.datetime)}"><span class="updated-long">Verificado el </span><span class="updated-short" aria-hidden="true">Verif. </span>${dateText}</time>`
        : 'Sin fecha de verificación';
    return html;
}

function verifiedForNav(entities) {
    const summary = verificationSummary(entities);
    return summary.datetime ? { datetime: summary.datetime, text: formatDate(summary.datetime) } : null;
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
    return renderPage({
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
        updatedHtml: updatedHeaderHtml(entities),
        verified: verifiedForNav(entities),
        ads: meta.ads ?? 'none',
        scripts: meta.scripts || [],
    });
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
    buildPageHtml,
    updatedHeaderHtml,
    commitArtifacts,
    publishedSecondaryPaths,
};

if (require.main === module) {
    const out = build();
    const count = Object.keys(out.pages).length;
    const urlCount = (out.sitemapXml.match(/<url>/g) || []).length;
    console.log(`✓ sitemap.xml (${urlCount} URLs)`);
    if (count) console.log(`✓ ${count} secondary page(s)`);
    else console.log('✓ no secondary pages published yet');
}