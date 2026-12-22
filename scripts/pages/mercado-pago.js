'use strict';

const { rateCell } = require('../render-provider-html');
const { topicSectionHtml, drawerHtml, entityById, renderEntitySurfaceTable, renderTopicCuotasSection, webPageJsonLd } = require('../topic-page');
const { renderLeadMoney, leadCells, waitingNoteText, SALE } = require('../topic-lead');
const { inflationSource } = require('../waiting-cost');
const { pesos } = require('../guide-components');
const { pageLastmodIso } = require('../sitemap');
const fees = require('../fees/index.js');

const esc = fees.escapeHtml;
const PAGE_ID = 'mercado-pago';
const SLUG = 'mercado-pago';
const H1 = 'Comisiones de Mercado Pago por provincia';
const TITLE = 'Comisiones de Mercado Pago por provincia: Point y QR (2026)';
const DESCRIPTION = 'Consultá cuánto cobra Mercado Pago de comisión por cobrar con Point y QR en cada provincia, con los plazos de acreditación. Datos verificados cada semana.';

const TABLE_SETS = [
    {
        heading: 'Point débito y QR',
        ariaLabel: 'Mercado Pago: Point débito y QR por provincia',
        columns: [
            { concept: 'Point - Débito', term: 'En el momento', head: 'Point débito' },
            { concept: 'QR', term: 'En el momento', head: 'QR' },
        ],
    },
    {
        heading: 'Point crédito',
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
        return `<tr data-province="${esc(province)}"><th scope="row">${esc(fees.provinceLabel(province))}</th>${cells}</tr>`;
    }).join('\n                    ');
    return drawerHtml({
        summary: `Comisión según tu provincia: ${set.heading}`,
        bodyHtml: `<table class="faq-table">
                        <caption class="sr-only">${esc(set.ariaLabel)}</caption>
                        <thead><tr><th scope="col">Provincia</th>${head}</tr></thead>
                        <tbody>
                    ${body}
                        </tbody>
                    </table>`,
    });
}

// The two lead amounts: crédito paid on the spot, and crédito paid at 10 days.
function leadCases(mp) {
    const credit = (term) => {
        const fee = mp.fees.find((f) => f.concept === 'Point - Crédito' && f.term === term);
        if (!fee) throw new Error(`mercado-pago page: no Point crédito fee at "${term}"`);
        return fee;
    };
    return [
        { label: 'con crédito y cobrás en el momento', fee: credit('En el momento') },
        { label: 'con crédito y cobrás a los 10 días', fee: credit('10 días') },
    ];
}

// How far apart provinces are, in pesos kept of one sale: the lead case where they differ most.
function spreadLine(entities) {
    const inflation = inflationSource().monthly;
    const keeps = fees.provinces(entities).map((province) => {
        const mp = entityById(fees.withProvince(entities, province), 'mercadopago');
        return leadCells(mp, leadCases(mp), { amount: SALE, inflation }).map((c) => c.keep);
    });
    const ranges = ['crédito al instante', 'crédito a 10 días'].map((name, i) => ({
        name,
        low: Math.min(...keeps.map((k) => k[i])),
        high: Math.max(...keeps.map((k) => k[i])),
    }));
    const widest = ranges.reduce((a, b) => (b.high - b.low > a.high - a.low ? b : a));
    return `En otras provincias la diferencia es de hasta ${pesos(widest.high - widest.low)} por cada ${pesos(SALE)} (${widest.name}: de ${pesos(widest.low)} a ${pesos(widest.high)}).`;
}

// What the page shows for every province, read by scripts/mercado-pago-province.js when the
// reader picks one: the two lead amounts, their waiting notes and the four commission cells
// of the table. Built from the same renderers as the page, so Buenos Aires matches the HTML
// next to it.
function provincePayload(entities) {
    const inflation = inflationSource().monthly;
    const provinces = {};
    for (const province of fees.provinces(entities)) {
        const view = fees.withProvince(entities, province);
        const mp = entityById(view, 'mercadopago');
        const lead = leadCells(mp, leadCases(mp), { amount: SALE, inflation });
        const keep = lead.map((c) => pesos(c.keep));
        const wait = lead.filter((c) => c.calendarDays > 0).map(waitingNoteText);
        const cells = [...renderEntitySurfaceTable(mp, view).tableHtml.matchAll(/<td role="cell" class="num">([\s\S]*?)<\/td>/g)].map((m) => m[1]);
        if (cells.length !== 4) throw new Error(`mercado-pago page: expected 4 commission cells for ${province}, got ${cells.length}`);
        provinces[province] = { label: fees.provinceLabel(province), keep, wait, cells };
    }
    return { default: fees.DEFAULT_PROVINCE, provinces };
}

// "<" inside a <script> element can close it; \u003c keeps the JSON valid.
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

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
        scripts: ['/scripts/province-memory.js', '/scripts/mercado-pago-province.js'],
        extraJsonLd: [
            webPageJsonLd({ name: TITLE, slug: SLUG, dateModified }),
        ],
    };
}

function renderBody({ entities }) {
    const mp = entityById(entities, 'mercadopago');
    // The province is a select inside the sentence. It is disabled until the script runs.
    const picker = fees.provinceSelectHtml(entities, fees.DEFAULT_PROVINCE, { ariaLabel: 'Tu provincia', disabled: true });
    const answerHtml = `Mercado Pago cobra distinto según la provincia de tu domicilio fiscal. Estos montos son para ${picker}.`;

    const leadHtml = renderLeadMoney({ entity: mp, entities, cases: leadCases(mp), spread: spreadLine(entities) });

    const { tableHtml, metaHtml, noteItems } = renderEntitySurfaceTable(mp, entities);
    const factsRendered = [
        'Las comisiones aplican según la provincia del domicilio fiscal que tenés registrado en Mercado Pago.',
        'Point y QR tienen tablas distintas en la fuente oficial; acá están reunidas por jurisdicción.',
        ...noteItems.filter((n) => !n.startsWith('Comisiones de la provincia de')),
    ];

    const html = topicSectionHtml({
        pageId: PAGE_ID,
        breadcrumbLabel: 'Mercado Pago por provincia',
        h1: H1,
        answerHtml,
        leadHtml,
        metaHtml,
        providerName: fees.displayName(mp.name),
        tableHtml,
        extraFacts: factsRendered,
        drawers: [...renderProvinceDrawers(mp, entities), renderTopicCuotasSection(mp, entities)].filter(Boolean),
    });
    // Right after the status line the script fills when the province changes.
    return `${html}
        <p class="sr-only" id="provincia-estado" role="status"></p>
        <script type="application/json" id="provincias-mp">${scriptJson(provincePayload(entities))}</script>`;
}

module.exports = {
    pageMeta,
    renderBody,
    PAGE_ID,
    SLUG,
    H1,
    TITLE,
    DESCRIPTION,
    TABLE_SETS,
};