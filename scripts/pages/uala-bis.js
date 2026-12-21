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

const PAGE_ID = 'uala-bis';
const SLUG = 'uala-bis';
const H1 = 'Comisiones de Ualá Bis: lector, link de pago y cuotas';
const TITLE = 'Comisiones de Ualá Bis: lector, link de pago y cuotas (2026)';
const DESCRIPTION = 'Conocé cuánto cobra Ualá Bis de comisión por cobrar con débito y crédito en el lector y con link de pago, y cuánto cuestan las cuotas sin interés.';
const GUIDE_LINK = { href: '/guia/', text: 'Guía de costos ocultos: retenciones, impuestos y terminal' };

function needFee(entity, label, test) {
    const fee = entity.fees.find((f) => test(f.concept, f.term));
    if (!fee) throw new Error(`uala-bis page: no ${label} fee for "${entity.id}"`);
    return fee;
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['uala'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Ualá Bis'],
        ads: 'none',
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const uala = entityById(entities, 'uala');
    const debit = needFee(uala, 'mPOS débito', (c) => /mPOS - Débito/.test(c));
    const credit = needFee(uala, 'mPOS crédito', (c) => /mPOS - Crédito/.test(c));

    const answerHtml = 'Ualá Bis es el lector de Ualá para cobrar con tarjeta y con link de pago, con acreditación en el momento.';

    const leadHtml = renderLeadMoney({
        entity: uala,
        entities,
        cases: [
            { label: 'Con débito (lector mPOS)', fee: debit },
            { label: 'Con crédito (lector mPOS)', fee: credit },
        ],
    });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(uala, entities);

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Ualá Bis',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        tableTitle: `Comisiones de ${fees.displayName(uala.name)}`,
        tableHtml,
        extraFacts: noteItems.filter((line) => !/^Crédito en cuotas sin interés/.test(line)),
        drawers: [renderTopicCuotasSection(uala)].filter(Boolean),
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };