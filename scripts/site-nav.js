'use strict';

const { PAGES } = require('./page-registry');

const MAIN_NAV = [
    { id: 'home', label: 'Calculadora', slug: '' },
    { id: 'guia', label: 'Guía de costos', slug: 'guia' },
    { id: 'cambios', label: 'Registro de cambios', slug: 'cambios' },
];

function isPublishedPage(id) {
    const page = PAGES.find((p) => p.id === id);
    return page && (page.publish === true || page.publish === 'index');
}

function mainNavItems() {
    return MAIN_NAV.filter((item) => isPublishedPage(item.id));
}

function navHref(slug) {
    return slug ? `/${slug}/` : '/';
}

function navItemAttrs(currentId, itemId) {
    return currentId === itemId ? ' aria-current="page"' : '';
}

function siteNavHtml({ currentId = 'home' } = {}) {
    const items = mainNavItems();
    if (items.length < 2) return '';
    const lis = items.map((item) =>
        `<li><a href="${navHref(item.slug)}"${navItemAttrs(currentId, item.id)}>${item.label}</a></li>`)
        .join('\n                        ');
    return `            <nav class="site-nav" aria-label="Secciones">
                        <ul>
                        ${lis}
                        </ul>
            </nav>`;
}

function footerNavHtml({ currentId = 'home' } = {}) {
    const items = mainNavItems();
    if (!items.length) return '';
    const lis = items.map((item) =>
        `<li><a href="${navHref(item.slug)}"${navItemAttrs(currentId, item.id)}>${item.label}</a></li>`)
        .join('\n                ');
    return `            <nav class="footer-nav" aria-label="Páginas del sitio">
                <ul class="footer-nav-main">
                ${lis}
                </ul>
            </nav>`;
}

module.exports = {
    MAIN_NAV,
    mainNavItems,
    siteNavHtml,
    footerNavHtml,
    navHref,
};