'use strict';

const fees = require('./fees/index.js');
const { formatDate, isStale, staleWarning, buildTime } = require('./verification-date');

const esc = fees.escapeHtml;
const { lacksIVA, NO_IVA_PHRASE } = fees;
const NO_IVA_NOTE = 'La fuente no publica IVA adicional para esta comisión.';
const termEsc = (term) => esc(fees.termCell(term));

const MAX_NOTE = /\s*\([^)]*máximo[^)]*\)\s*$/i;

function isMaxRow(fee) {
    return MAX_NOTE.test(fee.rate);
}

function rateHtml(fee, withIVA = true) {
    const label = esc(fees.rateLabel(fee, withIVA));
    return lacksIVA(fee) ? `${label} (${NO_IVA_PHRASE})` : label;
}

function qrRangeCopy(rate) {
    const rates = fees.parseRates(rate);
    if (rates.length < 2) return '';
    const format = (value) => fees.pct(value).replace(/\u00a0/g, ' ');
    return `${format(Math.min(...rates))} si paga con dinero en cuenta, hasta ${format(Math.max(...rates))} con tarjeta`;
}

function rateCell(fee) {
    const rate = isMaxRow(fee) ? fee.rate.replace(MAX_NOTE, '') : fee.rate;
    const note = fees.rateNote(rate);
    if (note === 'según medio') {
        const copy = qrRangeCopy(rate);
        if (copy) return `<span class="fee-sub">${esc(copy)}</span>`;
    }
    const bare = esc(fees.rateLabel({ ...fee, rate: note ? rate.replace(/\s*\([^)]*\)\s*$/, '') : rate }, false));
    const label = `<span class="fee-num">${isMaxRow(fee) ? 'hasta ' : ''}${bare}${lacksIVA(fee)
        ? `<span aria-hidden="true">*</span><span class="sr-only"> (${NO_IVA_PHRASE})</span>`
        : ''}</span>`;
    return note ? `${label}<span class="fee-sub">${esc(note)}</span>` : label;
}

function nameReplacementsPlain(entities) {
    const reps = [];
    for (const e of entities) {
        const plain = esc(fees.displayName(e.name));
        reps.push({ plain: e.name, html: plain });
        const display = fees.displayName(e.name);
        if (display !== e.name) reps.push({ plain: display, html: plain });
    }
    return reps.sort((a, b) => b.plain.length - a.plain.length);
}

function applyNameReplacements(fragment, reps) {
    let out = fragment;
    for (const { plain, html } of reps) {
        out = out.split(esc(plain)).join(html);
    }
    return out;
}

function embedProviderNamesInPlain(text, entities) {
    return applyNameReplacements(esc(text), nameReplacementsPlain(entities));
}

const MP_PROVINCE_LINK = '<a href="#tu-provincia">elegí la tuya</a>';

function cuotasNote(entity) {
    const plans = fees.CUOTAS.map((count) => {
        const row = fees.options([entity], `credito-${count}`)[0];
        return row && `${count} cuotas, ${row.isMaximum ? 'hasta ' : ''}${fees.rateText(row.arancel)} + ${fees.pct(row.financing)}`.replace(/ (%|cuotas)/g, '\u00a0$1');
    }).filter(Boolean);
    if (!plans.length) return '';
    return `Crédito en cuotas sin interés (comisión + costo financiero, más IVA): ${esc(plans.join('; '))}. <a href="${esc(entity.cuotas.url)}" rel="noopener" target="_blank">Fuente</a>.`;
}

// `cuotas: false` leaves the cuotas lines out, for a page that shows them in a drawer of their own.
function providerNoteItems(entity, entities, { cuotas = true } = {}) {
    const notes = [
        ...(entity.ratesAreMaximum ? ['Son las comisiones máximas que publica la fuente. Tu contrato puede tener una comisión menor.'] : []),
        ...(!entity.ratesAreMaximum && entity.fees.some(isMaxRow) ? ['«Hasta» es la comisión máxima que publica la fuente: tu contrato puede tener una comisión menor.'] : []),
        ...(entity.notes || [])
    ].map((n) => embedProviderNamesInPlain(n, entities));
    if (entity.ratesByProvince) {
        notes.unshift(`Comisiones de la provincia de ${esc(fees.DEFAULT_PROVINCE)}. Cobra distinto según la provincia de tu domicilio: ${MP_PROVINCE_LINK}.`);
    }
    if (entity.cuotas && cuotas) {
        notes.push(...[cuotasNote(entity)].filter(Boolean), ...(entity.cuotas.notes || []).map((n) => embedProviderNamesInPlain(n, entities)));
    }
    return notes;
}

function providerNotes(entity, entities) {
    const notes = providerNoteItems(entity, entities);
    return notes.length
        ? `\n                <ul class="provider-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>`
        : '';
}

function providerFootHtml(entity, now) {
    const verified = entity.lastUpdated ? `Verificado el ${formatDate(entity.lastUpdated)}` : 'Sin verificación';
    const footSource = entity.feeUrl ? sourceLink(entity, 'Fuente oficial') : 'Sin página pública vigente';
    return `<p class="provider-foot"><span class="provider-verified">${esc(verified)}</span> <span>${footSource}</span></p>${isStale(entity.lastUpdated, now) ? `
                <p class="provider-stale">${esc(staleWarning(entity.lastUpdated))}</p>` : ''}`;
}

const CONCEPT_LABELS = {
    'Link de Pago': 'Link de pago',
    'Point - Débito': 'Débito (Point)',
    'Point - Crédito': 'Crédito (Point)',
    'mPOS - Débito': 'Débito (Lector)',
    'mPOS - Crédito': 'Crédito (Lector)',
};

function displayConcept(concept) {
    return CONCEPT_LABELS[concept] || concept;
}

function sourceLink(entity, text) {
    return entity.feeUrl
        ? `<a href="${esc(entity.feeUrl)}" rel="noopener" target="_blank">${esc(text)}</a>`
        : esc(text);
}

// The one value every row shares, or null. A column that repeats one value on every row
// is dropped from the table and printed once in the caption.
function sharedValue(values) {
    if (values.length < 2) return null;
    const first = values[0];
    return first && values.every((v) => v === first) ? first : null;
}

// Fee table body for topic pages (surface layout). Two columns when every row has the same
// Acreditación: the term moves to the caption. Three columns otherwise.
function renderProviderFeeTable(entity, entities, now, { includeNotes = true, includeFoot = true } = {}) {
    const commissionHeader = entity.ratesAreMaximum ? 'Comisión máxima + IVA' : 'Comisión + IVA';
    const sharedTerm = sharedValue(entity.fees.map((fee) => fees.termLabel(fee.term)));
    const name = esc(fees.displayName(entity.name));
    const caption = sharedTerm
        ? `<caption class="g-caption">Acreditación en todos los medios: ${esc(sharedTerm)}.</caption>`
        : `<caption class="sr-only">Comisiones de ${name}</caption>`;
    const termHead = sharedTerm ? '' : '<th scope="col" role="columnheader" class="term">Acreditación</th>';
    const rows = entity.fees.map((fee) => `
                    <tr role="row">
                        <th scope="row" role="rowheader">${esc(displayConcept(fee.concept))}</th>${sharedTerm ? '' : `
                        <td role="cell" class="term">${esc(fees.termCell(fee.term))}</td>`}
                        <td role="cell" class="num">${rateCell(fee)}</td>
                    </tr>`).join('');
    return `
                <table class="fee-table" role="table">
                    ${caption}
                    <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Medio</th>${termHead}<th scope="col" role="columnheader" class="num">${commissionHeader}</th></tr></thead>
                    <tbody role="rowgroup">${rows}
                    </tbody>
                </table>${entity.fees.some(lacksIVA) ? `
                <p class="provider-note" aria-hidden="true">* ${NO_IVA_NOTE}</p>` : ''}${includeNotes ? providerNotes(entity, entities) : ''}${includeFoot ? providerFootHtml(entity, now) : ''}`;
}

module.exports = {
    rateHtml,
    rateCell,
    displayConcept,
    renderProviderFeeTable,
    sharedValue,
    providerNoteItems,
    embedProviderNamesInPlain,
    providerFootHtml,
    sourceLink,
    buildTime,
};