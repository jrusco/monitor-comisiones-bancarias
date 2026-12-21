'use strict';

const fees = require('./fees/index.js');
const { pageUrl, ORIGIN } = require('./site-urls');
const { siblingTopicLinks, publishedGuideAndChangelog, isPublishedPage } = require('./site-nav');
const {
    renderProviderFeeTable,
    providerFootHtml,
    providerNoteItems,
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

const CEILING_NOTE = /^Son las comisiones máximas que publica la fuente/;
const ANSWER_MAX = 150;
const FACTS_VISIBLE = 3;

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Text of an HTML fragment as a reader sees it: no tags, entities decoded, spaces collapsed. */
function plainText(html) {
    return String(html)
        .replace(/<[^>]*>/g, '')
        .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e])
        .replace(/[\s\u00a0]+/g, ' ')
        .trim();
}

/**
 * One drawer: `<details class="faq-item">`, closed unless `open`. The summary names what is
 * inside and says how many ("Ver las 5 opciones de cuotas sin interés"), never just "Ver más".
 */
function drawerHtml({ summary, bodyHtml, open = false }) {
    const label = String(summary || '').trim();
    if (!/\d/.test(label)) throw new Error(`topic-page: drawer summary "${label}" needs the count of what is inside`);
    if (/^ver m[aá]s\.?$/i.test(label)) throw new Error('topic-page: a drawer summary must name its content, not "Ver más"');
    return `<details class="faq-item topic-drawer"${open ? ' open' : ''}><summary>${esc(label)}</summary><div class="topic-drawer-body">${bodyHtml}</div></details>`;
}

/**
 * Provider topic page, top to bottom: breadcrumb, H1, one-sentence answer, lead amounts,
 * verification line, fee table, call to action, a few facts, drawers, guide link, sibling links.
 */
function topicSectionHtml({
    pageId,
    breadcrumbLabel,
    h1,
    answerHtml,
    leadHtml,
    metaHtml,
    tableTitle,
    tableHtml,
    extraFacts = [],
    drawers = [],
    guideLink,
    ctaHref = '/#calculadora',
    ctaText = 'Calculá cuánto te queda de una venta',
}) {
    const answerLength = plainText(answerHtml).length;
    if (answerLength > ANSWER_MAX) {
        throw new Error(`topic-page: the answer on "${pageId}" is ${answerLength} characters; the limit is ${ANSWER_MAX}`);
    }
    if (!leadHtml) throw new Error(`topic-page: "${pageId}" needs the lead amounts (renderLeadMoney)`);
    if (!tableTitle) throw new Error(`topic-page: "${pageId}" needs a table title`);

    const shownFacts = extraFacts.slice(0, FACTS_VISIBLE);
    const moreFacts = extraFacts.slice(FACTS_VISIBLE);
    const moreFactsDrawer = moreFacts.length
        ? drawerHtml({
            summary: `Ver ${moreFacts.length} ${moreFacts.length === 1 ? 'nota más' : 'notas más'}`,
            bodyHtml: `<ul class="provider-notes">
                    ${moreFacts.map((line) => `<li>${line}</li>`).join('\n                    ')}
                </ul>`,
        })
        : '';
    const factsBlock = shownFacts.length
        ? `        <section class="topic-facts" aria-labelledby="topic-facts-title">
            <h2 id="topic-facts-title" class="section-title">Qué más hay que saber</h2>
            <ul class="provider-notes">
                ${shownFacts.map((line) => `<li>${line}</li>`).join('\n                ')}
            </ul>${moreFactsDrawer ? `
            ${moreFactsDrawer}` : ''}
        </section>`
        : '';
    const drawersBlock = drawers.length
        ? `        <div class="topic-drawers">
            ${drawers.join('\n            ')}
        </div>`
        : '';
    const guideBlock = guideLink && isPublishedPage('guia')
        ? `        <p class="topic-guide"><a href="${esc(guideLink.href)}">${esc(guideLink.text)}</a></p>`
        : '';

    const siblingTopics = siblingTopicLinks(pageId);
    const siblings = [...siblingTopics, ...publishedGuideAndChangelog()];
    const siblingsBlock = siblings.length
        ? `        <section class="topic-siblings" aria-labelledby="topic-siblings-title">
            <h2 id="topic-siblings-title" class="section-title">Otras comisiones por tema</h2>
            <ul class="topic-links">
                ${siblings.map((link) => `<li><a href="${esc(link.href)}">${esc(link.label)}</a></li>`).join('\n                ')}
            </ul>
        </section>`
        : '';

    return `        <div class="wrap">
            <div class="topic-page">
${breadcrumbVisible(breadcrumbLabel || h1)}
                <h1>${esc(h1)}</h1>
                <p class="topic-answer">${answerHtml}</p>
${leadHtml}
                ${metaHtml}
                <section class="topic-table" aria-labelledby="topic-table-title">
                    <h2 id="topic-table-title" class="section-title">${esc(tableTitle)}</h2>
${tableHtml}
                </section>
                <p class="topic-cta"><a href="${esc(ctaHref)}">${esc(ctaText)}</a></p>
${[factsBlock, drawersBlock, guideBlock, siblingsBlock].filter(Boolean).join('\n')}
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
        noteItems: providerNoteItems(entity, entities).filter((n) => !CEILING_NOTE.test(n)),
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
function renderTopicCuotasSection(entity) {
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
    return drawerHtml({
        summary: `Ver las ${plans.length} opciones de cuotas sin interés`,
        bodyHtml: `<table class="faq-table">
                        ${caption}
                        <thead><tr><th scope="col">Plan</th><th scope="col" class="num">Comisión + costo financiero + IVA</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>`,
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
    sharedValue,
    ANSWER_MAX,
    FACTS_VISIBLE,
    entityById,
    renderEntitySurfaceTable,
    renderTopicCuotasSection,
    webPageJsonLd,
    breadcrumbVisible,
};