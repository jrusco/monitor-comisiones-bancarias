'use strict';

const { rateHtml } = require('../render-provider-html');
const {
    topicSectionHtml,
    entityById,
    renderEntitySurfaceTable,
    renderEntityCuotasTable,
    webPageJsonLd,
} = require('../topic-page');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const esc = fees.escapeHtml;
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

function capRate(fee) {
    return `hasta ${rateHtml(fee)}`;
}

function whenPhrase(term) {
    const cell = fees.termCell(term);
    if (/inmediat|momento/i.test(cell)) return 'con acreditación inmediata';
    return `con acreditación a ${esc(cell.toLowerCase())}`;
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
    const debitStd = needFee(getnet, 'débito a plazo', (c, t) => c === 'Débito' && !isNow(t));
    const creditStd = needFee(getnet, 'crédito a plazo', (c, t) => c === 'Crédito' && !isNow(t));
    const qr = needFee(getnet, 'QR', (c) => /^QR/.test(c));

    const answerHtml = `Getnet publica comisiones máximas de <strong>${capRate(debitStd)}</strong> en débito ${whenPhrase(debitStd.term)}, <strong>${capRate(creditStd)}</strong> en crédito en 1 pago ${whenPhrase(creditStd.term)} y <strong>${capRate(qr)}</strong> en QR con dinero en cuenta ${whenPhrase(qr.term)}. La acreditación inmediata en débito y crédito solo aplica con cuenta en Santander; las cuotas sin interés están en la tabla de más abajo.`;

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(getnet, entities);
    const maxNote = getnet.ratesAreMaximum
        ? `
                <ul class="provider-notes"><li>Son las comisiones máximas que publica la fuente. Tu contrato puede tener una comisión menor.</li></ul>`
        : '';
    const combinedTable = `${tableHtml}${maxNote}${renderEntityCuotasTable(getnet)}`;

    const factsRendered = noteItems.filter(
        (line) =>
            !/^Crédito en cuotas sin interés/.test(line) &&
            !/^Son las comisiones máximas que publica la fuente\./.test(line),
    );

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Getnet',
        h1: H1,
        answerHtml,
        metaHtml,
        tableHtml: combinedTable,
        extraFacts: factsRendered,
        guideLink: GUIDE_LINK,
    });
}

module.exports = { pageMeta, renderBody, PAGE_ID, SLUG, H1, TITLE, DESCRIPTION };