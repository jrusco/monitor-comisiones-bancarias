'use strict';

const { rateHtml } = require('../render-provider-html');
const { topicSectionHtml, entityById, renderEntitySurfaceTable, webPageJsonLd } = require('../topic-page');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const esc = fees.escapeHtml;
const PAGE_ID = 'payway';
const SLUG = 'payway';
const H1 = 'Comisiones de Payway: débito, crédito, QR y cuotas';
const TITLE = 'Comisiones de Payway: débito, crédito, QR y cuotas (2026)';
const DESCRIPTION = 'Consultá las comisiones máximas publicadas de Payway para cobrar con débito, crédito, QR y cuotas, con los plazos de acreditación de cada medio de pago.';
const GUIDE_LINK = { href: '/guia/', text: 'Guía de costos ocultos: retenciones, impuestos y terminal' };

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

function accreditationPhrase(term) {
    if (/^inmediato$/i.test(String(term).trim())) return 'acreditación en el momento';
    const cell = fees.termCell(term);
    if (/inmediat/i.test(cell)) return 'acreditación en el momento';
    if (/momento/i.test(cell)) return 'acreditación en el momento';
    return `acreditación a ${esc(cell)}`;
}

function renderBody({ entities }) {
    const payway = entityById(entities, 'bna');
    const debit = needFee(payway, 'débito', (c) => /Débito/.test(c));
    const credit = needFee(payway, 'crédito', (c) => /Crédito/.test(c));
    const qr = needFee(payway, 'QR', (c) => /^QR/.test(c));

    const answerHtml = `Payway publica <strong>${rateHtml(debit)}</strong> en débito por terminal o QR con ${accreditationPhrase(debit.term)}, <strong>${rateHtml(credit)}</strong> en crédito en 1 pago con ${accreditationPhrase(credit.term)} y <strong>${rateHtml(qr)}</strong> en pagos con transferencia con ${accreditationPhrase(qr.term)}. Son comisiones máximas de su ayuda oficial: tu contrato puede tener una comisión menor.`;

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(payway, entities);

    const factsRendered = [
        'Los números son los máximos que Payway publica en su sitio de ayuda. Banco Nación ofrece terminales Payway, pero no publica una comisión propia distinta.',
        ...noteItems,
    ];

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Payway',
        h1: H1,
        answerHtml,
        metaHtml,
        tableHtml,
        extraFacts: factsRendered,
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };