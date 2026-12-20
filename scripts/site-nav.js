'use strict';

const fees = require('./fees/index.js');
const { PAGES } = require('./page-registry');
const { pageUrl } = require('./site-urls');

const esc = fees.escapeHtml;

const MAIN_NAV = [
    { id: 'home', label: 'Calculadora', slug: '' },
    { id: 'guia', label: 'Guía de costos', slug: 'guia' },
    { id: 'cambios', label: 'Registro de cambios', slug: 'cambios' },
];

const TOPIC_NAV = [
    { id: 'posnet', label: 'Posnet' },
    { id: 'mercado-pago', label: 'Mercado Pago por provincia' },
    { id: 'uala-bis', label: 'Ualá Bis' },
    { id: 'getnet', label: 'Getnet' },
    { id: 'naranja-x', label: 'Naranja X' },
    { id: 'payway', label: 'Payway' },
];

function isPublishedPage(id) {
    const page = PAGES.find((p) => p.id === id);
    return page && (page.publish === true || page.publish === 'index');
}

function mainNavItems() {
    return MAIN_NAV.filter((item) => isPublishedPage(item.id));
}

function topicNavItems() {
    return TOPIC_NAV.filter((item) => isPublishedPage(item.id));
}

function navHref(slug) {
    return slug ? `/${slug}/` : '/';
}

function navItemAttrs(currentId, itemId) {
    return currentId === itemId ? ' aria-current="page"' : '';
}

function navLink(item, href, current) {
    const attrs = current ? ' aria-current="page"' : '';
    return `<li><a href="${href}"${attrs}>${esc(item.label)}</a></li>`;
}

function siteNavHtml({ currentId = 'home' } = {}) {
    const items = mainNavItems();
    if (items.length < 2) return '';
    const lis = items.map((item) =>
        navLink(item, navHref(item.slug), currentId === item.id)).join('\n                ');
    return `            <nav class="site-nav" aria-label="Secciones">
                <ul>
                ${lis}
                </ul>
            </nav>`;
}

function footerNavHtml({ currentId = 'home' } = {}) {
    const main = mainNavItems();
    const topics = topicNavItems();
    if (!main.length) return '';
    const mainItems = main.map((item) =>
        navLink(item, navHref(item.slug), currentId === item.id)).join('\n                ');
    const topicItems = topics.map((item) => {
        const page = PAGES.find((p) => p.id === item.id);
        return navLink(item, navHref(page.slug), currentId === item.id);
    }).join('\n                ');
    const topicBlock = topicItems
        ? `\n            <ul class="footer-nav-topics">
                ${topicItems}
            </ul>`
        : '';
    return `            <nav class="footer-nav" aria-label="Páginas del sitio">
            <ul class="footer-nav-main">
                ${mainItems}
            </ul>${topicBlock}
            </nav>`;
}

function siblingTopicLinks(currentId) {
    return topicNavItems()
        .filter((item) => item.id !== currentId)
        .map((item) => {
            const page = PAGES.find((p) => p.id === item.id);
            return { href: navHref(page.slug), label: item.label };
        });
}

function publishedGuideAndChangelog() {
    const out = [];
    if (isPublishedPage('guia')) {
        out.push({ href: navHref('guia'), label: 'Guía de costos' });
    }
    if (isPublishedPage('cambios')) {
        out.push({ href: navHref('cambios'), label: 'Registro de cambios' });
    }
    return out;
}

module.exports = {
    MAIN_NAV,
    TOPIC_NAV,
    mainNavItems,
    topicNavItems,
    isPublishedPage,
    siblingTopicLinks,
    publishedGuideAndChangelog,
    siteNavHtml,
    footerNavHtml,
    navHref,
};