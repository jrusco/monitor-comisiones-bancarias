'use strict';

const { topicSectionHtml, entityById, renderEntitySurfaceTable, renderTopicCuotasSection, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney, leadCells, monotributoDebitLine, SALE } = require('../topic-lead');
const { FISERV_TERMINAL } = require('../terminal-lines');
const { inflationSource } = require('../waiting-cost');
const { pesos } = require('../guide-components');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const PAGE_ID = 'posnet';
const SLUG = 'posnet';
const H1 = 'Comisiones de Posnet';
const TITLE = '¿Qué posnet cobra menos comisión? Comparativa 2026';
const DESCRIPTION = 'Compará las comisiones de los posnet y terminales para cobrar con débito, crédito y QR en Argentina, con plazos de acreditación y fuentes oficiales.';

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

    const cases = [
        { label: 'con débito', fee: debit },
        { label: 'con crédito en 1 pago', fee: credit },
    ];
    const keeps = leadCells(clover, cases, { inflation: inflationSource().monthly }).map((c) => c.keep);
    const answerHtml = `Con Posnet te quedan entre ${pesos(Math.min(...keeps))} y ${pesos(Math.max(...keeps))} de cada ${pesos(SALE)}.`;

    const fork = monotributoDebitLine({ entity: clover, fee: debit });
    const leadHtml = renderLeadMoney({ entity: clover, entities, cases, fork });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(clover, entities);

    const factsRendered = [
        'Clover es la plataforma de cobro de Fiserv (el «posnet Clover»). Posnet tradicional y Clover Flex comparten estas comisiones por venta.',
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
        providerName: fees.displayName(clover.name),
        tableHtml,
        terminalHtml: FISERV_TERMINAL,
        extraFacts: factsRendered,
        drawers: [renderTopicCuotasSection(clover, entities)].filter(Boolean),
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };