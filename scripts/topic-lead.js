'use strict';

// The lead of a provider topic page: two "Te quedan $X" amounts for a sale of $100.000.
// Same basis as the worked example on /guia/ (commission, IVA, cost of waiting for the money),
// so it differs from the home calculator by the waiting cost.
const fees = require('./fees/index.js');
const { pesos } = require('./guide-components');
const { formatDate, buildTime } = require('./verification-date');
const { waitingCost, termCalendarDays, inflationSource, isStale, STALE_DAYS } = require('./waiting-cost');

const esc = fees.escapeHtml;
const SALE = 100000;
// Goes in the page's notes drawer, not under the amounts.
const RI_NOTE = 'Si sos responsable inscripto, el IVA de la comisión lo descontás del IVA que le pagás a ARCA.';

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

// What the seller keeps of `amount`: commission plus IVA (`fees.calculate`), minus the cost of waiting.
// A ceiling or a range keeps its worst case, so the page says "al menos".
function leadAmount(entity, fee, { amount = SALE, inflation }) {
    const option = feeOption(entity, fee);
    const calc = fees.calculate(option, amount, !fees.lacksIVA(fee));
    const calendarDays = termCalendarDays(fee.term);
    const wait = waitingCost(amount, calendarDays, inflation);
    return {
        keep: Math.round(calc.keepMin - wait),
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
        return { label, ...leadAmount(entity, fee, opts) };
    });
}

const nbspPct = (text) => String(text).replace(/ %/g, ' %');

/**
 * Lead block: two amounts, one assumptions line, and one line for providers that publish ceilings.
 * `cases`: [{ label, fee }, { label, fee }] where `fee` is a row of entity.fees.
 * `fork`: optional extra line under the cells ("Si sos monotributista, …").
 */
function renderLeadMoney({ entity, cases, entities, inflation = inflationSource(), amount = SALE, fork = '' }) {
    const cells = leadCells(entity, cases, { amount, inflation: inflation.monthly });
    const atLeast = cells.some((c) => c.atLeast);
    const stale = isStale(inflation.verified, buildTime(entities));
    const verified = formatDate(`${inflation.verified}T12:00:00Z`) || inflation.verified;
    const inflationText = nbspPct(fees.pct(inflation.monthly * 100));

    const cellHtml = cells.map((c) => `
                    <div><dt>${esc(c.label)}</dt><dd>${c.atLeast ? 'Te quedan al menos' : 'Te quedan'} <strong>${pesos(c.keep)}</strong></dd></div>`).join('');
    const assumptions = `Venta de ${pesos(amount)}, con IVA y el costo de esperar la plata (INDEC: inflación de ${inflationText} por mes, verificada el ${esc(verified)}). La calculadora no suma ese costo.`;
    const ceiling = atLeast ? 'Tu contrato puede tener una comisión menor.' : '';

    return `
                <section class="topic-lead" aria-labelledby="topic-lead-title">
                    <h2 id="topic-lead-title" class="sr-only">Cuánto te queda de una venta de ${pesos(amount)}</h2>
                    <dl class="g-keep">${cellHtml}
                    </dl>
                    <p class="topic-lead-note">${assumptions}</p>
${ceiling ? `                    <p class="topic-lead-note">${ceiling}</p>\n` : ''}${fork ? `
                    <p class="topic-lead-note topic-lead-fork">${fork}</p>` : ''}${stale ? `
                    <p class="provider-stale">La inflación del cálculo se verificó hace más de ${STALE_DAYS} días. Puede estar desactualizada.</p>` : ''}
                </section>`;
}

module.exports = { RI_NOTE, renderLeadMoney, leadAmount, leadCells, feeOption, SALE };
