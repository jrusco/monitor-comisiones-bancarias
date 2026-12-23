'use strict';

const fees = require('./fees/index.js');
const { PAGES } = require('./page-registry');

const esc = fees.escapeHtml;

const MAIN_NAV = [
    { id: 'home', label: 'Calculadora', slug: '' },
    { id: 'guia', label: 'Guía de costos', slug: 'guia' },
    { id: 'cambios', label: 'Registro de cambios', slug: 'cambios' },
];

const TOPIC_NAV = [
    { id: 'clover', label: 'Clover' },
    { id: 'mercado-pago', label: 'Mercado Pago' },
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

function navLink(item, href, current) {
    const attrs = current ? ' aria-current="page"' : '';
    return `<li><a href="${href}"${attrs}>${esc(item.label)}</a></li>`;
}

function topicLinks(currentId) {
    return topicNavItems().map((item) => {
        const page = PAGES.find((p) => p.id === item.id);
        return { item, href: navHref(page.slug), current: currentId === item.id };
    });
}

// Desktop labels: a short form from 768 to 1023 px keeps the bar on one row.
// The full label stays in the accessible name.
const DESKTOP_LABELS = {
    guia: (item) => `Guía<span class="nav-long"> de costos</span>`,
    cambios: (item) => `<span class="nav-short">Cambios</span><span class="nav-long">${esc(item.label)}</span>`,
};

function desktopLink(item, current) {
    const attrs = current ? ' aria-current="page"' : '';
    const href = navHref(item.slug);
    const visible = DESKTOP_LABELS[item.id];
    if (!visible) return `<li><a href="${href}"${attrs}>${esc(item.label)}</a></li>`;
    return `<li><a href="${href}"${attrs}><span aria-hidden="true">${visible(item)}</span><span class="sr-only">${esc(item.label)}</span></a></li>`;
}

// Header navigation: a Menú drawer below 768 px, an inline bar with a
// Proveedores dropdown from 768 px. Both are native <details>, so they work
// without JavaScript. `verified` ({ datetime, text }) adds the date line to the drawer.
function siteNavHtml({ currentId = 'home', verified } = {}) {
    const items = mainNavItems();
    if (items.length < 2) return '';
    const topics = topicLinks(currentId);
    const toolLis = items.map((item) => navLink(item, navHref(item.slug), currentId === item.id)).join('\n');
    const desktopLis = items.map((item) => desktopLink(item, currentId === item.id)).join('\n');
    const topicLis = topics.map(({ item, href, current }) => navLink(item, href, current)).join('\n');
    const inSection = topics.some((t) => t.current);
    const meta = verified && verified.datetime
        ? `\n<p class="nav-meta">Verificado el <time class="verified-date" datetime="${esc(verified.datetime)}">${esc(verified.text)}</time></p>`
        : '';
    const drawerProviders = topics.length
        ? `\n<nav aria-labelledby="nav-prov-label">
<p class="nav-group-label" id="nav-prov-label">Proveedores</p>
<ul class="nav-providers">
${topicLis}
</ul>
</nav>`
        : '';
    const dropdown = topics.length
        ? `\n<li><details class="nav-drop">
<summary class="nav-sum${inSection ? ' is-section' : ''}">Proveedores<span class="nav-caret" aria-hidden="true"></span></summary>
<div class="nav-panel"><ul aria-label="Proveedores">
${topicLis}
</ul></div>
</details></li>`
        : '';
    return `<details class="site-menu">
<summary class="nav-sum site-menu-sum">Menú<span class="nav-caret" aria-hidden="true"></span></summary>
<div class="nav-drawer">
<div class="wrap nav-drawer-grid">
<nav aria-labelledby="nav-tools-label">
<p class="nav-group-label" id="nav-tools-label">Herramientas</p>
<ul>
${toolLis}
</ul>
</nav>${drawerProviders}${meta}
</div>
</div>
</details>
<nav class="site-nav" aria-label="Secciones">
<ul class="nav-links">
${desktopLis}${dropdown}
</ul>
</nav>`;
}

// Two labeled columns (Herramientas, Proveedores); the labels show on phones only.
function footerNavHtml({ currentId = 'home' } = {}) {
    const main = mainNavItems();
    if (!main.length) return '';
    const topics = topicLinks(currentId);
    const mainItems = main.map((item) =>
        navLink(item, navHref(item.slug), currentId === item.id)).join('\n                ');
    const topicItems = topics.map(({ item, href, current }) => navLink(item, href, current)).join('\n                ');
    const topicBlock = topicItems
        ? `\n            <div><p class="footer-col-label">Proveedores</p><ul class="footer-nav-topics">
                ${topicItems}
            </ul></div>`
        : '';
    return `            <nav class="footer-nav" aria-label="Páginas del sitio">
            <div><p class="footer-col-label">Herramientas</p><ul class="footer-nav-main">
                ${mainItems}
            </ul></div>${topicBlock}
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
