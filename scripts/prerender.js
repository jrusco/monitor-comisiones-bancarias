#!/usr/bin/env node
// Builds the data-driven parts of index.html from data.json:
// the default calculator results, the full fee table, the FAQ (visible copy
// and FAQPage JSON-LD), the JSON-LD graph, the title/description month, the
// verification date and the inlined data the calculator reads. Each part sits
// between <!-- build:NAME --> and <!-- /build:NAME --> markers, so the script
// can run again on its own output. prerender.test.js fails when index.html
// is not what build() makes from data.json.
const fs = require('fs');
const path = require('path');
const fees = require('./fees/index.js');
const { META_DESCRIPTION, SOCIAL_DESCRIPTION, pageTitle } = require('./seo');
const { formatDate, formatMonth, verificationSummary, isStale, staleWarning, markStale, buildTime } = require('./verification-date');

const SITE = 'https://cobrocontarjeta.com.ar/';
const esc = fees.escapeHtml;
const NO_IVA_NOTE = 'La fuente no publica IVA adicional para esta comisión.';
const termEsc = (term) => esc(fees.termCell(term));

// "<" inside a <script> element can close it; < keeps the JSON valid.
const scriptJson = (value, indent) => JSON.stringify(value, null, indent).replace(/</g, '\\u003c');

const { lacksIVA, NO_IVA_PHRASE } = fees;

// Rate as escaped HTML for prose: flags a rate published without IVA.
function rateHtml(fee, withIVA = true) {
    const label = esc(fees.rateLabel(fee, withIVA));
    return lacksIVA(fee) ? `${label} (${NO_IVA_PHRASE})` : label;
}

// Rate for a table cell under "Comisión + IVA": a short asterisk, explained
// under the table, keeps the column narrow on phones.
// A row whose rate ends in "(máximo publicado)" reads "hasta 0,8 %": the
// note would otherwise wrap the narrow rate column into three lines.
const MAX_NOTE = /\s*\([^)]*máximo[^)]*\)\s*$/i;
function isMaxRow(fee) {
    return MAX_NOTE.test(fee.rate);
}

// A trailing note such as "(según marca)" goes on its own smaller line, so
// the number never wraps in the middle.
function rateCell(fee) {
    const rate = isMaxRow(fee) ? fee.rate.replace(MAX_NOTE, '') : fee.rate;
    const note = fees.rateNote(rate);
    const bare = esc(fees.rateLabel({ ...fee, rate: note ? rate.replace(/\s*\([^)]*\)\s*$/, '') : rate }, false));
    const label = `<span class="fee-num">${isMaxRow(fee) ? 'hasta ' : ''}${bare}${lacksIVA(fee)
        ? `<span aria-hidden="true">*</span><span class="sr-only"> (${NO_IVA_PHRASE})</span>`
        : ''}</span>`;
    return note ? `${label}<span class="fee-sub">${esc(note)}</span>` : label;
}

function nameReplacements(entities) {
    const reps = [];
    for (const e of entities) {
        const html = fees.nameHtml(e.name);
        reps.push({ plain: e.name, html });
        const display = fees.displayName(e.name);
        if (display !== e.name) reps.push({ plain: display, html });
    }
    return reps.sort((a, b) => b.plain.length - a.plain.length);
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

// Plain text with data.json provider names kept on one line (spec §7b).
function embedProviderNamesInPlain(text, entities) {
    return applyNameReplacements(esc(text), nameReplacements(entities));
}

// Conditions under a provider's table. Rates flagged as published ceilings
// say so first, from the flag, so the sentence cannot outlive it.
function providerNotes(entity, entities) {
    const notes = [
        ...(entity.ratesAreMaximum ? ['Son las comisiones máximas que publica la fuente. Tu contrato puede tener una comisión menor.'] : []),
        ...(!entity.ratesAreMaximum && entity.fees.some(isMaxRow) ? ['«Hasta» es la comisión máxima que publica la fuente: tu contrato puede tener una comisión menor.'] : []),
        ...(entity.notes || [])
    ].map((n) => embedProviderNamesInPlain(n, entities));
    // Rates by province (Mercado Pago): the card shows the default province
    // and links to the calculator's select. Already HTML.
    if (entity.ratesByProvince) {
        notes.unshift(`Comisiones de la provincia de ${esc(fees.DEFAULT_PROVINCE)}. Cobra distinto según la provincia de tu domicilio: ${MP_PROVINCE_LINK}.`);
    }
    if (entity.cuotas) notes.push(...[cuotasNote(entity)].filter(Boolean), ...(entity.cuotas.notes || []).map((n) => embedProviderNamesInPlain(n, entities)));
    return notes.length ? `
                <ul class="provider-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : '';
}

// "Crédito en cuotas sin interés, comisión + costo financiero: 3 cuotas, 2,7 % + 6,1 %;
// …": the two rates the calculator adds up, with the page they come from.
function cuotasNote(entity) {
    const plans = fees.CUOTAS.map((count) => {
        const row = fees.options([entity], `credito-${count}`)[0];
        return row && `${count} cuotas, ${row.isMaximum ? 'hasta ' : ''}${fees.rateText(row.arancel)} + ${fees.pct(row.financing)}`.replace(/ (%|cuotas)/g, '\u00a0$1');
    }).filter(Boolean);
    // An offer past its validUntil has no plans left to list.
    if (!plans.length) return '';
    return `Crédito en cuotas sin interés (comisión + costo financiero, más IVA): ${esc(plans.join('; '))}. <a href="${esc(entity.cuotas.url)}" rel="noopener" target="_blank">Fuente</a>.`;
}

// MODO sets no fee of its own, so it has a FAQ entry and no data.json row (issue 93).
const MODO_FEES_URL = 'https://www.modo.com.ar/ayuda/preguntas-frecuentes/Cu%C3%A1les-son-las-comisiones-para-aceptar-MODO';

// Mercado Pago charges by province. Everything prerendered uses the default
// province. The FAQ notes say so and point to the calculator's select.
const MP_PROVINCE_LINK = '<a href="#tu-provincia">elegí la tuya</a>';
const MP_PROVINCE_NOTE = `Las comisiones de Mercado Pago son las de la provincia de ${fees.DEFAULT_PROVINCE}; ${MP_PROVINCE_LINK} en la calculadora`;

// index.html is a function of data.json alone, never of the day it is built.
// The cuotas end dates (validUntil) are read against the newest lastUpdated
// in the data, the same clock markStale uses (buildTime). So the static page
// keeps listing an offer that ends after that date until the weekly job
// regenerates data.json; the live calculator reads the real clock and drops
// the offer at 00:00 ART on the day after its last day.
function build(entities, html) {
    const previous = fees.setNow(() => new Date(buildTime(entities)));
    try {
        return buildPage(entities, html);
    } finally {
        fees.setNow(previous);
    }
}

function buildPage(entities, html) {
    const byId = Object.fromEntries(entities.map((e) => [e.id, e]));

    function displayConcept(concept) {
        return concept === 'Link de Pago' ? 'Link de pago' : concept;
    }

    const reps = nameReplacements(entities);
    const repsPlain = nameReplacementsPlain(entities);

    // Visible FAQ prose: provider names from data.json keep non-breaking spaces (spec §7b).
    function embedProviderNames(fragment) {
        return applyNameReplacements(fragment, reps);
    }

    // FAQ table cells: normal spaces so names wrap at word boundaries (not mid-word).
    function embedProviderNamesInFaqTable(fragment) {
        return applyNameReplacements(fragment, repsPlain);
    }

    function faqHeadCell(h) {
        if (String(h).includes('<')) return `<th scope="col">${h}</th>`;
        return `<th scope="col">${esc(h)}</th>`;
    }

    // Every FAQ answer depends on these fees. A selector that stops matching
    // fails the build instead of dropping or garbling an answer.
    function need(entityId, label, test) {
        const entity = byId[entityId];
        const fee = entity && entity.fees.find((f) => test(f.concept, f.term));
        if (!fee) {
            throw new Error(`prerender: no ${label} fee for "${entityId}" in data.json. Update the FAQ selector in scripts/prerender.js.`);
        }
        return fee;
    }

    function sourceLink(entity, text) {
        return entity.feeUrl
            ? `<a href="${esc(entity.feeUrl)}" rel="noopener" target="_blank">${esc(text)}</a>`
            : esc(text);
    }

    // ---------- Verification ----------
    // Stale means 14 days behind the newest verification in data.json, not
    // behind the clock, so the same data.json always builds the same page.
    // The browser checks again against the visit's date (scripts/app.js).
    const now = buildTime(entities);
    const checked = markStale(entities, now);

    // ---------- Default calculator results ----------
    const resultsHtml = fees.resultsHtml(checked, 'debito', fees.DEFAULT_AMOUNT, true);

    // ---------- Full fee table ----------
    const tableHtml = entities.map((entity) => {
        const verified = entity.lastUpdated ? `Verificado el ${formatDate(entity.lastUpdated)}` : 'Sin verificación';
        const logo = entity.logoUrl
            ? `<img src="${esc(entity.logoUrl)}" alt="" width="40" height="40" class="provider-logo ${esc(entity.color)}" loading="lazy">`
            : `<span class="provider-logo logo-fallback ${esc(entity.color)}" aria-hidden="true">${esc(entity.logo || '')}</span>`;
        const rows = entity.fees.map((fee) => `
                    <tr role="row">
                        <th scope="row" role="rowheader">${esc(displayConcept(fee.concept))}</th>
                        <td role="cell" class="term">${esc(fees.termCell(fee.term))}</td>
                        <td role="cell" class="num">${rateCell(fee)}</td>
                    </tr>`).join('');
        return `
            <article class="provider" id="entidad-${esc(entity.id)}" data-entity="${esc(entity.id)}" data-updated="${esc(entity.lastUpdated || '')}">
                <header class="provider-head">
                    ${logo}
                    <div>
                        <h3 class="provider-name">${fees.nameHtml(entity.name)}</h3>
                        <p class="provider-type">${esc(entity.type)}</p>
                    </div>
                </header>
                <table class="fee-table" role="table">
                    <caption class="sr-only">Comisiones de ${esc(fees.displayName(entity.name))}</caption>
                    <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Medio</th><th scope="col" role="columnheader" class="term">Acreditación</th><th scope="col" role="columnheader" class="num">${entity.ratesAreMaximum ? 'Comisión máxima + IVA' : 'Comisión + IVA'}</th></tr></thead>
                    <tbody role="rowgroup">${rows}
                    </tbody>
                </table>${entity.fees.some(lacksIVA) ? `
                <p class="provider-note" aria-hidden="true">* ${NO_IVA_NOTE}</p>` : ''}${providerNotes(entity, entities)}
                <p class="provider-foot"><span class="provider-verified">${esc(verified)}</span> · ${entity.feeUrl ? sourceLink(entity, 'Fuente oficial') : 'Sin página pública vigente'}</p>${isStale(entity.lastUpdated, now) ? `
                <p class="provider-stale">${esc(staleWarning(entity.lastUpdated))}</p>` : ''}
            </article>`;
    }).join('');

    // ---------- FAQ (visible + JSON-LD from the same text) ----------
    const mpDebit = need('mercadopago', 'Point débito', (c) => /Point/.test(c) && /Débito/.test(c));
    const mpQR = need('mercadopago', 'QR', (c) => c === 'QR');
    const mpCredit10 = need('mercadopago', 'crédito a 10 días', (c, t) => /Crédito/.test(c) && /10 días/.test(t));
    const mpCreditNow = need('mercadopago', 'crédito en el momento', (c, t) => /Crédito/.test(c) && /momento/i.test(t));
    const ualaDebit = need('uala', 'débito', (c) => /Débito/.test(c));
    const ualaCredit = need('uala', 'crédito', (c) => /Crédito/.test(c));
    const bnaDebit = need('bna', 'débito', (c) => /Débito/.test(c));
    const bnaCredit = need('bna', 'crédito', (c) => /Crédito/.test(c));
    const bnaQR = need('bna', 'QR con transferencias', (c) => /Transferencias/.test(c));
    const baproQR = need('bapro', 'QR', (c) => /QR/.test(c));
    const baproDNI = need('bapro', 'Clave DNI', (c) => /DNI/.test(c));
    const isNow = (t) => /inmediat|momento/i.test(t);
    const getnetDebit = need('getnet', 'débito a plazo', (c, t) => c === 'Débito' && !isNow(t));
    const getnetDebitNow = need('getnet', 'débito inmediato', (c, t) => c === 'Débito' && isNow(t));
    const getnetCredit = need('getnet', 'crédito a plazo', (c, t) => c === 'Crédito' && !isNow(t));
    const getnetCreditNow = need('getnet', 'crédito inmediato', (c, t) => c === 'Crédito' && isNow(t));
    const getnetQR = need('getnet', 'QR dinero en cuenta', (c) => /^QR/.test(c));
    const nxDebit = need('naranjax', 'débito', (c) => /Débito/.test(c));
    const nxCredit = need('naranjax', 'crédito', (c) => /Crédito/.test(c));
    const nxQR = need('naranjax', 'QR dinero en cuenta', (c) => /^QR/.test(c));
    const galDebitNow = need('galicia', 'débito inmediato', (c, t) => /Débito/.test(c) && isNow(t));
    const galDebit = need('galicia', 'débito a plazo', (c, t) => /Débito/.test(c) && !isNow(t));
    const galCreditNow = need('galicia', 'crédito inmediato', (c, t) => /Crédito/.test(c) && isNow(t));
    const galCredit = need('galicia', 'crédito a plazo', (c, t) => /Crédito/.test(c) && !isNow(t));
    const galQR = need('galicia', 'QR dinero en cuenta', (c) => /^QR/.test(c));
    const cloverDebit = need('clover', 'débito', (c) => /Débito/.test(c));
    const cloverCredit = need('clover', 'crédito en 1 pago', (c) => /Crédito/.test(c));
    const cloverQR = need('clover', 'QR con transferencias', (c) => /^QR/.test(c));

    // capA/capB: the rate is a published ceiling ("hasta"). The real fee can
    // be lower, so a ceiling can prove the other side is not cheaper, but
    // never that it is more expensive.
    function cheaper(a, b, nameA, nameB, capA = false, capB = false) {
        const ra = fees.parseRates(a.rate)[0];
        const rb = fees.parseRates(b.rate)[0];
        const aName = fees.namePlain(nameA);
        const bName = fees.namePlain(nameB);
        if (ra === rb) {
            if (capA === capB) return capA ? `${aName} y ${bName} publican el mismo máximo` : `${aName} y ${bName} cobran lo mismo`;
            return capA ? `${aName} cobra como mucho lo mismo que ${bName}` : `${bName} cobra como mucho lo mismo que ${aName}`;
        }
        const [low, high, highCap] = ra < rb ? [aName, bName, capB] : [bName, aName, capA];
        return highCap ? `${low} cobra menos que el máximo publicado de ${high}` : `${low} es más barato`;
    }
    const isCap = (entityId, fee) => Boolean(byId[entityId] && byId[entityId].ratesAreMaximum) || /máximo/i.test(fee.rate);

    const lcFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
    // A published ceiling (Getnet's "hasta") must not read as the exact fee.
    const capHtml = (entityId, fee) => `${byId[entityId] && byId[entityId].ratesAreMaximum ? 'hasta ' : ''}${rateHtml(fee)}`;
    // "1 día hábil" -> "a 1 día hábil"; "Inmediata" -> "inmediata"; "Hasta 18 días" -> "hasta 18 días".
    const whenText = (term) => (/inmediat|momento|^hasta/i.test(term) ? esc(lcFirst(term)) : `a ${esc(term)}`);
    const lower = (s) => esc(s.toLowerCase());
    const debitSettlement = ualaDebit.term.toLowerCase() === mpDebit.term.toLowerCase()
        ? `, ambos con acreditación ${lower(mpDebit.term)}`
        : ` (Ualá Bis acredita ${lower(ualaDebit.term)} y Mercado Pago ${lower(mpDebit.term)})`;

    const creditRank = fees.options(entities, 'credito').map((o) => ({
        name: o.name,
        term: /momento|inmediat|^hasta/i.test(o.term) ? lcFirst(o.term) : `a ${o.term}`,
        rate: fees.optionRateText(o),
        fee: esc(fees.money(fees.calculate(o, fees.DEFAULT_AMOUNT, true).feeMax))
    }));

    // Cuotas sin interés: one row per provider that publishes the cost, in
    // the order of the 3-cuotas ranking.
    const cuotasRank = fees.ranking(entities, 'credito-3');
    if (cuotasRank.length < 2) throw new Error('prerender: fewer than 2 providers with a 3-cuotas cost in data.json. Update the cuotas FAQ in scripts/prerender.js.');
    // "2026-12-31" -> "31/12/2026".
    const dmy = (iso) => iso.split('-').reverse().join('/');
    // A rate with an end date (Nave) says so right after the number, in a block
    // span of its own: it wraps inside the cell, so the column is only as wide
    // as the short rate and the longest word, and the table fits at 320 px. The
    // space before the span keeps the JSON-LD text "7,56 % (oferta ...)".
    // An offer already ended at the data date is not ranked, so it never gets here.
    const cuotasCell = (entityId, count) => {
        const row = fees.ranking([byId[entityId]], `credito-${count}`)[0];
        if (!row) return '—';
        const until = byId[entityId].cuotas.validUntil;
        const rate = esc(`${row.isMaximum ? 'hasta ' : ''}${fees.rateText(row)}`);
        return until ? `${rate} <span class="faq-sub faq-until">(vence el\u00a0${esc(dmy(until))})</span>` : rate;
    };
    const cuotasTable = cuotasRank.map((r) => [esc(r.name), ...fees.CUOTAS.map((n) => cuotasCell(r.entityId, n))]);
    const cuotasHasDash = cuotasTable.some((row) => row.includes('—'));
    const cuotasSilent = entities.filter((e) => !e.cuotas).map((e) => esc(e.name));

    // Each answer follows a template (see docs/faq-estilo.md):
    //   lead   one sentence that answers the question, key figure in <strong>
    //   table  optional { head: [...], rows: [[rowHeader, ...cells]] } for numbers to compare
    //   points optional short bullets ("Depende de…", differences, steps)
    //   note   optional fine print: caveats, region, contract conditions
    //   source optional link to the official page
    // All strings are HTML already escaped. The JSON-LD answer is built from
    // the same parts, flattened to plain sentences.
    const faq = [
        {
            // Tasa
            q: '¿Cuánto cobra Mercado Pago por cobrar con tarjeta de débito?',
            lead: `Mercado Pago cobra <strong>${rateHtml(mpDebit)}</strong> por ventas con débito en Point, con acreditación ${lower(mpDebit.term)}.`,
            table: {
                head: ['Medio', 'Comisión', 'Acreditación'],
                rows: [
                    ['Point, débito', rateHtml(mpDebit), termEsc(mpDebit.term)],
                    ['QR', rateHtml(mpQR), termEsc(mpQR.term)]
                ]
            },
            note: `${MP_PROVINCE_NOTE}.`,
            source: sourceLink(byId.mercadopago, 'Página oficial de costos de Mercado Pago')
        },
        {
            // Comparación
            q: '¿Qué conviene más: Mercado Pago o Ualá Bis para cobrar con tarjeta?',
            lead: `En débito, <strong>${cheaper(ualaDebit, mpDebit, 'Ualá Bis', 'Mercado Pago')}</strong>: ${rateHtml(ualaDebit)} contra ${rateHtml(mpDebit)}${debitSettlement}.`,
            table: {
                head: ['Medio', 'Ualá Bis', 'Mercado Pago'],
                rows: [
                    ['Débito', rateHtml(ualaDebit), rateHtml(mpDebit)],
                    [`Crédito, ${lower(mpCreditNow.term)}`, rateHtml(ualaCredit), rateHtml(mpCreditNow)],
                    [`Crédito a ${lower(mpCredit10.term)}`, '—', rateHtml(mpCredit10)]
                ]
            },
            points: [
                'Si necesitás la plata en el momento, Ualá Bis cobra menos en débito y en crédito.',
                `Si podés esperar ${lower(mpCredit10.term)}, Mercado Pago baja el crédito a ${rateHtml(mpCredit10)}.`
            ],
            note: '<a href="#calculadora">Usá la calculadora</a> para ver cuánto te queda con tu monto.'
        },
        creditRank.length && {
            // Ranking
            q: '¿Cuánto me descuentan si cobro con tarjeta de crédito en Argentina?',
            lead: `Por una venta de ${fees.money(fees.DEFAULT_AMOUNT)} con crédito te descuentan <strong>entre ${creditRank[0].fee} y ${creditRank[creditRank.length - 1].fee}</strong>, IVA incluido.`,
            table: {
                head: ['Opción', 'Comisión', 'Te descuentan'],
                rows: creditRank.map((r) => [`${esc(r.name)} <span class="faq-sub">${esc(r.term)}</span>`, esc(r.rate), r.fee])
            },
            note: `${creditRank.some((r) => /^hasta /i.test(r.rate)) ? '«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor. ' : ''}No hay tope legal a la comisión desde el DNU 70/2023: el BCRA solo regula el intercambio entre bancos. A la comisión se le suma 21 % de IVA.`
        },
        {
            // Ranking
            q: '¿Cuánto cobran de comisión por ofrecer cuotas sin interés?',
            lead: `Por una venta con crédito en 3 cuotas, el costo publicado va de <strong>${esc(fees.rateText(cuotasRank[0]))} a ${esc(fees.rateText(cuotasRank[cuotasRank.length - 1]))} + IVA</strong>, según el proveedor.`,
            table: {
                head: ['Opción', ...fees.CUOTAS.map((n) => `${n} cuotas`)],
                rows: cuotasTable
            },
            points: [
                'Cada número suma la comisión por la venta y el costo financiero. Tu cliente no paga interés.',
                '«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor.'
            ],
            note: `${cuotasHasDash ? '«—» significa que ese proveedor no ofrece ese plan. ' : ''}A todos los números se les suma 21 % de IVA. No incluyen retenciones impositivas.${cuotasSilent.length ? ` No publican este costo: ${cuotasSilent.join(' y ')}.` : ''} ${MP_PROVINCE_NOTE}.`
        },
        {
            // Tasa (procesador)
            q: '¿Cuáles son las comisiones de Payway si adherís por Banco Nación?',
            lead: `Payway cobra <strong>${rateHtml(bnaDebit)}</strong> en débito y <strong>${rateHtml(bnaCredit)}</strong> en crédito. Son sus comisiones máximas públicas.`,
            table: {
                head: ['Medio', 'Arancel máximo', 'Acreditación'],
                rows: [
                    ['Débito', rateHtml(bnaDebit), termEsc(bnaDebit.term)],
                    ['Crédito', rateHtml(bnaCredit), termEsc(bnaCredit.term)],
                    ['QR con transferencias', rateHtml(bnaQR), termEsc(bnaQR.term)]
                ]
            },
            note: 'Banco Nación no publica una comisión propia: ofrece terminales Payway. Tu contrato puede tener otras condiciones.',
            source: sourceLink(byId.bna, 'Comisiones públicas de Payway')
        },
        {
            // Tasa (adquirente, aranceles máximos)
            q: '¿Cuánto cobra Getnet por cobrar con débito y crédito?',
            lead: `Getnet cobra hasta <strong>${rateHtml(getnetDebit)}</strong> en débito ${whenText(getnetDebit.term)} y hasta <strong>${rateHtml(getnetCredit)}</strong> en crédito ${whenText(getnetCredit.term)}.`,
            table: {
                head: ['Medio', 'Arancel máximo', 'Acreditación'],
                rows: [
                    ['Débito', capHtml('getnet', getnetDebit), termEsc(getnetDebit.term)],
                    ['Débito', capHtml('getnet', getnetDebitNow), termEsc(getnetDebitNow.term)],
                    ['Crédito en 1 pago', capHtml('getnet', getnetCredit), termEsc(getnetCredit.term)],
                    ['Crédito en 1 pago', capHtml('getnet', getnetCreditNow), termEsc(getnetCreditNow.term)],
                    ['QR con dinero en cuenta', capHtml('getnet', getnetQR), termEsc(getnetQR.term)]
                ]
            },
            note: 'Son las comisiones máximas que publica Getnet: tu contrato puede tener una comisión menor. Getnet no publica una comisión aparte para link de pago.',
            source: sourceLink(byId.getnet, 'Comisiones públicas de Getnet')
        },
        {
            // Comparación
            q: '¿Qué conviene más: Getnet o Mercado Pago?',
            lead: `Si podés esperar la acreditación, <strong>${cheaper(getnetCredit, mpCredit10, 'Getnet', 'Mercado Pago', true, false)}</strong> en crédito: hasta ${rateHtml(getnetCredit)} a ${termEsc(getnetCredit.term)} contra ${rateHtml(mpCredit10)} a ${termEsc(mpCredit10.term)}.`,
            table: {
                head: ['Medio', 'Getnet', 'Mercado Pago'],
                rows: [
                    ['Débito, en el momento', capHtml('getnet', getnetDebitNow), rateHtml(mpDebit)],
                    ['Débito, a plazo', `${capHtml('getnet', getnetDebit)}, ${whenText(getnetDebit.term)}`, '—'],
                    ['Crédito, en el momento', capHtml('getnet', getnetCreditNow), rateHtml(mpCreditNow)],
                    ['Crédito, a plazo', `${capHtml('getnet', getnetCredit)}, ${whenText(getnetCredit.term)}`, `${rateHtml(mpCredit10)}, ${whenText(mpCredit10.term)}`]
                ]
            },
            points: [
                `En el momento, en crédito ${cheaper(getnetCreditNow, mpCreditNow, 'Getnet', 'Mercado Pago', true, false)}. Getnet acredita en el momento solo en cuentas Santander.`,
                'Getnet es un adquirente: liquida a nombre de tu comercio y se negocia. Mercado Pago es un agregador: alta simple desde el celular.'
            ],
            note: `Las comisiones de Getnet son máximos publicados: tu contrato puede tener una comisión menor. ${MP_PROVINCE_NOTE}.`
        },
        {
            // Tasa
            q: '¿Cuánto cobra Naranja X por cobrar con débito y crédito?',
            lead: `Naranja X cobra <strong>${rateHtml(nxDebit)}</strong> en débito y <strong>${rateHtml(nxCredit)}</strong> en crédito, con acreditación ${lower(nxDebit.term)}.`,
            table: {
                head: ['Medio', 'Comisión', 'Acreditación'],
                rows: [
                    ['Débito con Tap o QR', rateHtml(nxDebit), termEsc(nxDebit.term)],
                    ['Crédito con Tap o QR', rateHtml(nxCredit), termEsc(nxCredit.term)],
                    ['QR con dinero en cuenta', rateHtml(nxQR), termEsc(nxQR.term)]
                ]
            },
            note: 'Son las comisiones para cobrar desde la app Naranja X con Tap (el celular como terminal) o QR. No incluye la terminal Payway que Naranja X ofrece para aceptar su tarjeta.',
            source: sourceLink(byId.naranjax, 'Comisiones de Naranja X')
        },
        {
            // Comparación
            q: '¿Naranja X o Ualá Bis: cuál cobra menos?',
            lead: `En débito, <strong>${cheaper(nxDebit, ualaDebit, 'Naranja X', 'Ualá Bis')}</strong>: ${rateHtml(nxDebit)} contra ${rateHtml(ualaDebit)}.`,
            table: {
                head: ['Medio', 'Naranja X', 'Ualá Bis'],
                rows: [
                    ['Débito', `${rateHtml(nxDebit)}, ${whenText(nxDebit.term)}`, `${rateHtml(ualaDebit)}, ${whenText(ualaDebit.term)}`],
                    ['Crédito', `${rateHtml(nxCredit)}, ${whenText(nxCredit.term)}`, `${rateHtml(ualaCredit)}, ${whenText(ualaCredit.term)}`],
                    ['QR con dinero en cuenta', rateHtml(nxQR), '—']
                ]
            },
            points: [
                `En crédito, ${cheaper(nxCredit, ualaCredit, 'Naranja X', 'Ualá Bis')}.`,
                'Naranja X cobra con el celular (Tap) o QR; Ualá Bis usa un lector que se conecta al celular.'
            ],
            note: '<a href="#calculadora">Usá la calculadora</a> para ver cuánto te queda con tu monto.'
        },
        {
            // Tasa
            q: '¿Cuánto cobra Banco Galicia por cobrar con débito y crédito?',
            lead: `Con Nave, Galicia cobra <strong>${rateHtml(galDebitNow)}</strong> en débito y <strong>${rateHtml(galCreditNow)}</strong> en crédito con acreditación ${lower(galDebitNow.term)}.`,
            table: {
                head: ['Medio', 'Comisión', 'Acreditación'],
                rows: [
                    ['Débito', rateHtml(galDebitNow), termEsc(galDebitNow.term)],
                    ['Débito', rateHtml(galDebit), termEsc(galDebit.term)],
                    ['Crédito en 1 pago', rateHtml(galCreditNow), termEsc(galCreditNow.term)],
                    ['Crédito en 1 pago', rateHtml(galCredit), termEsc(galCredit.term)],
                    ['QR con dinero en cuenta', rateHtml(galQR), termEsc(galQR.term)]
                ]
            },
            note: 'Nave es la plataforma de cobros de Galicia: las comisiones valen para Nave Point, QR y link de pago. Necesitás una cuenta en Banco Galicia.',
            source: sourceLink(byId.galicia, 'Comisiones de Nave en Banco Galicia')
        },
        {
            // Comparación
            q: '¿Banco Galicia o Mercado Pago: cuál conviene?',
            lead: `Con acreditación en el momento, <strong>${cheaper(galDebitNow, mpDebit, 'Galicia', 'Mercado Pago', isCap('galicia', galDebitNow), false)}</strong> en débito: ${rateHtml(galDebitNow)} contra ${rateHtml(mpDebit)}.`,
            table: {
                head: ['Medio', esc(byId.galicia.name), esc(byId.mercadopago.name)],
                rows: [
                    ['Débito, en el momento', rateHtml(galDebitNow), rateHtml(mpDebit)],
                    ['Crédito, en el momento', rateHtml(galCreditNow), rateHtml(mpCreditNow)],
                    ['Crédito, a plazo', `${rateHtml(galCredit)}, ${whenText(galCredit.term)}`, `${rateHtml(mpCredit10)}, ${whenText(mpCredit10.term)}`]
                ]
            },
            points: [
                `En crédito en el momento, ${cheaper(galCreditNow, mpCreditNow, 'Galicia', 'Mercado Pago', isCap('galicia', galCreditNow), false)}.`,
                'Elegí Galicia si ya tenés cuenta ahí: Nave la necesita. Mercado Pago no pide cuenta bancaria.'
            ],
            note: `${MP_PROVINCE_NOTE}.`
        },
        {
            // Tasa
            q: '¿Cuánto cobra Clover de comisión por cobrar con débito, crédito y QR?',
            lead: `Clover cobra <strong>${rateHtml(cloverDebit)}</strong> en débito, con acreditación ${whenText(cloverDebit.term)}, y <strong>${rateHtml(cloverCredit)}</strong> en crédito en 1 pago, con acreditación ${whenText(cloverCredit.term)}.`,
            table: {
                head: ['Medio', 'Comisión', 'Acreditación'],
                rows: [
                    ['Débito', rateHtml(cloverDebit), termEsc(cloverDebit.term)],
                    ['Crédito en 1 pago', rateHtml(cloverCredit), termEsc(cloverCredit.term)],
                    ['QR con transferencias', rateHtml(cloverQR), termEsc(cloverQR.term)]
                ]
            },
            points: (byId.clover.notes || []).filter((n) => /^(Monotributistas|QR)/.test(n)).map(esc),
            note: 'Clover es la plataforma de cobro de Fiserv (el «posnet Clover»). La tabla tiene las comisiones para comercios que no son monotributistas.',
            source: sourceLink(byId.clover, 'Comisiones de Clover')
        },
        {
            // Comparación
            q: '¿Clover o Getnet: cuál conviene?',
            lead: `En crédito en 1 pago, <strong>${cheaper(cloverCredit, getnetCredit, 'Clover', 'Getnet', isCap('clover', cloverCredit), isCap('getnet', getnetCredit))}</strong>: ${capHtml('clover', cloverCredit)} ${whenText(cloverCredit.term)} contra ${capHtml('getnet', getnetCredit)} ${whenText(getnetCredit.term)}.`,
            table: {
                head: ['Medio', 'Clover', 'Getnet'],
                rows: [
                    ['Débito', `${capHtml('clover', cloverDebit)}, ${whenText(cloverDebit.term)}`, `${capHtml('getnet', getnetDebit)}, ${whenText(getnetDebit.term)}`],
                    ['Crédito en 1 pago', `${capHtml('clover', cloverCredit)}, ${whenText(cloverCredit.term)}`, `${capHtml('getnet', getnetCredit)}, ${whenText(getnetCredit.term)}`],
                    ['QR', `${capHtml('clover', cloverQR)}, con transferencias`, `${capHtml('getnet', getnetQR)}, con dinero en cuenta`]
                ]
            },
            points: [
                `En débito, ${cheaper(cloverDebit, getnetDebit, 'Clover', 'Getnet', isCap('clover', cloverDebit), isCap('getnet', getnetDebit))}.`,
                'Los dos son adquirentes: liquidan a nombre de tu comercio. Getnet acredita en el momento solo en cuentas Santander.'
            ],
            note: 'Las comisiones de Getnet son máximos publicados: tu contrato puede tener una comisión menor. <a href="#calculadora">Usá la calculadora</a> para ver cuánto te queda con tu monto.'
        },
        {
            // Tasa (red de pago sin comisión propia: las cifras salen de Payway y Clover)
            q: '¿Cuánto cobra MODO de comisión a los comercios?',
            lead: 'MODO <strong>no cobra comisión propia</strong>: pagás la que cobra tu procesadora por los pagos con QR.',
            table: {
                head: ['Medio', fees.displayName(byId.bna.name), fees.displayName(byId.clover.name)],
                rows: [
                    ['QR con transferencias', capHtml('bna', bnaQR), capHtml('clover', cloverQR)],
                    ['QR con débito', capHtml('bna', bnaDebit), capHtml('clover', cloverDebit)],
                    ['QR con crédito en 1 pago', capHtml('bna', bnaCredit), capHtml('clover', cloverCredit)]
                ]
            },
            points: [
                'Por eso MODO no está en el ranking: buscá la comisión de tu procesadora.',
                'Si cobrás con otra procesadora, pagás la comisión de esa procesadora.'
            ],
            note: 'La tabla tiene las comisiones para comercios que no son monotributistas. Las de Payway son máximos publicados: tu contrato puede tener una comisión menor. Las comisiones de Clover son las de su página oficial; si cobrás con MODO por el QR de Fiserv, tu comisión puede ser distinta.',
            source: `<a href="${MODO_FEES_URL}" rel="noopener" target="_blank">Comisiones para aceptar MODO</a>`
        },
        {
            // Definición
            q: '¿Qué es un agregador de pagos y en qué se diferencia de un banco adquirente?',
            lead: 'Un agregador, como Mercado Pago o Ualá Bis, cobra tus ventas con su propia cuenta. Un banco adquirente, como Banco Provincia, las procesa a nombre de tu comercio.',
            table: {
                head: ['Aspecto', 'Agregador', 'Banco adquirente'],
                rows: [
                    ['Comisión', 'Más alta, la fija el agregador', 'Más baja, se negocia con tu comercio'],
                    ['Alta', 'Simple, desde el celular', 'Con cuenta y trámite en el banco'],
                    ['Acreditación', 'Suele ser en el momento', 'Suele tardar días hábiles']
                ]
            }
        },
        {
            // Cómo funciona
            q: '¿Cada cuánto se actualizan las comisiones en este sitio?',
            lead: '<strong>Todas las semanas</strong>, los domingos.',
            points: [
                'Un proceso automático revisa la página oficial de cada entidad y actualiza los datos si cambiaron.',
                'Cada entidad muestra su fecha de verificación y el enlace a la fuente.',
                'El <a href="https://github.com/jrusco/monitor-comisiones-bancarias" rel="noopener" target="_blank">código es abierto</a>.'
            ]
        },
        {
            // Decisión
            q: '¿Qué conviene más, cobrar con QR o con Point?',
            lead: 'Depende de cómo te pague tu cliente: <strong>el QR es más barato cuando paga con saldo en cuenta</strong>. Con tarjeta, el QR cuesta parecido al Point.',
            table: {
                head: ['Opción', 'Comisión'],
                rows: [
                    ['Mercado Pago, QR', rateHtml(mpQR)],
                    ['Mercado Pago, Point débito', rateHtml(mpDebit)],
                    ['Banco Provincia, QR con saldo en cuenta', rateHtml(baproQR)],
                    ['Banco Provincia, Clave DNI', rateHtml(baproDNI)]
                ]
            },
            points: [
                'Elegí QR si tus clientes pagan con billeteras o saldo en cuenta: no necesitás lector.',
                'Elegí Point si tus clientes pagan con tarjeta física y sin celular.'
            ],
            note: `La Clave DNI ${esc(fees.CLAVE_DNI_NOT_QR)}`
        }
    ].filter(Boolean);

    function answerHtml(item) {
        const parts = [`<p class="faq-lead">${embedProviderNames(item.lead)}</p>`];
        if (item.table) {
            const head = item.table.head.map((h) => faqHeadCell(h)).join('');
            const rows = item.table.rows.map(([th, ...cells]) => {
                const rowHead = String(th).includes('<') ? embedProviderNamesInFaqTable(th) : embedProviderNamesInFaqTable(esc(th));
                return `<tr><th scope="row">${rowHead}</th>${cells.map((c) => `<td>${embedProviderNamesInFaqTable(c)}</td>`).join('')}</tr>`;
            }).join('');
            const tableLabel = `Tabla: ${item.q}`;
            parts.push(`<div class="faq-table-scroll" tabindex="0" role="region" aria-label="${esc(tableLabel)}"><table class="faq-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`);
        }
        if (item.points) parts.push(`<ul class="faq-points">${item.points.map((p) => `<li>${embedProviderNames(p)}</li>`).join('')}</ul>`);
        const fine = [item.note, item.source].filter(Boolean).join(' ');
        if (fine) parts.push(`<p class="faq-note">${embedProviderNames(fine)}</p>`);
        return parts.join('');
    }

    // Plain-text answer for JSON-LD: same words as the visible FAQ body.
    function answerText(item) {
        // \s also matches U+00A0, so the one nbsp kept on purpose ("vence el 31/12/2026",
        // which keeps "el" off its own line) is set aside while the rest collapses.
        return stripTags(answerHtml(item)).replace(/(vence el)\u00a0/g, '$1\u0001').replace(/\s+/g, ' ').trim().replace(/\u0001/g, '\u00a0');
    }

    const faqHtml = faq.map((item, i) => `
            <details class="faq-item"${i === 0 ? ' open' : ''}>
                <summary><h3>${embedProviderNames(esc(item.q))}</h3></summary>
                <div class="faq-body">${answerHtml(item)}</div>
            </details>`).join('');


    const stripTags = (s) => s
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<\/(p|li|tr|td|th|div|ul|table|h[1-6])>/gi, '$& ')
        .replace(/<[^>]+>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');

    // ---------- JSON-LD ----------
    const summary = verificationSummary(entities);
    const monthLabel = formatMonth(summary.datetime || new Date().toISOString());

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebApplication',
                '@id': `${SITE}#app`,
                name: 'cobrocontarjeta.com.ar',
                description: 'Calculadora y comparador de comisiones por cobrar con tarjeta de débito, crédito y QR en Argentina.',
                url: SITE,
                applicationCategory: 'FinanceApplication',
                operatingSystem: 'All',
                inLanguage: 'es-AR',
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'ARS' },
                author: { '@type': 'Person', name: 'jrusco', url: 'https://github.com/jrusco' }
            },
            {
                '@type': 'Dataset',
                '@id': `${SITE}#datos`,
                name: 'Comisiones por cobro con tarjeta en Argentina',
                description: 'Comisiones públicas de Mercado Pago, Ualá Bis, Getnet, Naranja X, Banco Galicia, Clover, Payway y Banco Provincia por cobrar con débito, crédito y QR, verificadas semanalmente en las páginas oficiales de cada entidad.',
                url: SITE,
                inLanguage: 'es-AR',
                isAccessibleForFree: true,
                license: 'https://www.apache.org/licenses/LICENSE-2.0',
                creator: { '@type': 'Person', name: 'jrusco', url: 'https://github.com/jrusco' },
                dateModified: summary.datetime || undefined,
                spatialCoverage: { '@type': 'Country', name: 'Argentina' },
                distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE}data.json` }]
            },
            {
                '@type': 'ItemList',
                name: 'Procesadores de pago en Argentina',
                numberOfItems: entities.length,
                itemListElement: entities.map((entity, i) => ({
                    '@type': 'ListItem',
                    position: i + 1,
                    item: {
                        '@type': 'PaymentService',
                        name: fees.displayName(entity.name),
                        url: `${SITE}#entidad-${entity.id}`,
                        areaServed: { '@type': 'Country', name: 'Argentina' },
                        ...(entity.feeUrl ? { feesAndCommissionsSpecification: entity.feeUrl } : {})
                    }
                }))
            },
            {
                '@type': 'FAQPage',
                mainEntity: faq.map((item) => ({
                    '@type': 'Question',
                    name: item.q,
                    acceptedAnswer: { '@type': 'Answer', text: answerText(item) }
                }))
            }
        ]
    };

    // ---------- Fill the markers ----------
    function fill(name, content) {
        const re = new RegExp(`(<!-- build:${name} -->)[\\s\\S]*?(<!-- /build:${name} -->)`);
        if (!re.test(html)) throw new Error(`index.html is missing the build:${name} markers`);
        // Function replacer: content holds "$169"-style amounts that a string
        // replacement would read as capture groups.
        html = html.replace(re, (_, open, close) => `${open}${content}${close}`);
    }

    const staleCount = entities.filter((e) => isStale(e.lastUpdated, now)).length;
    const dateText = summary.datetime ? `<span class="updated-date">${esc(formatDate(summary.datetime))}</span>` : 'Sin fecha de verificación';
    const staleSuffix = staleCount
        ? `<span class="site-stale"><span class="site-stale-sep"> · </span>${staleCount} ${staleCount === 1 ? 'fuente sin verificar' : 'fuentes sin verificar'}</span>`
        : '';
    const updatedHtml = summary.datetime
        ? `<span class="updated-long">Verificado el </span><span class="updated-short" aria-hidden="true">Verif. </span>${dateText}${staleSuffix}`
        : 'Sin fecha de verificación';
    fill('updated', `<time id="globalLastUpdated" datetime="${esc(summary.datetime || '')}">${updatedHtml}</time>`);
    fill('results', resultsHtml);
    fill('title', esc(fees.resultsTitle('debito', fees.DEFAULT_AMOUNT, true)));
    fill('peek', esc(fees.winnerText(checked, 'debito', fees.DEFAULT_AMOUNT, true)));
    fill('table', tableHtml);
    fill('faq', faqHtml);
    const provinceOptions = fees.provinces(entities).map((name) =>
        `<option value="${esc(name)}"${name === fees.DEFAULT_PROVINCE ? ' selected' : ''}>${esc(fees.provinceLabel(name))}</option>`).join('');
    fill('provinces', provinceOptions || `<option selected>${esc(fees.DEFAULT_PROVINCE)}</option>`);
    function entityNameList(list) {
        const names = list.map((e) => fees.displayName(e.name));
        if (names.length < 2) return names.join('');
        return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
    }
    const entityList = entityNameList(entities);
    fill('home-answer', fees.homeCheapestAnswer(checked, {
        datetime: summary.datetime,
        siteStale: staleCount > 0,
    }));
    fill('lead', `Compará las comisiones oficiales de ${entities.length} formas de cobro, actualizadas a ${esc(monthLabel)}.`);
    fill(
        'comparacion-lead',
        'Comisiones publicadas por cada entidad; a cada una se le suma 21 % de IVA. Tu contrato puede tener otras condiciones.',
    );
    // The calculator reads this instead of fetching data.json, so it always
    // matches the prerendered HTML and has no network request to fail.
    fill('data', `<script type="application/json" id="datos">${scriptJson(entities)}</script>`);

    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(pageTitle(monthLabel))}</title>`);
    const imageAlt = `cobrocontarjeta.com.ar: ¿Cuánto te cobran por vender con tarjeta? Logos de ${entityList}.`;
    html = html.replace(/<meta property="og:site_name" content="[^"]*">/, '<meta property="og:site_name" content="cobrocontarjeta.com.ar">');
    html = html.replace(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="https://cobrocontarjeta.com.ar/og-image-v4.png">');
    html = html.replace(/<meta name="twitter:image" content="[^"]*">/, '<meta name="twitter:image" content="https://cobrocontarjeta.com.ar/og-image-v4.png">');
    html = html.replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(META_DESCRIPTION)}">`);
    html = html.replace(/<meta property="og:description" content="[^"]*">/, () => `<meta property="og:description" content="${esc(SOCIAL_DESCRIPTION)}">`);
    html = html.replace(/<meta name="twitter:description" content="[^"]*">/, () => `<meta name="twitter:description" content="${esc(SOCIAL_DESCRIPTION)}">`);
    // og:title and twitter:title stay as authored in index.html.
    html = html.replace(/<meta property="og:image:alt" content="[^"]*">/, () => `<meta property="og:image:alt" content="${esc(imageAlt)}">`);
    html = html.replace(/<meta name="twitter:image:alt" content="[^"]*">/, () => `<meta name="twitter:image:alt" content="${esc(imageAlt)}">`);
    html = html.replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
        () => `<script type="application/ld+json">\n${scriptJson(jsonLd, 2)}\n    </script>`
    );

    return { html, debitCount: fees.ranking(entities, 'debito').length, faqCount: faq.length, monthLabel };
}

module.exports = { build };

if (require.main === module) {
    const root = path.join(__dirname, '..');
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const htmlPath = path.join(root, 'index.html');
    const out = build(entities, fs.readFileSync(htmlPath, 'utf8'));
    fs.writeFileSync(htmlPath, out.html, 'utf8');
    console.log(`✓ index.html: ${out.debitCount} débito results, ${entities.length} providers, ${out.faqCount} FAQ entries, month "${out.monthLabel}"`);

    const sitemapPath = path.join(root, 'sitemap.xml');
    if (fs.existsSync(sitemapPath)) {
        const today = new Date().toISOString().split('T')[0];
        const sitemap = fs.readFileSync(sitemapPath, 'utf8').replace(/<lastmod>.*?<\/lastmod>/, `<lastmod>${today}</lastmod>`);
        fs.writeFileSync(sitemapPath, sitemap, 'utf8');
        console.log('✓ sitemap.xml lastmod', today);
    }
}
