'use strict';

// Registry of public pages. Slugs are decided by SEO sign-off; secondary pages
// use directory URLs (slug/index.html) until publish is flipped in #95–#97.
const PAGES = [
    {
        id: 'home',
        slug: '',
        inSitemap: true,
        publish: 'index',
        lastmod: { kind: 'entities', ids: 'all' },
        priority: '1.0',
        changefreq: 'weekly',
    },
    {
        id: 'guia',
        slug: 'guia',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: 'all' },
        priority: '0.8',
        changefreq: 'weekly',
    },
    {
        id: 'cambios',
        slug: 'cambios',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'changelog' },
        priority: '0.6',
        changefreq: 'weekly',
    },
    {
        id: 'mercado-pago',
        slug: 'mercado-pago',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: ['mercadopago'] },
        priority: '0.7',
        changefreq: 'weekly',
    },
    {
        id: 'clover',
        slug: 'clover',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: ['clover'] },
        priority: '0.7',
        changefreq: 'weekly',
    },
    {
        id: 'uala-bis',
        slug: 'uala-bis',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: ['uala'] },
        priority: '0.7',
        changefreq: 'weekly',
    },
    {
        id: 'getnet',
        slug: 'getnet',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: ['getnet'] },
        priority: '0.7',
        changefreq: 'weekly',
    },
    {
        id: 'naranja-x',
        slug: 'naranja-x',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: ['naranjax'] },
        priority: '0.7',
        changefreq: 'weekly',
    },
    {
        id: 'payway',
        slug: 'payway',
        inSitemap: true,
        publish: true,
        lastmod: { kind: 'entities', ids: ['bna'] },
        priority: '0.7',
        changefreq: 'weekly',
    },
    {
        id: 'privacidad',
        slug: 'privacidad',
        inSitemap: false,
        publish: true,
    },
    {
        id: 'terminos',
        slug: 'terminos',
        inSitemap: false,
        publish: true,
    },
];

function sitemapPages() {
    return PAGES.filter((p) => p.inSitemap && (p.publish === 'index' || p.publish === true));
}

function publishedSecondaryPaths() {
    return PAGES.filter((p) => p.publish === true).map((p) => `${p.slug}/index.html`);
}

function pageIdFromSlug(slug) {
    if (!slug) return 'home';
    const page = PAGES.find((p) => p.slug === slug);
    return page ? page.id : slug;
}

function pageModule(id) {
    if (id === 'cambios') return require('./pages/cambios');
    if (id === 'guia') return require('./pages/guia');
    if (id === 'clover') return require('./pages/clover');
    if (id === 'mercado-pago') return require('./pages/mercado-pago');
    if (id === 'uala-bis') return require('./pages/uala-bis');
    if (id === 'getnet') return require('./pages/getnet');
    if (id === 'naranja-x') return require('./pages/naranja-x');
    if (id === 'payway') return require('./pages/payway');
    if (id === 'privacidad') return require('./pages/privacidad');
    if (id === 'terminos') return require('./pages/terminos');
    return null;
}

function publishedPageDefs() {
    return PAGES.filter((p) => p.publish === true).map((page) => {
        const impl = pageModule(page.id);
        if (!impl || typeof impl.pageMeta !== 'function' || typeof impl.renderBody !== 'function') {
            throw new Error(`page-registry: "${page.id}" is published but has no page module`);
        }
        return { ...page, ...impl };
    });
}

module.exports = {
    PAGES,
    sitemapPages,
    publishedSecondaryPaths,
    publishedPageDefs,
    pageIdFromSlug,
};