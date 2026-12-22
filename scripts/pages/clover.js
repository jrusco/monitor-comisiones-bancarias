'use strict';

const { topicSectionHtml, entityById, renderEntitySurfaceTable, renderTopicCuotasSection, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney, leadCells, monotributoDebitLine, SALE } = require('../topic-lead');
const { FISERV_TERMINAL } = require('../terminal-lines');
const { inflationSource } = require('../waiting-cost');
const { pesos } = require('../guide-components');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const PAGE_ID = 'clover';
const SLUG = 'clover';
const H1 = 'Comisiones de Clover (Fiserv)';
const TITLE = 'Comisiones de Clover (Fiserv): débito, crédito y QR (2026)';
const DESCRIPTION = 'Conocé cuánto cobra Clover (Fiserv) de comisión por cobrar con débito, crédito, QR y cuotas, con plazos de acreditación y 0 % en débito monotributista.';

function needFee(entity, label, test) {
    const fee = entity.fees.find((f) => test(f.concept, f.term));
    if (!fee) throw new Error(`clover page: no ${label} fee for "${entity.id}"`);
    return fee;
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['clover'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Clover'],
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
    const answerHtml = `Con Clover te quedan entre ${pesos(Math.min(...keeps))} y ${pesos(Math.max(...keeps))} de cada ${pesos(SALE)}.`;

    const fork = monotributoDebitLine({ entity: clover, fee: debit });
    const leadHtml = renderLeadMoney({ entity: clover, entities, cases, fork });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(clover, entities);

    const factsRendered = [
        'Clover es la plataforma de cobro de Fiserv (la ex red Posnet). Clover Flex comparte estas comisiones por venta.',
        'La tabla es para comercios que no son monotributistas.',
        ...noteItems,
    ];

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Clover',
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
