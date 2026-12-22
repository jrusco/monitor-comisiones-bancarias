'use strict';

const fees = require('../fees/index.js');
const { formatDate, verificationSummary } = require('../verification-date');
const { ORIGIN, SITE_NAME, pageUrl } = require('../site-urls');
const { siblingTopicLinks } = require('../site-nav');
const { displayConcept } = require('../render-provider-html');
const { faqTableScrollOpen, faqTableScrollClose } = require('../faq-table-scroll');

const esc = fees.escapeHtml;

const TITLE = 'Registro de cambios en las comisiones por cobrar con tarjeta';
const DESCRIPTION = 'Mirá qué comisiones por cobrar con tarjeta cambiaron y cuándo lo detectamos. Revisamos las páginas oficiales de cada proveedor todos los domingos.';
const INTRO = 'Cada domingo revisamos las páginas oficiales de cada proveedor. Acá queda cada cambio que encontramos, con la fecha en que lo detectamos.';
const EMPTY = 'Todavía no registramos cambios.';

// Rates in changelog.json use a dot decimal; the page uses Argentine spacing
// and the same payout wording as the rest of the site.
function normalizePayout(text) {
    return String(text)
        .replace(/\b24\s*hs\s+hábiles\b/gi, '24 horas hábiles')
        .replace(/\b48\s*hs\b/gi, '48 horas')
        .replace(/\b24\s*hs\b/gi, '24 horas')
        .replace(/\b8-10\s+días\s+hábiles\b/gi, '8 a 10 días hábiles')
        .replace(/\bInmediat[oa]\b/gi, 'en el momento');
}

function displayRate(value) {
    if (value == null || value === '') return null;
    return normalizePayout(String(value)
        .replace(/(\d)\.(\d)/g, '$1,$2')
        .replace(/(\d(?:,\d+)?)\s*%/g, '$1 %'));
}

function changeLine(change) {
    const { field, from, to, concept, province, entityName } = change;
    const where = province ? ` (${province})` : '';
    const head = `${displayConcept(concept)}${where}`;
    const provider = entityName ? fees.displayName(entityName) : '';
    const a = from == null ? null : (displayRate(from) ?? String(from));
    const b = to == null ? null : (displayRate(to) ?? String(to));

    if (field === 'entity' && to) {
        return { head: '', text: `Sumamos ${b}` };
    }
    if (field === 'fee') {
        if (from == null && b != null) return { head, text: `Nueva fila: ${b}` };
        if (to == null && a != null) return { head, text: `Se quitó: ${a}` };
    }
    if (field === 'rate') {
        if (a === b) return null;
        if (a == null && b != null) return { head, text: `Nueva comisión: ${b}` };
        if (b == null && a != null) return { head, text: `Se quitó: ${a}` };
        return { head, text: `de ${a} a ${b}` };
    }
    if (field === 'cuotas') {
        if (from == null && b != null) return { head, text: `Empezamos a mostrar las comisiones de cuotas sin interés${provider ? ` de ${provider}` : ''}` };
        if (to == null && a != null) return { head, text: `Dejamos de mostrar las comisiones de cuotas sin interés${provider ? ` de ${provider}` : ''}` };
        if (a === b) return null;
        return { head, text: `Cambiamos las comisiones de cuotas sin interés: de ${a} a ${b}` };
    }
    if (field === 'ratesByProvince') {
        if (from == null && b != null) return { head, text: `Agregamos comisiones por provincia (${b})` };
        if (to == null && a != null) return { head, text: 'Quitamos las comisiones por provincia' };
        if (a === b) return null;
        return { head, text: `Cambiamos las comisiones por provincia: de ${a} a ${b}` };
    }
    if (field === 'province') {
        if (from == null && b != null) return { head: `Provincia: ${b}`, text: `Agregamos las comisiones de ${b}` };
        if (to == null && a != null) return { head: `Provincia: ${a}`, text: `Quitamos las comisiones de ${a}` };
    }
    if (field === 'financing' || field === 'arancel') {
        if (from == null && b != null) return { head, text: `Empezamos a mostrar ${displayConcept(concept)}: ${b}` };
        if (to == null && a != null) return { head, text: `Dejamos de mostrar ${displayConcept(concept)}: ${a}` };
        if (a === b) return null;
        return { head, text: `de ${a} a ${b}` };
    }
    if (a != null && b != null && a === b) return null;
    if (a == null && b != null) return { head, text: `Empezamos a mostrar ${b}` };
    if (b == null && a != null) return { head, text: `Dejamos de mostrar ${a}` };
    return { head, text: `de ${a} a ${b}` };
}

function flattenChangelog(changelog, entities = []) {
    const byId = new Map(entities.map((entity) => [entity.id, entity]));
    const rows = [];
    for (const entry of changelog || []) {
        const current = byId.get(entry.entity);
        const entityName = fees.displayName(current ? current.name : entry.entityName);
        for (const c of entry.changes || []) {
            rows.push({
                date: entry.date,
                entity: entry.entity,
                entityName,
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

function changeList(changelog, entities) {
    const rows = flattenChangelog(changelog, entities);
    const entries = rows.map((row) => ({ row, line: changeLine(row) })).filter(({ line }) => line);
    if (!entries.length) {
        return `<p class="changelog-empty">${esc(EMPTY)}</p>`;
    }
    return `<ol class="changelog-list">
${entries.map(({ row, line }) => {
        const when = formatDate(row.date);
        const head = [row.entityName, line.head].filter(Boolean).join(' · ');
        return `                <li class="changelog-entry">
                    <p class="changelog-detected">Detectado el ${esc(when)}</p>
                    <p class="changelog-head">${esc(head)}</p>
                    <p class="changelog-change">${esc(line.text)}</p>
                </li>`;
    }).join('\n')}
            </ol>`;
}

function siblingLinks() {
    return siblingTopicLinks('cambios')
        .map((link) => `<li><a href="${esc(link.href)}">${esc(link.label)}</a></li>`)
        .join('\n                    ');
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
            ${changeList(changelog, entities)}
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