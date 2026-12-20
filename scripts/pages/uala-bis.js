'use strict';

const { rateHtml } = require('../render-provider-html');
const {
    topicSectionHtml,
    entityById,
    renderEntitySurfaceTable,
    renderProviderCuotasTable,
    webPageJsonLd,
} = require('../topic-page');
const { pageLastmodIso } = require('../sitemap');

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
    const link = needFee(uala, 'link de pago', (c) => /Link de Pago/.test(c));

    const when = 'acreditación en el momento';
    const answerHtml = `Ualá Bis cobra <strong>${rateHtml(debit)}</strong> en débito con el lector mPOS, <strong>${rateHtml(credit)}</strong> en crédito con el lector y <strong>${rateHtml(link)}</strong> con link de pago, con ${when} en los tres medios.`;

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(uala, entities);
    const cuotasHtml = renderProviderCuotasTable(uala, entities);
    const combinedTable = `${tableHtml}${cuotasHtml}`;

    const extraFacts = noteItems.filter((line) => !/cuotas sin interés/i.test(line));

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Ualá Bis',
        h1: H1,
        answerHtml,
        metaHtml,
        tableHtml: combinedTable,
        extraFacts,
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };