'use strict';

const fees = require('./fees/index.js');
const { pageUrl, ORIGIN } = require('./site-urls');
const { siblingTopicLinks, publishedGuideAndChangelog, isPublishedPage } = require('./site-nav');
const {
    renderProviderFeeTable,
    renderProviderCuotasTable,
    providerFootHtml,
    providerNoteItems,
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
    renderProviderCuotasTable,
    webPageJsonLd,
    breadcrumbVisible,
};