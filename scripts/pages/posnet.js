'use strict';

const { topicSectionHtml, entityById, renderEntitySurfaceTable, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney } = require('../topic-lead');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const PAGE_ID = 'posnet';
const SLUG = 'posnet';
const H1 = '¿Qué posnet cobra menos comisión?';
const TITLE = '¿Qué posnet cobra menos comisión? Comparativa 2026';
const DESCRIPTION = 'Compará las comisiones de los posnet y terminales para cobrar con débito, crédito y QR en Argentina, con plazos de acreditación y fuentes oficiales.';
const TERMINAL_UNPUBLISHED = 'Fiserv no publica la comisión de la terminal.';
const GUIDE_LINK = { href: '/guia/', text: 'Guía de costos ocultos: retenciones, impuestos y terminal' };

function needFee(entity, label, test) {
    const fee = entity.fees.find((f) => test(f.concept, f.term));
    if (!fee) throw new Error(`posnet page: no ${label} fee for "${entity.id}"`);
    return fee;
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['clover', 'bna'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Posnet'],
        ads: 'none',
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const clover = entityById(entities, 'clover');
    const debit = needFee(clover, 'débito', (c) => /Débito/.test(c));
    const credit = needFee(clover, 'crédito en 1 pago', (c) => /Crédito/.test(c));

    const answerHtml = 'Posnet y Clover son productos de Fiserv para cobrar con tarjeta y QR. Estos montos son con Clover.';

    const leadHtml = renderLeadMoney({
        entity: clover,
        entities,
        cases: [
            { label: 'Con débito', fee: debit },
            { label: 'Con crédito en 1 pago', fee: credit },
        ],
    });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(clover, entities);

    const factsRendered = [
        'Clover es la plataforma de cobro de Fiserv (el «posnet Clover»). Posnet tradicional y Clover Flex comparten estas comisiones por venta.',
        TERMINAL_UNPUBLISHED,
        'La tabla es para comercios que no son monotributistas.',
        ...noteItems,
    ];

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Posnet',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        tableTitle: `Comisiones de ${fees.displayName(clover.name)}`,
        tableHtml,
        extraFacts: factsRendered,
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };