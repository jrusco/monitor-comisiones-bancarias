'use strict';

const { PAGES } = require('./page-registry');
const { pageUrl } = require('./site-urls');
const fees = require('./fees/index.js');

const esc = fees.escapeHtml;

const MAIN_NAV = [
    { id: 'home', label: 'Calculadora' },
    { id: 'guia', label: 'Guía de costos' },
    { id: 'cambios', label: 'Registro de cambios' },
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
    if (!page) return false;
    return page.publish === true || page.publish === 'index';
}

function navLinkAttrs(id, currentId) {
    return id === currentId ? ' aria-current="page"' : '';
}

function headerNavHtml(currentId = '') {
    const items = MAIN_NAV.filter((item) => isPublishedPage(item.id));
    if (!items.length) return '';
    const lis = items.map((item) => {
        const slug = PAGES.find((p) => p.id === item.id)?.slug ?? '';
        return `<li><a href="${esc(pageUrl(slug))}"${navLinkAttrs(item.id, currentId)}>${esc(item.label)}</a></li>`;
    }).join('');
    return `            <nav class="site-nav" aria-label="Secciones">
                <ul>
                    ${lis}
                </ul>
            </nav>`;
}

function footerNavHtml(currentId = '') {
    const mainItems = MAIN_NAV.filter((item) => isPublishedPage(item.id));
    const topicItems = TOPIC_NAV.filter((item) => isPublishedPage(item.id));
    if (!mainItems.length && !topicItems.length) return '';
    const mainList = mainItems.length
        ? `<ul class="footer-nav-main">
                ${mainItems.map((item) => {
        const slug = PAGES.find((p) => p.id === item.id)?.slug ?? '';
        return `<li><a href="${esc(pageUrl(slug))}"${navLinkAttrs(item.id, currentId)}>${esc(item.label)}</a></li>`;
    }).join('\n                ')}
            </ul>`
        : '';
    const topicList = topicItems.length
        ? `<ul class="footer-nav-topics">
                ${topicItems.map((item) => {
        const slug = PAGES.find((p) => p.id === item.id)?.slug ?? '';
        return `<li><a href="${esc(pageUrl(slug))}"${navLinkAttrs(item.id, currentId)}>${esc(item.label)}</a></li>`;
    }).join('\n                ')}
            </ul>`
        : '';
    return `            <nav class="footer-nav" aria-label="Páginas del sitio">
${mainList}
${topicList}
            </nav>`;
}

function siblingTopicLinks(currentId) {
    return TOPIC_NAV
        .filter((item) => isPublishedPage(item.id) && item.id !== currentId)
        .map((item) => {
            const slug = PAGES.find((p) => p.id === item.id)?.slug ?? item.id;
            return { href: pageUrl(slug), label: item.label };
        });
}

function publishedGuideAndChangelog() {
    const out = [];
    if (isPublishedPage('guia')) {
        out.push({ href: pageUrl('guia'), label: 'Guía de costos' });
    }
    if (isPublishedPage('cambios')) {
        out.push({ href: pageUrl('cambios'), label: 'Registro de cambios' });
    }
    return out;
}

module.exports = {
    headerNavHtml,
    footerNavHtml,
    siblingTopicLinks,
    publishedGuideAndChangelog,
    isPublishedPage,
    MAIN_NAV,
    TOPIC_NAV,
};