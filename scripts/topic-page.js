'use strict';

const fees = require('./fees/index.js');
const { pageUrl, ORIGIN } = require('./site-urls');
const { RI_NOTE } = require('./topic-lead');
const {
    renderProviderFeeTable,
    providerFootHtml,
    providerNoteItems,
    embedProviderNamesInPlain,
    sharedValue,
    buildTime,
} = require('./render-provider-html');
const { markStale } = require('./verification-date');

const esc = fees.escapeHtml;

function breadcrumbVisible(shortLabel) {
    return `        <nav class="breadcrumb" aria-label="Ruta">
            <ol>
                <li><a href="/">Calculadora</a></li>
                <li aria-hidden="true">/</li>
                <li><span aria-current="page">${esc(shortLabel)}</span></li>
            </ol>
        </nav>`;
}

/**
 * The forest-green opening band of every page but the home: breadcrumb, H1 and a one-line
 * subtitle. It is full width, so it goes before the page's .wrap.
 */
function pageBandHtml({ breadcrumbLabel, h1, subtitleHtml, subtitleClass }) {
    return `        <div class="page-band">
        <div class="wrap">
${breadcrumbVisible(breadcrumbLabel)}
            <h1>${esc(h1)}</h1>
            <p class="${subtitleClass}">${subtitleHtml}</p>
        </div>
        </div>`;
}

const CEILING_NOTE = /^Son las comisiones máximas que publica la fuente/;
// One line at 20 px in the 1104 px shell.
const ANSWER_MAX = 110;

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Text of an HTML fragment as a reader sees it: no tags, entities decoded, spaces collapsed. */
function plainText(html) {
    return String(html)
        .replace(/<[^>]*>/g, '')
        .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e])
        .replace(/[\s\u00a0]+/g, ' ')
        .trim();
}

// A <select> in the answer reads as its chosen option, not as all its options.
function collapseSelects(html) {
    return String(html).replace(/<select\b[^>]*>([\s\S]*?)<\/select>/g, (all, options) => {
        const chosen = options.match(/<option\b[^>]*\bselected\b[^>]*>([^<]*)<\/option>/) || options.match(/<option\b[^>]*>([^<]*)<\/option>/);
        return chosen ? chosen[1] : '';
    });
}

/**
 * One drawer: `<details class="faq-item">`, closed unless `open`. The summary names what is
 * inside and says how many ("Ver las 5 opciones de cuotas sin interés"), never just "Ver más".
 */
function drawerHtml({ summary, bodyHtml, open = false }) {
    const label = String(summary || '').trim();
    if (!label) throw new Error('topic-page: a drawer needs a summary that names what is inside');
    if (/^ver m[aá]s\.?$/i.test(label)) throw new Error('topic-page: a drawer summary must name its content, not "Ver más"');
    return `<details class="faq-item topic-drawer"${open ? ' open' : ''}><summary>${esc(label)}</summary><div class="topic-drawer-body">${bodyHtml}</div></details>`;
}

/**
 * Provider topic page, top to bottom: the band (breadcrumb, H1, one-sentence answer), lead amounts,
 * fee table with its source line, then closed drawers (notes first). Nothing else: the header
 * and footer already link to the calculator, the guide and the other providers.
 */
function topicSectionHtml({
    pageId,
    breadcrumbLabel,
    h1,
    answerHtml,
    leadHtml,
    metaHtml,
    providerName,
    tableHtml,
    terminalHtml = '',
    extraFacts = [],
    drawers = [],
}) {
    const answerLength = plainText(collapseSelects(answerHtml)).length;
    if (answerLength > ANSWER_MAX) {
        throw new Error(`topic-page: the answer on "${pageId}" is ${answerLength} characters; the limit is ${ANSWER_MAX}`);
    }
    if (!leadHtml) throw new Error(`topic-page: "${pageId}" needs the lead amounts (renderLeadMoney)`);
    if (!providerName) throw new Error(`topic-page: "${pageId}" needs a provider name`);

    const notes = [RI_NOTE, ...extraFacts];
    const notesDrawer = drawerHtml({
        summary: 'Cosas a tener en cuenta',
        bodyHtml: `<ul class="provider-notes">
                    ${notes.map((line) => `<li>${line}</li>`).join('\n                    ')}
                </ul>`,
    });
    const drawersBlock = `        <div class="topic-drawers">
            ${[notesDrawer, ...drawers].join('\n            ')}
        </div>`;

    return `${pageBandHtml({ breadcrumbLabel: breadcrumbLabel || h1, h1, subtitleHtml: answerHtml, subtitleClass: 'topic-answer' })}
        <div class="wrap">
            <div class="topic-page">
${leadHtml}
                <section class="topic-table" aria-labelledby="topic-table-title">
                    <h2 id="topic-table-title" class="sr-only">Comisiones de ${esc(providerName)}</h2>
${tableHtml}
                    ${metaHtml}
                </section>${terminalHtml ? `
                <p class="topic-terminal">${terminalHtml}</p>` : ''}
${drawersBlock}
            </div>
        </div>`;
}

function entityById(entities, id) {
    const entity = entities.find((e) => e.id === id);
    if (!entity) throw new Error(`topic-page: missing entity "${id}" in data.json`);
    return entity;
}

function renderEntitySurfaceTable(entity, entities) {
    const now = buildTime(entities);
    markStale(entities, now);
    return {
        tableHtml: renderProviderFeeTable(entity, entities, now, { includeNotes: false, includeFoot: false }),
        metaHtml: providerFootHtml(entity, now),
        // The lead already says "Tu contrato puede tener una comisión menor".
        noteItems: providerNoteItems(entity, entities, { cuotas: !entity.cuotas?.plans?.length }).filter((n) => !CEILING_NOTE.test(n)),
    };
}

const nbspPct = (text) => String(text).replace(/ %/g, '\u00a0%');

function cuotasPlanCell(entity, plan) {
    const opt = fees.options([entity], `credito-${plan.cuotas}`)[0];
    if (!opt) throw new Error(`renderTopicCuotasSection: no published cost for ${entity.id} ${plan.cuotas} cuotas`);
    const ceiling = opt.isMaximum && opt.arancel ? '<span class="g-sub">Comisión máxima publicada</span>' : '';
    return `<span class="g-amt">${nbspPct(fees.rateText(opt.arancel))} + ${nbspPct(fees.pct(opt.financing))}</span>${ceiling}`;
}

/**
 * Cuotas drawer for topic pages (Getnet, Ualá Bis, …): two columns, Plan and the combined
 * commission + financing cost. The payout term is the same on every row, so it sits in the
 * caption instead of a column.
 */
function renderTopicCuotasSection(entity, entities = [entity]) {
    const cuotas = entity.cuotas;
    if (!cuotas?.plans?.length) return '';
    const plans = [...cuotas.plans].sort((a, b) => a.cuotas - b.cuotas);
    const name = esc(fees.displayName(entity.name));
    const term = cuotas.term ? fees.termLabel(cuotas.term) : '';
    const caption = term
        ? `<caption class="g-caption">Cuotas sin interés de ${name}. Acreditación: ${esc(term)}.</caption>`
        : `<caption class="sr-only">Cuotas sin interés de ${name}</caption>`;
    const rows = plans.map((plan) => `
                        <tr>
                            <th scope="row">${plan.cuotas} cuotas</th>
                            <td class="num">${cuotasPlanCell(entity, plan)}</td>
                        </tr>`).join('');
    const notes = (cuotas.notes || []).map((n) => `<li>${embedProviderNamesInPlain(n, entities)}</li>`).join('');
    const source = cuotas.url
        ? `
                    <p class="provider-note"><a href="${esc(cuotas.url)}" rel="noopener" target="_blank">Fuente</a></p>`
        : '';
    return drawerHtml({
        summary: `Ver las ${plans.length} opciones de cuotas sin interés`,
        bodyHtml: `<table class="faq-table">
                        ${caption}
                        <thead><tr><th scope="col">Plan</th><th scope="col" class="num">Comisión + costo financiero + IVA</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>${notes ? `
                    <ul class="provider-notes">${notes}</ul>` : ''}${source}`,
    });
}

function webPageJsonLd({ name, slug, dateModified }) {
    return {
        '@type': 'WebPage',
        name,
        url: pageUrl(slug),
        inLanguage: 'es-AR',
        dateModified,
        about: { '@id': `${ORIGIN}/#datos` },
        isPartOf: {
            '@type': 'WebSite',
            name: 'cobrocontarjeta.com.ar',
            url: `${ORIGIN}/`,
        },
    };
}

module.exports = {
    topicSectionHtml,
    drawerHtml,
    plainText,
    collapseSelects,
    sharedValue,
    ANSWER_MAX,
    entityById,
    renderEntitySurfaceTable,
    renderTopicCuotasSection,
    webPageJsonLd,
    pageBandHtml,
};