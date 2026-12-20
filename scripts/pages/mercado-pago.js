'use strict';

const { rateHtml, rateCell, providerFootHtml, providerNoteItems, buildTime } = require('../render-provider-html');
const { topicSectionHtml, entityById, webPageJsonLd } = require('../topic-page');
const { pageLastmodIso } = require('../sitemap');
const { markStale } = require('../verification-date');
const fees = require('../fees/index.js');
const { faqTableScrollOpen, faqTableScrollClose } = require('../faq-table-scroll');

const esc = fees.escapeHtml;
const PAGE_ID = 'mercado-pago';
const SLUG = 'mercado-pago';
const H1 = 'Comisiones de Mercado Pago por provincia';
const TITLE = 'Comisiones de Mercado Pago por provincia: Point y QR (2026)';
const DESCRIPTION = 'Consultá cuánto cobra Mercado Pago de comisión por cobrar con Point y QR en cada provincia, con los plazos de acreditación. Datos verificados cada semana.';
const GUIDE_LINK = { href: '/guia/', text: 'Guía de costos ocultos: retenciones, impuestos y terminal' };
const CTA_TEXT = 'Calculá cuánto te queda en tu provincia';

const TABLE_SETS = [
    {
        heading: 'Point débito y QR por provincia',
        ariaLabel: 'Mercado Pago: Point débito y QR por provincia',
        columns: [
            { concept: 'Point - Débito', term: 'En el momento', head: 'Point débito' },
            { concept: 'QR', term: 'En el momento', head: 'QR' },
        ],
    },
    {
        heading: 'Point crédito por provincia',
        ariaLabel: 'Mercado Pago: Point crédito por provincia',
        columns: [
            { concept: 'Point - Crédito', term: 'En el momento', head: 'Point crédito al instante' },
            { concept: 'Point - Crédito', term: '10 días', head: 'Point crédito a 10 días' },
        ],
    },
];

function provinceFee(mp, province, concept, term) {
    const row = mp.ratesByProvince[province]?.find((f) => f.concept === concept && f.term === term);
    if (!row) throw new Error(`mercado-pago page: missing ${concept} (${term}) for ${province}`);
    return row;
}

function debitExtent(entities) {
    const mp = entityById(entities, 'mercadopago');
    const rows = fees.provinces(entities).map((p) => provinceFee(mp, p, 'Point - Débito', 'En el momento'));
    const pct = (fee) => fees.parseRates(fee.rate)[0] ?? 0;
    let min = rows[0];
    let max = rows[0];
    for (const fee of rows) {
        if (pct(fee) < pct(min)) min = fee;
        if (pct(fee) > pct(max)) max = fee;
    }
    return { min, max };
}

function renderProvinceTableBlock(mp, entities, set) {
    const provinces = fees.provinces(entities);
    const head = set.columns.map((c) => `<th scope="col">${esc(c.head)}</th>`).join('');
    const body = provinces.map((province) => {
        const cells = set.columns.map((c) => {
            const fee = provinceFee(mp, province, c.concept, c.term);
            return `<td>${rateCell(fee)}</td>`;
        }).join('');
        return `<tr><th scope="row">${esc(fees.provinceLabel(province))}</th>${cells}</tr>`;
    }).join('\n                    ');
    return `                <h2 class="topic-table-title">${esc(set.heading)}</h2>
                ${faqTableScrollOpen(set.ariaLabel)}
                    <table class="faq-table">
                        <caption class="sr-only">${esc(set.heading)}</caption>
                        <thead><tr><th scope="col">Provincia</th>${head}</tr></thead>
                        <tbody>
                    ${body}
                        </tbody>
                    </table>
                ${faqTableScrollClose}`;
}

function renderProvinceTables(mp, entities) {
    return TABLE_SETS.map((set) => renderProvinceTableBlock(mp, entities, set)).join('\n');
}

function pageMeta({ entities }) {
    const page = { id: PAGE_ID, lastmod: { kind: 'entities', ids: ['mercadopago'] } };
    const dateModified = pageLastmodIso(page, { entities, changelog: [] });
    return {
        title: TITLE,
        description: DESCRIPTION,
        breadcrumbNames: ['Mercado Pago por provincia'],
        ads: 'none',
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const mp = entityById(entities, 'mercadopago');
    const { min, max } = debitExtent(entities);
    const answerHtml = `Mercado Pago publica comisiones distintas según la provincia de tu domicilio fiscal. En Point débito con acreditación en el momento van de <strong>${rateHtml(min)}</strong> a <strong>${rateHtml(max)}</strong>; las tablas listan las 24 jurisdicciones con Point y QR.`;

    const now = buildTime(entities);
    markStale(entities, now);
    const tableHtml = renderProvinceTables(mp, entities);
    const metaHtml = providerFootHtml(mp, now);

    const noteItems = providerNoteItems(mp, entities)
        .filter((n) => !n.startsWith('Comisiones de la provincia de'));
    const factsRendered = [
        'Las comisiones aplican según la provincia del domicilio fiscal que tenés registrado en Mercado Pago.',
        'Point y QR tienen tablas distintas en la fuente oficial; acá están reunidas por jurisdicción.',
        ...noteItems,
    ];

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Mercado Pago por provincia',
        h1: H1,
        answerHtml,
        metaHtml,
        tableHtml,
        extraFacts: factsRendered,
        guideLink: GUIDE_LINK,
        ctaHref: '/#tu-provincia',
        ctaText: CTA_TEXT,
    });
}

module.exports = {
    pageMeta,
    renderBody,
    PAGE_ID,
    SLUG,
    H1,
    TITLE,
    DESCRIPTION,
    CTA_TEXT,
    TABLE_SETS,
};