'use strict';

const fees = require('./fees/index.js');
const { PAGES } = require('./page-registry');
const { pageUrl, SITE_NAME } = require('./site-urls');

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

function isPublished(page) {
    return page && (page.publish === 'index' || page.publish === true);
}

function publishedMainNav() {
    return MAIN_NAV.filter((item) => isPublished(PAGES.find((p) => p.id === item.id)));
}

function publishedTopicNav() {
    return TOPIC_NAV.filter((item) => isPublished(PAGES.find((p) => p.id === item.id)));
}

function navLink(item, href, current) {
    const attrs = current ? ' aria-current="page"' : '';
    return `<li><a href="${href}"${attrs}>${esc(item.label)}</a></li>`;
}

function isPublishedPage(id) {
    return isPublished(PAGES.find((p) => p.id === id));
}

function siblingTopicLinks(currentId) {
    return publishedTopicNav()
        .filter((item) => item.id !== currentId)
        .map((item) => {
            const page = PAGES.find((p) => p.id === item.id);
            return { href: pageUrl(page.slug), label: item.label };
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

function siteNavHtml(currentSlug = '') {
    const links = publishedMainNav();
    if (!links.length) return '';
    const normalized = currentSlug === 'home' ? '' : currentSlug;
    const items = links.map((item) => {
        const current = normalized === item.slug;
        return navLink(item, pageUrl(item.slug), current);
    }).join('\n                ');
    return `            <nav class="site-nav" aria-label="Secciones">
                <ul>
                ${items}
                </ul>
            </nav>`;
}

function footerNavHtml(currentSlug = '') {
    const main = publishedMainNav();
    const topics = publishedTopicNav();
    if (!main.length) return '';
    const normalized = currentSlug === 'home' ? '' : currentSlug;
    const mainItems = main.map((item) => navLink(item, pageUrl(item.slug), normalized === item.slug)).join('\n                ');
    const topicItems = topics.map((item) => {
        const page = PAGES.find((p) => p.id === item.id);
        return navLink(item, pageUrl(page.slug), normalized === page.slug);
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

function headerInner({ currentSlug, updatedHtml }) {
    const nav = siteNavHtml(currentSlug);
    const updated = updatedHtml
        ? `            <p class="site-updated">${updatedHtml}</p>`
        : '';
    return `    <header class="site-header">
        <div class="wrap site-header-inner">
            <a href="/" class="wordmark" aria-label="${esc(SITE_NAME)}, inicio">
                <span class="wordmark-mark" aria-hidden="true"></span>cobrocontarjeta<span class="wordmark-tld">.com.ar</span>
            </a>
${nav ? `${nav}\n` : ''}${updated}
        </div>
    </header>`;
}

function footerInner({ currentSlug }) {
    const nav = footerNavHtml(currentSlug);
    return `    <footer class="site-footer">
        <div class="wrap">
            <p class="wordmark"><span class="wordmark-mark" aria-hidden="true"></span>cobrocontarjeta<span class="wordmark-tld">.com.ar</span></p>
${nav ? `${nav}\n` : ''}            <p>Herramienta independiente, sin afiliación con las entidades mencionadas. Verificá siempre las fuentes oficiales.</p>
            <p><a href="https://github.com/jrusco/monitor-comisiones-bancarias" rel="noopener" target="_blank">Código abierto en GitHub</a> · Licencia Apache 2.0</p>
        </div>
    </footer>`;
}

function isPublishedPage(id) {
    return isPublished(PAGES.find((p) => p.id === id));
}

function siblingTopicLinks(currentId) {
    return publishedTopicNav()
        .filter((item) => item.id !== currentId)
        .map((item) => {
            const page = PAGES.find((p) => p.id === item.id);
            return { href: pageUrl(page.slug), label: item.label };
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
    MAIN_NAV,
    TOPIC_NAV,
    publishedMainNav,
    publishedTopicNav,
    isPublishedPage,
    siblingTopicLinks,
    publishedGuideAndChangelog,
    siteNavHtml,
    footerNavHtml,
    headerInner,
    footerInner,
    isPublishedPage,
    siblingTopicLinks,
    publishedGuideAndChangelog,
};