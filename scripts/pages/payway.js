'use strict';

const { topicSectionHtml, entityById, renderEntitySurfaceTable, renderTopicCuotasSection, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney, monotributoDebitLine } = require('../topic-lead');
const { paywayTerminalLine } = require('../terminal-lines');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const PAGE_ID = 'payway';
const SLUG = 'payway';
const H1 = 'Comisiones de Payway: débito, crédito, QR y cuotas';
const TITLE = 'Comisiones de Payway: débito, crédito, QR y cuotas (2026)';
const DESCRIPTION = 'Consultá las comisiones máximas publicadas de Payway para cobrar con débito, crédito, QR y cuotas, con los plazos de acreditación de cada medio de pago.';

function needFee(entity, label, test) {
    const fee = entity.fees.find((f) => test(f.concept, f.term));
    if (!fee) throw new Error(`payway page: no ${label} fee for "${entity.id}"`);
    return fee;
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['bna'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Payway'],
        ads: 'none',
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const payway = entityById(entities, 'bna');
    const debit = needFee(payway, 'débito', (c) => /Débito/.test(c));
    const credit = needFee(payway, 'crédito', (c) => /Crédito/.test(c));

    const answerHtml = 'Payway es la empresa de cobro de las terminales de Banco Nación. Publica sus comisiones máximas en su ayuda oficial.';

    const fork = monotributoDebitLine({ entity: payway, fee: debit });
    const leadHtml = renderLeadMoney({
        entity: payway,
        entities,
        fork,
        cases: [
            { label: 'con débito (terminal o QR)', fee: debit },
            { label: 'con crédito en 1 pago', fee: credit },
        ],
    });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(payway, entities);

    const factsRendered = [
        'Los números son los máximos que Payway publica en su sitio de ayuda. Banco Nación ofrece terminales Payway, pero no publica una comisión propia distinta.',
        // The lead already gives the monotributista débito amount.
        ...noteItems.filter((n) => !/^Monotributistas:\s*0\s*%\s*en\s+d[eé]bito\.?$/i.test(n)),
    ];

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Payway',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        providerName: fees.displayName(payway.name),
        tableHtml,
        terminalHtml: paywayTerminalLine(),
        extraFacts: factsRendered,
        drawers: [renderTopicCuotasSection(payway, entities)].filter(Boolean),
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };