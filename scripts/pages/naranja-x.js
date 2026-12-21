'use strict';

const { topicSectionHtml, entityById, renderEntitySurfaceTable, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney } = require('../topic-lead');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const PAGE_ID = 'naranja-x';
const SLUG = 'naranja-x';
const H1 = 'Comisiones de Naranja X para comercios: Tap y QR';
const TITLE = 'Comisiones de Naranja X para comercios: Tap y QR (2026)';
const DESCRIPTION = 'Conocé cuánto cobra Naranja X a los comercios por cobrar con débito, crédito y QR desde la app, con Tap o código QR y acreditación en el momento.';
const GUIDE_LINK = { href: '/guia/', text: 'Guía de costos ocultos: retenciones, impuestos y terminal' };

function needFee(entity, label, test) {
    const fee = entity.fees.find((f) => test(f.concept, f.term));
    if (!fee) throw new Error(`naranja-x page: no ${label} fee for "${entity.id}"`);
    return fee;
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['naranjax'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Naranja X'],
        ads: 'none',
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const nx = entityById(entities, 'naranjax');
    const debit = needFee(nx, 'débito', (c) => /Débito/.test(c));
    const credit = needFee(nx, 'crédito', (c) => /Crédito/.test(c));

    const answerHtml = 'Naranja X cobra con Tap o QR y acredita en el momento desde la app, en los tres medios.';

    const leadHtml = renderLeadMoney({
        entity: nx,
        entities,
        cases: [
            { label: 'Con débito (Tap o QR)', fee: debit },
            { label: 'Con crédito (Tap o QR)', fee: credit },
        ],
    });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(nx, entities);

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Naranja X',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        tableTitle: `Comisiones de ${fees.displayName(nx.name)}`,
        tableHtml,
        extraFacts: noteItems,
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };