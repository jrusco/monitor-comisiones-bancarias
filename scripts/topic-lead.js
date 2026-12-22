'use strict';

// The lead of a provider topic page: two "Te quedan $X" amounts for a sale of $100.000.
// Same basis as the home calculator: commission plus IVA (the actual deposit).
// The cost of waiting for the money is shown separately, in today's pesos.
const fees = require('./fees/index.js');
const { pesos } = require('./guide-components');
const { buildTime } = require('./verification-date');
const { waitingCost, termCalendarDays, inflationSource, isStale, STALE_DAYS } = require('./waiting-cost');

const esc = fees.escapeHtml;
const SALE = 100000;
// Goes in the page's notes drawer, not under the amounts.
const HOW_HREF = '/guia/#ejemplo';
const RI_NOTE = 'Si sos responsable inscripto, el IVA de la comisión lo descontás del IVA que le pagás a ARCA.';

// "Monotributistas: 0 % en débito", as the data words it. The line below the lead reads this note,
// so it cannot outlive the fact.
const MONO_DEBIT_NOTE = /Monotributistas:\s*0\s*%\s*en\s+d[eé]bito/i;

// The wait term without "en" or the parenthetical qualifier: "1 día hábil", "8 días hábiles".
function waitPlazo(term) {
    return fees.termLabel(term)
        .replace(/\s*\([^)]*\)\s*$/, '')
        .replace(/^en\s+/i, '');
}

// "con crédito y cobrás a los 10 días" -> "Con crédito"; "con débito" -> "Con débito".
function waitSubject(label) {
    const text = String(label).replace(/\s+y cobrás\b.*$/i, '').trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
}

// Plain-text note for one delayed case: what the deposit is worth in today's pesos.
function waitingNoteText({ label, term, keepToday }) {
    return `${waitSubject(label)}. Si descontás lo que pierde la plata por esperar ${waitPlazo(term)}, equivale a unos ${pesos(keepToday)} de hoy.`;
}

/**
 * The monotributista fork under the lead amounts: débito costs 0 %, so the deposit is the full sale.
 * The waiting cost stays a separate sentence in today's pesos.
 * `fee` is the débito row whose term sets the wait. Throws if the entity's notes stop saying it.
 */
function monotributoDebitLine({ entity, fee, amount = SALE, inflation = inflationSource() }) {
    if (!(entity.notes || []).some((n) => MONO_DEBIT_NOTE.test(n))) {
        throw new Error(`topic-lead: ${entity.id} notes no longer say "Monotributistas: 0 % en débito"`);
    }
    const wait = waitingCost(amount, termCalendarDays(fee.term), inflation.monthly);
    const keepToday = Math.round(amount - wait);
    return `Si sos monotributista, el débito cuesta 0&nbsp;%. Te quedan&nbsp;${pesos(amount)}. Si descontás lo que pierde la plata por esperar ${esc(waitPlazo(fee.term))}, equivale a unos ${pesos(keepToday)} de hoy.`;
}

// The option `fees.calculate` takes, built from one data.json fee row.
function feeOption(entity, fee) {
    const rates = fees.parseRates(fee.rate);
    if (!rates.length) throw new Error(`topic-lead: no rate in "${fee.rate}" (${entity.id} / ${fee.concept})`);
    const ceiling = /máximo/i.test(fees.rateNote(fee.rate));
    return {
        min: Math.min(...rates),
        max: Math.max(...rates),
        isMaximum: Boolean(entity.ratesAreMaximum) || ceiling,
    };
}

// What the seller gets deposited of `amount`: commission plus IVA (`fees.calculate`).
// A ceiling or a range keeps its worst case, so the page says "al menos".
// `keepToday` discounts the wait for the separate note; `keep` never includes it.
function leadAmount(entity, fee, { amount = SALE, inflation }) {
    const option = feeOption(entity, fee);
    const calc = fees.calculate(option, amount, !fees.lacksIVA(fee));
    const calendarDays = termCalendarDays(fee.term);
    const wait = waitingCost(amount, calendarDays, inflation);
    return {
        keep: Math.round(calc.keepMin),
        keepToday: Math.round(calc.keepMin - wait),
        commissionWithIva: calc.feeMax,
        wait,
        calendarDays,
        atLeast: option.isMaximum || calc.isRange,
    };
}

function leadCells(entity, cases, opts) {
    if (!Array.isArray(cases) || cases.length !== 2) {
        throw new Error(`topic-lead: ${entity.id} needs exactly 2 lead cases, got ${cases ? cases.length : 0}`);
    }
    return cases.map(({ label, fee }) => {
        if (!label || !fee) throw new Error(`topic-lead: ${entity.id} case needs a label and a fee row`);
        return { label, term: fee.term, ...leadAmount(entity, fee, opts) };
    });
}

/**
 * Lead block: two amounts, one line saying what is already taken out, a separate note for
 * delayed payouts, and one line for providers that publish ceilings.
 * `cases`: [{ label, fee }, { label, fee }] where `fee` is a row of entity.fees. The label finishes
 * the sentence "Si vendés $100.000 …, te quedan" ("con débito", "con crédito y cobrás a los 10 días").
 * `fork`: optional extra line under the cells ("Si sos monotributista, …").
 * `spread`: optional line right under the cells (how much other provinces differ).
 */
function renderLeadMoney({ entity, cases, entities, inflation = inflationSource(), amount = SALE, fork = '', spread = '' }) {
    const cells = leadCells(entity, cases, { amount, inflation: inflation.monthly });
    const atLeast = cells.some((c) => c.atLeast);
    const hasWait = cells.some((c) => c.calendarDays > 0);
    const stale = hasWait && isStale(inflation.verified, buildTime(entities));

    const cellHtml = cells.map((c) => `
                    <div><dt>Si vendés ${pesos(amount)} ${esc(c.label)}, te quedan</dt><dd><strong>${pesos(c.keep)}</strong></dd></div>`).join('');
    const waitNotes = cells
        .filter((c) => c.calendarDays > 0)
        .map((c) => `
                    <p class="topic-lead-note topic-lead-wait">${esc(waitingNoteText(c))}</p>`).join('');
    const assumptions = `Ya descontamos las comisiones y el IVA. <a href="${HOW_HREF}">Cómo lo calculamos</a>.`;
    const ceiling = atLeast ? 'Calculado con la comisión máxima publicada. Con tu contrato puede quedarte más.' : '';

    return `
                <section class="topic-lead" aria-labelledby="topic-lead-title">
                    <h2 id="topic-lead-title" class="sr-only">Cuánto te queda de una venta de ${pesos(amount)}</h2>
                    <dl class="g-keep">${cellHtml}
                    </dl>${spread ? `
                    <p class="topic-lead-note">${spread}</p>` : ''}
                    <p class="topic-lead-note">${assumptions}</p>${waitNotes}
${ceiling ? `                    <p class="topic-lead-note">${ceiling}</p>\n` : ''}${fork ? `
                    <p class="topic-lead-note topic-lead-fork">${fork}</p>` : ''}${stale ? `
                    <p class="provider-stale">La inflación del cálculo se verificó hace más de ${STALE_DAYS} días. Puede estar desactualizada.</p>` : ''}
                </section>`;
}

module.exports = {
    RI_NOTE,
    monotributoDebitLine,
    renderLeadMoney,
    leadAmount,
    leadCells,
    feeOption,
    waitingNoteText,
    SALE,
};
