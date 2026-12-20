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

function rateCell(fee) {
    const rate = isMaxRow(fee) ? fee.rate.replace(MAX_NOTE, '') : fee.rate;
    const note = fees.rateNote(rate);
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

function providerNoteItems(entity, entities) {
    const notes = [
        ...(entity.ratesAreMaximum ? ['Son las comisiones máximas que publica la fuente. Tu contrato puede tener una comisión menor.'] : []),
        ...(!entity.ratesAreMaximum && entity.fees.some(isMaxRow) ? ['«Hasta» es la comisión máxima que publica la fuente: tu contrato puede tener una comisión menor.'] : []),
        ...(entity.notes || [])
    ].map((n) => embedProviderNamesInPlain(n, entities));
    if (entity.ratesByProvince) {
        notes.unshift(`Comisiones de la provincia de ${esc(fees.DEFAULT_PROVINCE)}. Cobra distinto según la provincia de tu domicilio: ${MP_PROVINCE_LINK}.`);
    }
    if (entity.cuotas) {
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
    return `<p class="provider-foot"><span class="provider-verified">${esc(verified)}</span> · ${footSource}</p>${isStale(entity.lastUpdated, now) ? `
                <p class="provider-stale">${esc(staleWarning(entity.lastUpdated))}</p>` : ''}`;
}

function displayConcept(concept) {
    return concept === 'Link de Pago' ? 'Link de pago' : concept;
}

function sourceLink(entity, text) {
    return entity.feeUrl
        ? `<a href="${esc(entity.feeUrl)}" rel="noopener" target="_blank">${esc(text)}</a>`
        : esc(text);
}

// Table body shared by the home provider cards and topic pages (surface layout).
function renderProviderFeeTable(entity, entities, now, { includeNotes = true, includeFoot = true } = {}) {
    const commissionHeader = entity.ratesAreMaximum ? 'Comisión máxima + IVA' : 'Comisión + IVA';
    const rows = entity.fees.map((fee) => `
                    <tr role="row">
                        <th scope="row" role="rowheader">${esc(displayConcept(fee.concept))}</th>
                        <td role="cell" class="term">${esc(fees.termCell(fee.term))}</td>
                        <td role="cell" class="num">${rateCell(fee)}</td>
                    </tr>`).join('');
    return `
                <table class="fee-table" role="table">
                    <caption class="sr-only">Comisiones de ${esc(fees.displayName(entity.name))}</caption>
                    <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Medio</th><th scope="col" role="columnheader" class="term">Acreditación</th><th scope="col" role="columnheader" class="num">${commissionHeader}</th></tr></thead>
                    <tbody role="rowgroup">${rows}
                    </tbody>
                </table>${entity.fees.some(lacksIVA) ? `
                <p class="provider-note" aria-hidden="true">* ${NO_IVA_NOTE}</p>` : ''}${includeNotes ? providerNotes(entity, entities) : ''}${includeFoot ? providerFootHtml(entity, now) : ''}`;
}

function renderProviderCuotasTable(entity, entities) {
    if (!entity.cuotas?.plans?.length) return '';
    const plans = [...entity.cuotas.plans].sort((a, b) => a.cuotas - b.cuotas);
    const rows = plans.map((plan) => {
        const opt = fees.options([entity], `credito-${plan.cuotas}`)[0];
        if (!opt) throw new Error(`renderProviderCuotasTable: no published cost for ${entity.id} ${plan.cuotas} cuotas`);
        const arancel = esc(fees.rateText(opt.arancel));
        const financing = esc(fees.pct(opt.financing));
        return `
                    <tr>
                        <th scope="row">${plan.cuotas} cuotas</th>
                        <td>${arancel}</td>
                        <td>${financing}</td>
                    </tr>`;
    }).join('');
    const label = `Cuotas sin interés de ${fees.displayName(entity.name)}`;
    const source = entity.cuotas.url
        ? ` <a href="${esc(entity.cuotas.url)}" rel="noopener" target="_blank">Fuente</a>.`
        : '';
    return `
                <div class="faq-table-scroll" tabindex="0" role="region" aria-label="${esc(label)}">
                    <table class="faq-table">
                        <caption class="sr-only">${esc(label)}</caption>
                        <thead><tr><th scope="col">Cuotas</th><th scope="col">Comisión</th><th scope="col">Costo financiero</th></tr></thead>
                        <tbody>${rows}
                        </tbody>
                    </table>
                </div>
                <p class="provider-notes">Crédito en cuotas sin interés: comisión más costo financiero, más 21 % de IVA.${source}</p>`;
}

function providerCardArticle(entity, entities, now) {
    const logo = entity.logoUrl
        ? `<img src="${esc(entity.logoUrl)}" alt="" width="40" height="40" class="provider-logo ${esc(entity.color)}" loading="lazy">`
        : `<span class="provider-logo logo-fallback ${esc(entity.color)}" aria-hidden="true">${esc(entity.logo || '')}</span>`;
    return `
            <article class="provider" id="entidad-${esc(entity.id)}" data-entity="${esc(entity.id)}" data-updated="${esc(entity.lastUpdated || '')}">
                <header class="provider-head">
                    ${logo}
                    <div>
                        <h3 class="provider-name">${fees.nameHtml(entity.name)}</h3>
                        <p class="provider-type">${esc(entity.type)}</p>
                    </div>
                </header>${renderProviderFeeTable(entity, entities, now)}
            </article>`;
}

module.exports = {
    rateHtml,
    rateCell,
    renderProviderFeeTable,
    renderProviderCuotasTable,
    providerCardArticle,
    providerNoteItems,
    providerFootHtml,
    sourceLink,
    buildTime,
};