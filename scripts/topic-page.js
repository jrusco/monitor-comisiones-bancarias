'use strict';

const fees = require('./fees/index.js');
const { pageUrl, ORIGIN } = require('./site-urls');
const { siblingTopicLinks, publishedGuideAndChangelog, isPublishedPage } = require('./site-nav');
const {
    renderProviderFeeTable,
    providerFootHtml,
    providerNoteItems,
    buildTime,
} = require('./render-provider-html');
const { faqTableScrollOpen, faqTableScrollClose } = require('./faq-table-scroll');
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

function topicSectionHtml({
    pageId,
    breadcrumbLabel,
    h1,
    answerHtml,
    metaHtml,
    tableHtml,
    extraFacts = [],
    guideLink,
    faqHtml = '',
    ctaHref = '/#calculadora',
    ctaText = 'Calculá cuánto te queda de una venta',
}) {
    const facts = [...extraFacts];
    const factsBlock = facts.length
        ? `        <section class="topic-facts" aria-labelledby="topic-facts-title">
            <h2 id="topic-facts-title" class="section-title">Qué más hay que saber</h2>
            <ul class="provider-notes">
                ${facts.map((line) => `<li>${line}</li>`).join('\n                ')}
            </ul>
        </section>`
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
                ${metaHtml}
                <div class="topic-table">
${tableHtml}
                </div>
                <p class="topic-cta"><a href="${esc(ctaHref)}">${esc(ctaText)}</a></p>
${factsBlock}${guideBlock ? `\n${guideBlock}` : ''}${faqHtml ? `\n${faqHtml}` : ''}
${siblingsBlock}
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
        noteItems: providerNoteItems(entity, entities),
    };
}

function cuotasPlanCell(entity, plan) {
    const opt = fees.options([entity], `credito-${plan.cuotas}`)[0];
    if (!opt) throw new Error(`renderTopicCuotasSection: no published cost for ${entity.id} ${plan.cuotas} cuotas`);
    const hasta = opt.isMaximum && opt.arancel ? 'hasta ' : '';
    const arancel = fees.rateText(opt.arancel);
    const financing = fees.pct(opt.financing);
    return `Comisión ${hasta}${arancel} + costo\u00a0financiero ${financing} + IVA`;
}

/** Cuotas table for topic pages (Getnet, Ualá Bis, …): section + combined commission/financing column. */
function renderTopicCuotasSection(entity) {
    const cuotas = entity.cuotas;
    if (!cuotas?.plans?.length) return '';
    const plans = [...cuotas.plans].sort((a, b) => a.cuotas - b.cuotas);
    const term = cuotas.term ? esc(fees.termCell(cuotas.term)) : '—';
    const name = esc(fees.displayName(entity.name));
    const label = `Cuotas sin interés de ${fees.displayName(entity.name)}`;
    const rows = plans.map((plan) => `
                    <tr>
                        <th scope="row">${plan.cuotas} cuotas</th>
                        <td>${esc(cuotasPlanCell(entity, plan))}</td>
                        <td>${term}</td>
                    </tr>`).join('');
    return `
                <section class="topic-cuotas" aria-labelledby="topic-cuotas-title">
                <h2 id="topic-cuotas-title" class="section-title">Cuotas sin interés</h2>
                ${faqTableScrollOpen(label)}
                    <table class="faq-table">
                        <caption class="sr-only">${name}: cuotas sin interés</caption>
                        <thead><tr><th scope="col">Plan</th><th scope="col">Comisión y costo financiero</th><th scope="col">Acreditación</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                ${faqTableScrollClose}
                </section>`;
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
    entityById,
    renderEntitySurfaceTable,
    renderTopicCuotasSection,
    webPageJsonLd,
    breadcrumbVisible,
};