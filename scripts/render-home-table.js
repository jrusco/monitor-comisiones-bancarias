'use strict';

// The home page's one comparison table: a row per entity, a column per way
// to collect, built from data.json (scripts/prerender.js puts it in
// index.html). Below 768 px CSS turns each row into a labelled 2x2 block, so
// every cell repeats its column name in a .u-lbl that screen readers skip
// (the real column headers stay in the table).
const fees = require('./fees/index.js');
const { formatDate, isStale, staleWarning } = require('./verification-date');

const esc = fees.escapeHtml;
const MP_PROVINCE_LINK = '<a href="#tu-provincia">elegí la tuya</a>';

// Topic pages by entity. Clover's row links /clover/ through its caveat.
const TOPIC_PAGE = {
    bna: '/payway/',
    mercadopago: '/mercado-pago/',
    uala: '/uala-bis/',
    getnet: '/getnet/',
    naranjax: '/naranja-x/',
};

const COLUMNS = [
    { type: 'debito', label: 'Débito' },
    { type: 'credito', label: 'Crédito' },
    { type: 'qr', label: 'QR' },
    { type: 'credito-3', label: '3 cuotas sin interés' },
];

const MAX_NOTE = /\s*\([^)]*máximo[^)]*\)\s*$/i;
const dmy = (iso) => iso.split('-').reverse().join('/');

// "1.4% - 1.6% + IVA (según marca)" -> { text: "1,4 a 1,6 %", note: "según marca" }.
// A published ceiling ("hasta") is a whole-entity flag (Payway, Getnet) or a
// per-row "(máximo publicado)" (Galicia's slower rates).
function rateParts(fee, entity) {
    const isMax = Boolean(entity.ratesAreMaximum) || MAX_NOTE.test(fee.rate);
    const rate = fee.rate.replace(MAX_NOTE, '');
    const note = fees.rateNote(rate);
    const bare = note ? rate.replace(/\s*\([^)]*\)\s*$/, '') : rate;
    // The number and its % never split across lines; "hasta" may wrap.
    const num = fees.rateLabel({ ...fee, rate: bare }, false).replace(/ %/g, ' %');
    return { text: `${isMax ? 'hasta ' : ''}${num}`, note };
}

function lineHtml(rate, subs) {
    const sub = subs.filter(Boolean).join(', ');
    return `<span class="u-line"><span class="u-rate">${esc(rate)}</span>${sub ? `<span class="u-sub">${esc(sub)}</span>` : ''}</span>`;
}

function cellBody(column, inner) {
    const body = inner || '<span aria-hidden="true">—</span><span class="sr-only">No publica este costo</span>';
    return `<span class="u-lbl" aria-hidden="true">${esc(column.label)}</span>${body}`;
}

function cellHtml(column, inner) {
    return `<td role="cell">${cellBody(column, inner)}</td>`;
}

// One line per published fee row of this payment type, each with its note,
// who it is for (QR only: "saldo en cuenta") and when the money arrives.
function feeLines(entity, column) {
    return entity.fees
        .filter((fee) => fees.paymentType(fee.concept) === column.type && fees.parseRates(fee.rate).length)
        .map((fee) => {
            const { text, note } = rateParts(fee, entity);
            const qualifier = column.type === 'qr' ? fees.productLabel(fee.concept).toLowerCase() : '';
            const noIva = fees.lacksIVA(fee) ? fees.NO_IVA_PHRASE : '';
            return lineHtml(text, [qualifier, note, noIva, fees.termLabel(fee.term)]);
        }).join('');
}

// What 3 cuotas sin interés cost (commission plus financing), when offered.
function cuotasLines(entity, column) {
    const until = entity.cuotas && entity.cuotas.validUntil;
    return fees.options([entity], column.type).map((option) => lineHtml(
        `${option.isMaximum ? 'hasta ' : ''}${fees.rateText(option)}`.replace(/ %/g, ' %'),
        [fees.termLabel(option.term), until ? `vence el ${dmy(until)}` : ''],
    )).join('');
}

function cellLines(entity, column) {
    return column.type === 'credito-3' ? cuotasLines(entity, column) : feeLines(entity, column);
}

// "Comisiones de la provincia de Buenos Aires", "Comisiones de CABA", "Comisiones de Chaco".
function provinceCaveat(province = fees.DEFAULT_PROVINCE) {
    return `Comisiones de ${esc(fees.provinceAnnounceWhere(province))}: ${MP_PROVINCE_LINK}.`;
}

// The caveats a reader needs next to the name. Each one is read from
// data.json and fails the build when the row it describes disappears, so a
// caveat never outlives the fact behind it.
function caveats(entity) {
    const out = [];
    const need = (label, value) => {
        if (!value) throw new Error(`prerender: no ${label} for "${entity.id}" in data.json. Update scripts/render-home-table.js.`);
        return value;
    };
    const monotributoNote = () => {
        const note = need('Monotributistas note', (entity.notes || []).find((n) => /^Monotributistas: 0\s*% en débito/.test(n)));
        return `${esc(note.match(/^[^,.]*/)[0])}.`;
    };
    if (entity.ratesByProvince) {
        out.push({ html: provinceCaveat(), province: true });
    }
    if (entity.id === 'bapro') {
        const dni = need('Clave DNI fee', entity.fees.find((f) => /DNI/.test(f.concept)));
        const { text } = rateParts(dni, entity);
        const iva = fees.lacksIVA(dni) ? ` ${fees.NO_IVA_PHRASE}` : '';
        out.push({ html: esc(`Clave DNI ${text}${iva}, ${fees.termLabel(dni.term)}.`) });
    }
    if (entity.id === 'galicia') {
        need('Nave account note', (entity.notes || []).find((n) => /cuenta en Banco Galicia/.test(n)));
        out.push({ html: 'Nave necesita cuenta en Banco Galicia.' });
    }
    if (entity.id === 'bna') {
        out.push({ html: monotributoNote() });
    }
    if (entity.id === 'clover') {
        out.push({ html: `${monotributoNote()} <a href="/clover/">Ver comisiones de Clover</a>.` });
    }
    return out;
}

function entityCell(entity, now) {
    const name = fees.nameHtml(entity.name);
    const href = TOPIC_PAGE[entity.id];
    const title = href ? `<a class="u-name" href="${href}">${name}</a>` : `<span class="u-name">${name}</span>`;
    const subs = caveats(entity)
        .map((c) => `<span class="u-sub${c.province ? ' u-sub-province' : ''}">${c.html}</span>`)
        .join('');
    const stale = isStale(entity.lastUpdated, now)
        ? `<span class="u-sub provider-stale">${esc(staleWarning(entity.lastUpdated))}</span>`
        : '';
    return `<th scope="row" role="rowheader" class="u-ent">${title}${subs}${stale}</th>`;
}

function rowHtml(entity, now) {
    return `
                <tr role="row" id="entidad-${esc(entity.id)}" data-entity="${esc(entity.id)}" data-updated="${esc(entity.lastUpdated || '')}">
                    ${entityCell(entity, now)}${COLUMNS.map((column) => cellHtml(column, cellLines(entity, column))).join('')}
                </tr>`;
}

// The Mercado Pago row for every province: the same cell markup as the table
// and its caveat. scripts/app.js swaps them when the home picker changes.
function mercadoPagoTablePayload(entities) {
    const provinces = {};
    for (const province of fees.provinces(entities)) {
        const view = fees.withProvince(entities, province);
        const mp = view.find((e) => e.id === 'mercadopago');
        if (!mp) throw new Error('prerender: missing "mercadopago" in data.json');
        provinces[province] = {
            caveat: provinceCaveat(province),
            cells: COLUMNS.map((column) => cellBody(column, cellLines(mp, column))),
        };
    }
    return { default: fees.DEFAULT_PROVINCE, provinces };
}

// The official source of each provider, for the "De dónde salen estos números" strip.
function sourcesHtml(entities) {
    const items = entities.filter((e) => e.feeUrl).map((e) =>
        `<li><a href="${esc(e.feeUrl)}" rel="noopener" target="_blank" data-entity="${esc(e.id)}">${fees.nameHtml(e.name)}</a></li>`);
    return items.length ? `<ul class="sources" aria-label="Fuentes oficiales">${items.join('')}</ul>` : '';
}

// "Verificado el <time>…</time>": under the table and in the footer.
// scripts/app.js rewrites every time.verified-date when a source goes stale.
function verifiedInnerHtml(datetime) {
    const date = datetime ? formatDate(datetime) : null;
    return date
        ? `Verificado el <time class="verified-date" datetime="${esc(datetime)}">${esc(date)}</time>`
        : 'Sin fecha de verificación';
}

// The markup between <!-- build:table --> markers.
function unifiedTableHtml(entities, now, datetime) {
    const head = ['Entidad', ...COLUMNS.map((c) => c.label)]
        .map((label) => `<th scope="col" role="columnheader">${esc(label)}</th>`).join('');
    return `
            <table class="u-table" role="table">
                <caption class="sr-only">Comisiones por entidad y medio de cobro, más IVA</caption>
                <thead role="rowgroup"><tr role="row">${head}</tr></thead>
                <tbody role="rowgroup">${entities.map((entity) => rowHtml(entity, now)).join('')}
                </tbody>
            </table>
            <p class="u-notes">«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor. Las cuotas suman la comisión y el costo financiero; tu cliente no paga interés. No incluye retenciones impositivas.</p>
            <p class="u-verified">${verifiedInnerHtml(datetime)}</p>
`;
}

module.exports = {
    unifiedTableHtml,
    mercadoPagoTablePayload,
    sourcesHtml,
    verifiedInnerHtml,
    provinceCaveat,
    COLUMNS,
    TOPIC_PAGE,
};
