'use strict';

const { pageUrl } = require('./site-urls');
const { sitemapPages } = require('./page-registry');
const { TIME_ZONE } = require('./verification-date');

function toSitemapDate(isoString) {
    if (!isoString) return null;
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

function newestIso(isoStrings) {
    const times = isoStrings
        .map((iso) => new Date(iso).getTime())
        .filter((t) => !Number.isNaN(t));
    if (!times.length) return null;
    return new Date(Math.max(...times)).toISOString();
}

function pageLastmodIso(page, { entities, changelog }) {
    const rule = page.lastmod;
    if (rule.kind === 'entities') {
        const ids = rule.ids === 'all' ? entities.map((e) => e.id) : rule.ids;
        const wanted = new Set(ids);
        const stamps = entities
            .filter((e) => wanted.has(e.id))
            .map((e) => e.lastUpdated)
            .filter(Boolean);
        return newestIso(stamps);
    }
    if (rule.kind === 'changelog') {
        const stamps = (changelog || []).map((entry) => entry.date).filter(Boolean);
        return newestIso(stamps);
    }
    return null;
}

function pageLastmod(page, context) {
    return toSitemapDate(pageLastmodIso(page, context));
}

function generateSitemap(context) {
    const entries = sitemapPages().map((page) => {
        const lastmod = pageLastmod(page, context);
        if (!lastmod) {
            throw new Error(`sitemap: no lastmod for page "${page.id}"`);
        }
        return {
            loc: pageUrl(page.slug),
            lastmod,
            changefreq: page.changefreq,
            priority: page.priority,
        };
    });
    entries.sort((a, b) => a.loc.localeCompare(b.loc));
    const body = entries.map((url) => `  <url>
    <loc>${url.loc}</loc>
    <lastmod>${url.lastmod}</lastmod>
    <changefreq>${url.changefreq}</changefreq>
    <priority>${url.priority}</priority>
  </url>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

module.exports = {
    toSitemapDate,
    pageLastmod,
    pageLastmodIso,
    generateSitemap,
};