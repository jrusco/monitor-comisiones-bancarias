'use strict';

const fees = require('../fees/index.js');
const { formatDate, verificationSummary } = require('../verification-date');
const { ORIGIN, SITE_NAME, pageUrl } = require('../site-urls');
const { navHref } = require('../site-nav');
const { faqTableScrollOpen, faqTableScrollClose } = require('../faq-table-scroll');

const esc = fees.escapeHtml;

const TITLE = 'Registro de cambios en las comisiones por cobrar con tarjeta';
const DESCRIPTION = 'Mirá qué comisiones por cobrar con tarjeta cambiaron y cuándo lo detectamos. Revisamos las páginas oficiales de cada proveedor todos los domingos.';
const INTRO = 'Cada domingo revisamos las páginas oficiales de cada proveedor. Acá queda cada cambio que encontramos, con la fecha en que lo detectamos.';
const EMPTY = 'Todavía no registramos cambios.';

function isGuiaPublished() {
    const { PAGES } = require('../page-registry');
    const guia = PAGES.find((p) => p.id === 'guia');
    return guia && guia.publish === true;
}

// Rates in changelog.json use a dot decimal; the page uses Argentine spacing.
function displayRate(value) {
    if (value == null || value === '') return null;
    return String(value)
        .replace(/(\d)\.(\d)/g, '$1,$2')
        .replace(/(\d(?:,\d+)?)\s*%/g, '$1 %');
}

function changeLine(change) {
    const { field, from, to, concept, province } = change;
    const where = province ? ` (${province})` : '';
    const head = `${concept}${where}`;

    if (field === 'entity' && to) {
        return { head: 'Nueva entidad', text: to };
    }
    if (field === 'fee' && from == null && to) {
        return { head, text: `Nueva fila: ${displayRate(to) || to}` };
    }
    if (field === 'fee' && to == null && from) {
        return { head, text: `Se quitó: ${displayRate(from) || from}` };
    }
    if (field === 'rate') {
        const a = displayRate(from) || from;
        const b = displayRate(to) || to;
        return { head, text: `de ${a} a ${b}` };
    }
    if (field === 'cuotas' || field === 'ratesByProvince' || field === 'province' || field === 'financing' || field === 'arancel') {
        const a = from == null ? '—' : (displayRate(from) || from);
        const b = to == null ? '—' : (displayRate(to) || to);
        return { head, text: `de ${a} a ${b}` };
    }
    const a = from == null ? '—' : (displayRate(from) || from);
    const b = to == null ? '—' : (displayRate(to) || to);
    return { head, text: `de ${a} a ${b}` };
}

function flattenChangelog(changelog) {
    const rows = [];
    for (const entry of changelog || []) {
        for (const c of entry.changes || []) {
            rows.push({
                date: entry.date,
                entityName: entry.entityName,
                ...c,
            });
        }
    }
    rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return rows;
}

function newestDetectionIso(changelog) {
    const stamps = (changelog || []).map((entry) => entry.date).filter(Boolean);
    if (!stamps.length) return null;
    const max = Math.max(...stamps.map((iso) => new Date(iso).getTime()).filter((t) => !Number.isNaN(t)));
    return Number.isNaN(max) ? null : new Date(max).toISOString();
}

function pageMeta({ entities, changelog }) {
    const dateModified = newestDetectionIso(changelog) || verificationSummary(entities).datetime;
    const canonical = pageUrl('cambios');
    return {
        title: TITLE,
        description: DESCRIPTION,
        ogTitle: TITLE,
        ogDescription: DESCRIPTION,
        breadcrumbNames: ['Registro de cambios'],
        ads: 'none',
        extraJsonLd: [{
            '@type': 'WebPage',
            name: TITLE,
            url: canonical,
            inLanguage: 'es-AR',
            dateModified,
            isPartOf: {
                '@type': 'WebSite',
                name: SITE_NAME,
                url: `${ORIGIN}/`,
            },
        }],
    };
}

function verificationTable(entities) {
    const rows = entities.map((entity) => {
        const when = entity.lastUpdated ? formatDate(entity.lastUpdated) : 'Sin fecha';
        return `<tr><th scope="row">${esc(fees.displayName(entity.name))}</th><td>Verificado el ${esc(when)}</td></tr>`;
    }).join('\n                        ');
    return `${faqTableScrollOpen('Fecha de verificación por proveedor')}
                    <table class="faq-table changelog-verify">
                        <caption class="sr-only">Última verificación de cada proveedor</caption>
                        <thead><tr><th scope="col">Proveedor</th><th scope="col">Última verificación</th></tr></thead>
                        <tbody>
                        ${rows}
                        </tbody>
                    </table>
                ${faqTableScrollClose}`;
}

function changeList(changelog) {
    const rows = flattenChangelog(changelog);
    if (!rows.length) {
        return `<p class="changelog-empty">${esc(EMPTY)}</p>`;
    }
    return `<ol class="changelog-list">
${rows.map((row) => {
        const when = formatDate(row.date);
        const { head, text } = changeLine(row);
        return `                <li class="changelog-entry">
                    <p class="changelog-detected">Detectado el ${esc(when)}</p>
                    <p class="changelog-head">${esc(row.entityName)} · ${esc(head)}</p>
                    <p class="changelog-change">${esc(text)}</p>
                </li>`;
    }).join('\n')}
            </ol>`;
}

function siblingLinks() {
    const links = [`<li><a href="${navHref('')}">Calculadora</a></li>`];
    if (isGuiaPublished()) {
        links.push(`<li><a href="${navHref('guia')}">Guía de costos</a></li>`);
    }
    return links.join('\n                    ');
}

function renderBody({ entities, changelog }) {
    return `        <section class="wrap section">
            <div class="page-column">
            <nav class="breadcrumb" aria-label="Ruta">
                <a href="/">Calculadora</a><span class="breadcrumb-sep" aria-hidden="true"> / </span><span aria-current="page">Registro de cambios</span>
            </nav>
            <h1>${esc(TITLE)}</h1>
            <p class="page-intro">${esc(INTRO)}</p>
            ${verificationTable(entities)}
            <h2 class="section-title changelog-title">Cambios detectados</h2>
            ${changeList(changelog)}
            <p class="topic-cta"><a href="/#calculadora">Calculá cuánto te queda de una venta</a></p>
            <h2 class="section-title topic-siblings-title">Otras comisiones por tema</h2>
            <ul class="topic-links">
                    ${siblingLinks()}
            </ul>
            </div>
        </section>`;
}

module.exports = {
    pageMeta,
    renderBody,
    flattenChangelog,
    changeLine,
    displayRate,
    TITLE,
    DESCRIPTION,
    INTRO,
    EMPTY,
};