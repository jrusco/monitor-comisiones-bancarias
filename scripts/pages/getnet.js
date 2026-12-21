'use strict';

const {
    topicSectionHtml,
    entityById,
    renderEntitySurfaceTable,
    renderTopicCuotasSection,
    webPageJsonLd,
} = require('../topic-page');
const { renderLeadMoney } = require('../topic-lead');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const PAGE_ID = 'getnet';
const SLUG = 'getnet';
const H1 = 'Comisiones de Getnet: débito, crédito, QR y cuotas';
const TITLE = 'Comisiones de Getnet: débito, crédito, QR y cuotas (2026)';
const DESCRIPTION = 'Mirá las comisiones máximas publicadas de Getnet para débito, crédito, QR y cuotas, con plazos de acreditación y la condición de cuenta Santander.';
const GUIDE_LINK = { href: '/guia/', text: 'Guía de costos ocultos: retenciones, impuestos y terminal' };

function needFee(entity, label, test) {
    const fee = entity.fees.find((f) => test(f.concept, f.term));
    if (!fee) throw new Error(`getnet page: no ${label} fee for "${entity.id}"`);
    return fee;
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['getnet'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Getnet'],
        ads: 'none',
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const getnet = entityById(entities, 'getnet');
    const isNow = (term) => /inmediat|santander/i.test(String(term));
    const creditStd = needFee(getnet, 'crédito a plazo', (c, t) => c === 'Crédito' && !isNow(t));
    const creditNow = needFee(getnet, 'crédito inmediato', (c, t) => c === 'Crédito' && isNow(t));

    const answerHtml = 'Getnet publica comisiones máximas. La acreditación inmediata en débito y crédito solo aplica con cuenta en Santander.';

    const leadHtml = renderLeadMoney({
        entity: getnet,
        entities,
        cases: [
            { label: 'Crédito a 8 días hábiles', fee: creditStd },
            { label: 'Crédito inmediato (Santander)', fee: creditNow },
        ],
    });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(getnet, entities);
    const factsRendered = noteItems.filter((line) => !/^Crédito en cuotas sin interés/.test(line));

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Getnet',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        tableTitle: `Comisiones de ${fees.displayName(getnet.name)}`,
        tableHtml,
        extraFacts: factsRendered,
        drawers: [renderTopicCuotasSection(getnet)].filter(Boolean),
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };