'use strict';

const { rateCell } = require('../render-provider-html');
const { topicSectionHtml, drawerHtml, entityById, renderEntitySurfaceTable, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney } = require('../topic-lead');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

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

// One province table in a closed drawer: 3 columns, 24 rows, no sideways scroll region.
function renderProvinceDrawer(mp, entities, set) {
    const provinces = fees.provinces(entities);
    const head = set.columns.map((c) => `<th scope="col" class="num">${esc(c.head)}</th>`).join('');
    const body = provinces.map((province) => {
        const cells = set.columns.map((c) => {
            const fee = provinceFee(mp, province, c.concept, c.term);
            return `<td class="num">${rateCell(fee)}</td>`;
        }).join('');
        return `<tr><th scope="row">${esc(fees.provinceLabel(province))}</th>${cells}</tr>`;
    }).join('\n                    ');
    return drawerHtml({
        summary: `Ver las ${provinces.length} provincias: ${set.heading}`,
        bodyHtml: `<table class="faq-table">
                        <caption class="sr-only">${esc(set.ariaLabel)}</caption>
                        <thead><tr><th scope="col">Provincia</th>${head}</tr></thead>
                        <tbody>
                    ${body}
                        </tbody>
                    </table>`,
    });
}

function renderProvinceDrawers(mp, entities) {
    return TABLE_SETS.map((set) => renderProvinceDrawer(mp, entities, set));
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
    const answerHtml = `Mercado Pago cobra distinto según la provincia de tu domicilio fiscal. Estos montos son para la provincia de ${fees.DEFAULT_PROVINCE}.`;

    const credit = (term) => {
        const fee = mp.fees.find((f) => f.concept === 'Point - Crédito' && f.term === term);
        if (!fee) throw new Error(`mercado-pago page: no Point crédito fee at "${term}"`);
        return fee;
    };
    const leadHtml = renderLeadMoney({
        entity: mp,
        entities,
        cases: [
            { label: 'Crédito, cobrás en el momento', fee: credit('En el momento') },
            { label: 'Crédito, cobrás a 10 días', fee: credit('10 días') },
        ],
    });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(mp, entities);
    const factsRendered = [
        'Las comisiones aplican según la provincia del domicilio fiscal que tenés registrado en Mercado Pago.',
        'Point y QR tienen tablas distintas en la fuente oficial; acá están reunidas por jurisdicción.',
        ...noteItems.filter((n) => !n.startsWith('Comisiones de la provincia de')),
    ];

    return topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Mercado Pago por provincia',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        tableTitle: `Comisiones de ${fees.displayName(mp.name)}`,
        tableHtml,
        extraFacts: factsRendered,
        drawers: renderProvinceDrawers(mp, entities),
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