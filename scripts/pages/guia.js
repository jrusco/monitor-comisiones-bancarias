'use strict';

// /guia/ stripped layout (#153 / #154): prose and tables inline; figures from data.json + fuentes.json.
const fs = require('fs');
const path = require('path');
const { renderGuideMarkdown, inlineMarkdown, headingId } = require('../render-guide-markdown');
const { formatDate } = require('../verification-date');
const guide = require('../build-guide');
const ui = require('../guide-components');
const fees = require('../fees/index.js');
const { pageUrl } = require('../site-urls');
const { siblingTopicLinks } = require('../site-nav');
const { drawerHtml, pageBandHtml } = require('../topic-page');

const esc = fees.escapeHtml;
const { md, pesos } = ui;
const { ars, pct, ratePercents, spanishRate, waitingCost, formatNumber, providers, profileRows, PROFILES } = guide;

const SEO_TITLE = 'Costos ocultos al cobrar con tarjeta: IVA, retenciones y cuotas (2026)';
const META_DESCRIPTION =
    'Conocé qué se suma a la comisión al cobrar con tarjeta y QR: IVA, impuesto al cheque, Ingresos Brutos, costo de la terminal y cuotas. Con fuentes oficiales.';
const H1 = 'Cuánto te cuesta de verdad cobrar con tarjeta y QR';
const DATE_PUBLISHED = '2026-12-20';
const SALE = 100000;
const ANSWER = 'Además de la comisión, te cuestan el IVA, esperar la plata, el abono de la terminal y algunas retenciones.';
const COMMERCE_NAMES = ['Kiosco', 'Almacén', 'Ferretería'];
const MONTHLY_ORDER = ['getnet', 'getnet13', 'payway', 'uala', 'mp10', 'mp', 'bapro'];

const RENDER_OPTS = { guia: true };

function guideMarkdown(root = path.join(__dirname, '..', '..')) {
    return fs.readFileSync(path.join(root, 'docs', 'guia-costos-reales-comercios.md'), 'utf8');
}

function guideMeta() {
    const { ctx } = guide.render();
    const iso = new Date(ctx.referenceTime).toISOString();
    const visible = formatDate(iso);
    return { dateModifiedIso: iso.slice(0, 10), dateModifiedVisible: visible, referenceIso: iso };
}

function pageMeta() {
    const meta = guideMeta();
    return {
        title: SEO_TITLE,
        description: META_DESCRIPTION,
        ogTitle: SEO_TITLE,
        ogDescription: META_DESCRIPTION,
        breadcrumbNames: ['Guía de costos ocultos'],
        ads: 'none',
        ogType: 'article',
        scripts: ['/scripts/guia-details.js'],
        extraJsonLd: [{
            '@type': 'Article',
            headline: H1,
            dateModified: meta.dateModifiedIso,
            datePublished: DATE_PUBLISHED,
            author: { '@type': 'Person', name: 'jrusco', url: 'https://github.com/jrusco' },
            inLanguage: 'es-AR',
            mainEntityOfPage: pageUrl('guia'),
        }],
        guideMeta: meta,
    };
}

function pctNbsp(ratio) {
    return pct(ratio).replace(' %', '\u00a0%');
}

function nbspPercents(html) {
    return html.replace(/ %/g, '\u00a0%').replace(/ \+/g, '\u00a0+');
}

function parseGuide(markdown) {
    const lines = markdown.replace(/^<!--[\s\S]*?-->\s*/, '').split('\n');
    const sections = [];
    const notes = new Map();
    let current = null;
    const intro = [];
    for (const line of lines) {
        if (/^# /.test(line)) continue;
        const h2 = line.match(/^##\s+(.+)$/);
        if (h2) {
            const numbered = h2[1].match(/^(\d+)\.\s+(.+)$/);
            current = numbered
                ? { num: Number(numbered[1]), id: headingId(line), title: numbered[2], lines: [] }
                : { num: null, id: headingId(line), title: h2[1], lines: [] };
            sections.push(current);
            continue;
        }
        const note = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
        if (note) {
            notes.set(note[1], nbspPercents(inlineMarkdown(note[2])));
            continue;
        }
        (current ? current.lines : intro).push(line);
    }
    const body = (s) => s.lines.join('\n').trim();
    return {
        intro: intro.join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
        notes,
        numbered: sections.filter((s) => s.num !== null).map((s) => ({ ...s, body: body(s) })),
    };
}

function withoutProfileTables(body) {
    const parts = body.split(/^(?=### )/m);
    return parts.filter((part) => {
        const heading = part.match(/^###\s+(?:\d+(?:\.\d+)+\s+)?(.+)$/m);
        return !(heading && COMMERCE_NAMES.includes(heading[1].trim()));
    }).join('');
}

function replaceSectionRefs(html) {
    const icydId = 'impuesto-sobre-los-creditos-y-debitos-impuesto-al-cheque';
    return html
        .replace(/\bver sección 4\b/gi, 'ver <a href="#4-costos-fijos-y-letra-chica">costos fijos y letra chica</a>')
        .replace(/\bver sección 3\b/gi, 'ver <a href="#3-cuanto-te-cuesta-esperar-la-plata">cuánto te cuesta esperar la plata</a>')
        .replace(/En los cálculos de la sección 7\b/gi, 'En los cálculos de <a href="#7-cuanto-pagas-por-mes-segun-tu-comercio">cuánto pagás por mes según tu comercio</a>')
        .replace(/la fórmula de la sección 3\b/gi, 'la fórmula de <a href="#3-cuanto-te-cuesta-esperar-la-plata">cuánto te cuesta esperar la plata</a>')
        .replace(/\(sección 5\.2\)/gi, `(<a href="#${icydId}">impuesto al cheque</a>)`)
        .replace(/\(sección 5\)/gi, '(<a href="#5-impuestos-y-retenciones">impuestos y retenciones</a>)');
}

function renderSectionBody(body, ctx, sectionNum) {
    const html = renderGuideMarkdown(body, { ...RENDER_OPTS, tableHtml: tableRenderers(ctx, sectionNum) }).bodyHtml;
    return nbspPercents(replaceSectionRefs(html));
}

function firstPercent(text) {
    const m = String(text).match(/(\d+(?:[.,]\d+)?)\s*%/);
    if (!m) throw new Error(`no percentage in "${text}"`);
    return m[1].replace('.', ',');
}

function percentRange(text) {
    const found = [...String(text).matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => m[1]);
    if (found.length < 2) throw new Error(`no percentage range in "${text}"`);
    return found.slice(0, 2);
}

const asNumber = (text) => parseFloat(String(text).replace(',', '.'));

function rateExtremes(ctx, word) {
    const test = new RegExp(`^(.*- )?${word}`);
    const rates = [];
    for (const entity of ctx.data) {
        for (const fee of entity.fees) {
            if (!test.test(fee.concept)) continue;
            for (const m of fee.rate.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)) rates.push(m[1].replace('.', ','));
        }
    }
    if (!rates.length) throw new Error(`data.json has no ${word} rates`);
    const sorted = [...rates].sort((a, b) => asNumber(a) - asNumber(b));
    return { min: sorted[0], max: sorted[sorted.length - 1] };
}

function mpFee(ctx, term) {
    const f = ctx.fee('mercadopago', 'Point - Crédito', term);
    return { text: spanishRate(f.rate), ratio: ratePercents(f.rate)[0] };
}

function exampleAmounts(ctx) {
    const iva = ctx.num('iva_general');
    const inflation = ctx.num('indec_ipc');
    const build = (term, days) => {
        const rate = mpFee(ctx, term);
        const commission = Math.round(SALE * rate.ratio);
        const vat = Math.round(commission * iva);
        const wait = days ? Math.round(waitingCost(SALE, days, inflation)) : 0;
        return { rate, commission, vat, wait, keep: SALE - commission - vat, keepToday: SALE - commission - vat - wait };
    };
    return { now: build('En el momento', 0), later: build('10 días', 10) };
}

// Total cost of each option, stacked by part. The larger total fills the track, so the
// difference shows. Screen readers get the totals here and the parts in the table below.
function exampleChart({ now, later }, vatText) {
    const total = (o) => o.commission + o.vat + o.wait;
    const max = Math.max(total(now), total(later));
    const width = (n) => `${Number(((n / max) * 100).toFixed(2))}%`;
    const parts = [['fee', 'commission'], ['vat', 'vat'], ['wait', 'wait']];
    // The hatch is an attribute, not CSS: "#rayado" has to resolve against this page.
    const fill = (cls) => (cls === 'wait' ? ' fill="url(#rayado)"' : '');
    const bar = (o) => {
        let start = 0;
        return parts.filter(([, key]) => o[key] > 0).map(([cls, key]) => {
            const x = width(start);
            const gap = start ? `<rect class="g-cost-gap" x="${x}" width="2" height="100%"/>` : '';
            start += o[key];
            return `<rect class="g-cost-${cls}" x="${x}" width="${width(o[key])}" height="100%"${fill(cls)}/>${gap}`;
        }).join('');
    };
    const row = (label, o) => `<li class="g-cost-row"><span>${label}</span> <svg class="g-cost-track" width="100%" height="14" aria-hidden="true" focusable="false">${bar(o)}</svg> <span class="g-cost-val num">${pesos(total(o), '−')}</span></li>`;
    const legend = (cls, label) => `<li><svg width="14" height="14" aria-hidden="true" focusable="false"><rect class="g-cost-${cls}" width="100%" height="100%"${fill(cls)}/></svg>${label}</li>`;
    const saved = total(now) - total(later);
    const note = saved === 0
        ? 'El costo total es el mismo si esperás 10 días, en pesos de hoy.'
        : `<strong class="num">${pesos(Math.abs(saved))}</strong> ${saved > 0 ? 'menos' : 'más'} de costo total si esperás 10 días, en pesos de hoy.`;
    return `<figure class="g-cost">
<figcaption>Costo total de cobrar ${pesos(SALE)}</figcaption>
<svg class="g-cost-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><pattern id="rayado" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="g-cost-gap" width="5" height="5"/><rect class="g-cost-line" width="2.5" height="5"/></pattern></defs></svg>
<ul class="g-cost-rows">
${row('En el momento', now)}
${row('A 10 días', later)}
</ul>
<ul class="g-cost-key" aria-hidden="true">${legend('fee', 'Comisión')}${legend('vat', `IVA ${vatText}`)}${now.wait || later.wait ? legend('wait', 'Costo de esperar') : ''}</ul>
<p class="g-cost-note">${note}</p>
</figure>`;
}

function exampleSection(ctx) {
    const { now, later } = exampleAmounts(ctx);
    const vatText = `${formatNumber(ctx.num('iva_general') * 100, 0)} %`;
    const cheque = firstPercent(ctx.src('icyd_alicuota').valor);
    const [ibLow, ibHigh] = percentRange(ctx.src('arba_billeteras').valor);
    const amount = (n, deducted) => (deducted && n ? `<span class="g-fee">${pesos(n, '−')}</span>` : n ? pesos(n, '−') : '$0');
    // `deducted`: taken out of the deposit, so it is in the fee colour. The waiting cost is not.
    const row = (label, fn, nowAmt, laterAmt, subNow, subLater, deducted) => `<tr><th scope="row">${label}${fn}</th><td class="num">${amount(nowAmt, deducted)}${subNow}</td><td class="num">${amount(laterAmt, deducted)}${subLater}</td></tr>`;
    const body = `<section class="g-sec" aria-labelledby="ejemplo">
<h2 class="section-title" id="ejemplo">Adónde va una venta de ${pesos(SALE)} con crédito</h2>
<p>Mercado Pago Point en la Provincia de Buenos Aires, si sos monotributista.</p>
<dl class="g-keep">
<div><dt>Cobrás en el momento</dt><dd>Te quedan <strong>${pesos(now.keep)}</strong></dd></div>
<div><dt>Cobrás a 10 días</dt><dd>Te quedan <strong>${pesos(later.keep)}</strong></dd></div>
</dl>
${exampleChart({ now, later }, vatText)}
<table class="faq-table g-example-table">
<caption class="sr-only">De dónde sale cada número</caption>
<colgroup><col><col class="num"><col class="num"></colgroup>
<thead><tr><th scope="col">De ${pesos(SALE)}</th><th scope="col" class="num">En el momento</th><th scope="col" class="num">A 10 días</th></tr></thead>
<tbody>
${row(`Comisión`, md('[^dj-mercadopago]'), now.commission, later.commission,
    `<span class="g-sub">${nbspPercents(esc(rateText(now.rate.text)))}</span>`,
    `<span class="g-sub">${nbspPercents(esc(rateText(later.rate.text)))}</span>`, true)}
${row(`IVA de la comisión, ${vatText}`, md('[^iva_general]'), now.vat, later.vat, '', '', true)}
${row('Costo de esperar (en pesos de hoy, no se descuenta del depósito)', later.wait ? md('[^indec_ipc]') : '', now.wait, later.wait, '', '', false)}
</tbody></table>
<p>Si esperás 10 días, cobrás ${pesos(later.keep - now.keep)} más: te depositan ${pesos(later.keep)} en vez de ${pesos(now.keep)}. Descontado lo que pierde la plata por esperar, equivalen a ${pesos(later.keepToday)} de hoy: ${pesos(later.keepToday - now.keepToday)} más en pesos de hoy. Si sos responsable inscripto, el IVA de la comisión lo recuperás: lo descontás del IVA que le pagás a ARCA${md('[^monotributo_iva]')}.</p>
<p>Después pueden descontarte dos cosas más:</p>
<ul class="guide-list">
<li>${md(`**Impuesto al cheque, ${cheque}\u00a0%.** Si la plata entra en una cuenta bancaria: ${pesos(SALE * asNumber(cheque) / 100)} de ${pesos(SALE)}[^icyd_alicuota].`)}</li>
<li>${md(`**Retención de Ingresos Brutos, de ${ibLow}\u00a0% a ${ibHigh}\u00a0%.** En la Provincia de Buenos Aires, sobre lo que entra a una billetera. El porcentaje te lo asigna ARBA, la agencia de impuestos de la provincia: de ${pesos(SALE * asNumber(ibLow) / 100)} a ${pesos(SALE * asNumber(ibHigh) / 100)} de ${pesos(SALE)}[^arba_billeteras].`)}</li>
</ul></section>`;
    return body;
}

function rateText(text) {
    return `${text.replace(/ %/g, '\u00a0%').replace(/ \+/g, '\u00a0+')}`;
}

function providerName(provider) {
    return provider.name.split(/ vía |,/)[0].trim();
}

function monthlyRowData(ctx, profileKey, monotributista) {
    const { list } = providers(ctx);
    const byKey = new Map(list.map((p) => [p.key, p]));
    const inflation = ctx.num('indec_ipc');
    const iva = ctx.num('iva_general');
    const profile = PROFILES.find((p) => p.key === profileKey);
    const rows = MONTHLY_ORDER.map((key) => {
        const p = byKey.get(key);
        const c = guide.monthlyCost(p, profile, monotributista, iva, inflation);
        return { p, c, partial: Boolean(p.fixedUnknown) };
    });
    const complete = rows.filter((r) => !r.partial);
    const minTotal = complete.length ? Math.min(...complete.map((r) => r.c.total)) : Infinity;
    return { rows, minTotal, profile };
}

function monthCell(row, minTotal) {
    const { p, c, partial } = row;
    const totalText = partial ? `${ars(c.total)} + terminal` : ars(c.total);
    const bold = !partial && c.total === minTotal;
    const fixedSub = (!partial && c.fixed > 0) ? `<span class="g-sub">Costo fijo ${ars(c.fixed)}</span>` : '';
    const amt = bold ? `<strong>${esc(totalText)}</strong>` : esc(totalText);
    return `<td class="num"><span class="g-amt">${amt}</span><span class="g-sub">${pctNbsp(c.share)}</span><span class="g-sub">Comisión ${ars(c.fees)}</span>${fixedSub}</td>`;
}

function monthlyTable(ctx) {
    let html = `<table class="faq-table g-month">
<caption>Total por mes, porcentaje de las ventas con tarjeta y comisión. En negrita, la opción más barata con todos los costos publicados.</caption>
<colgroup><col><col class="num"><col class="num"></colgroup>
<thead><tr><th scope="col">Forma de cobro</th><th scope="col" class="num">Monotributista</th><th scope="col" class="num">Responsable inscripto</th></tr></thead>`;
    for (const profileKey of ['kiosco', 'almacen', 'ferreteria']) {
        const mono = monthlyRowData(ctx, profileKey, true);
        const ri = monthlyRowData(ctx, profileKey, false);
        const sales = mono.profile.sales;
        const name = mono.profile.name;
        html += `<tbody><tr class="g-group"><th scope="colgroup" colspan="3">${esc(name)}, ${ars(sales)} por mes con tarjeta</th></tr>`;
        for (let i = 0; i < MONTHLY_ORDER.length; i += 1) {
            const m = mono.rows[i];
            const r = ri.rows[i];
            const waitNote = m.c.waiting ? `<span class="g-sub">Costo de esperar ${ars(m.c.waiting)}.</span>` : '';
            const extra = m.partial ? `<span class="g-sub">Falta sumar la terminal: Banco Provincia no publica su costo.</span>` : '';
            html += `<tr><th scope="row">${esc(m.p.name)}${waitNote}${extra}</th>${monthCell(m, mono.minTotal)}${monthCell(r, ri.minTotal)}</tr>`;
        }
        html += '</tbody>';
    }
    return html + '</table>';
}

function sectionBlock(id, title, innerHtml) {
    return `<section class="g-sec" aria-labelledby="${esc(id)}"><h2 class="section-title" id="${esc(id)}">${esc(title)}</h2>${innerHtml}</section>`;
}

const cell = (html, num = false) => ({ html, num });

function tableRenderers(ctx, sectionNum) {
    const renderers = {
        2: (t) => {
            const dates = new Set(t.rows.map((r) => r[4]));
            const sameDate = dates.size === 1;
            const groups = [];
            for (const r of t.rows) {
                if (!groups.length || groups[groups.length - 1].key !== r[0]) {
                    groups.push({ key: r[0], nameHtml: t.inline(r[0]), rows: [] });
                }
                groups[groups.length - 1].rows.push({
                    labelHtml: t.inline(r[1]),
                    subHtml: t.inline(r[2]) + (sameDate ? '' : `, verificada el ${esc(r[4])}`),
                    valueHtml: t.inline(r[3]),
                });
            }
            ctx.feeRowCount = t.rows.length;
            const caption = sameDate ? `Verificadas el ${esc([...dates][0])}.` : 'Cada fila lleva su fecha de verificación.';
            const body = groups.map((g) => {
                const rows = g.rows.map((r) => `<tr><th scope="row">${r.labelHtml}${r.subHtml ? `<span class="g-sub">${r.subHtml}</span>` : ''}</th><td class="num">${r.valueHtml}</td></tr>`).join('');
                return `<tbody><tr class="g-group"><th scope="colgroup" colspan="2">${g.nameHtml}</th></tr>${rows}</tbody>`;
            }).join('');
            return `<table class="faq-table g-fees"><caption>${caption}</caption><colgroup><col><col class="num"></colgroup><thead><tr><th scope="col">Forma de cobro y plazo de acreditación</th><th scope="col" class="num">Comisión</th></tr></thead>${body}</table>`;
        },
        4: (t) => {
            const rows = t.rows.map((r) => `<tr><th scope="row">${t.inline(r[0])}</th><td class="num">${t.inline(r[1])}${(/^[—-]$/.test(r[2]) ? '' : `<span class="g-sub">Con IVA, si sos monotributista: ${t.inline(r[2])}</span>`)}</td></tr>`).join('');
            return `<table class="faq-table"><caption>Costo mensual de la terminal</caption><colgroup><col><col class="num"></colgroup><thead><tr><th scope="col">Proveedor</th><th scope="col" class="num">Costo mensual</th></tr></thead><tbody>${rows}</tbody></table>`;
        },
        6: (t) => {
            if (t.index === 0) {
                const rows = t.rows.map((r) => {
                    const m = r[1].match(/^(.*?)\s*\(monotributista\)\s*·\s*(.*?)\s*\(responsable inscripto\)$/);
                    if (!m) throw new Error(`guia: cuotas row has an unexpected shape: ${r[1]}`);
                    const mono = m[1].replace(/ %/g, '\u00a0%');
                    const ri = m[2].replace(/ %/g, '\u00a0%');
                    return `<tr><th scope="row">${t.inline(r[0])}</th><td class="num">${t.inline(mono)}</td><td class="num">${t.inline(ri)}</td></tr>`;
                }).join('');
                return `<table class="faq-table"><caption>Costo total al vendedor en 3 cuotas sin interés</caption><colgroup><col><col class="num"><col class="num"></colgroup><thead><tr><th scope="col">Proveedor</th><th scope="col" class="num">Monotributista</th><th scope="col" class="num">Responsable inscripto</th></tr></thead><tbody>${rows}</tbody></table>`;
            }
            const rows = t.rows.map((r) => `<tr><th scope="row">${t.inline(r[0])}</th><td class="num">${t.inline(r[1].replace(/ %/g, '\u00a0%'))}</td><td class="num">${t.inline(r[2].replace(/ %/g, '\u00a0%'))}</td></tr>`).join('');
            return `<table class="faq-table"><caption>Coeficientes publicados y lo que perdés si no los aplicás</caption><colgroup><col><col class="num"><col class="num"></colgroup><thead><tr><th scope="col">Plan</th><th scope="col" class="num">Coeficiente</th><th scope="col" class="num">Lo que perdés si cobrás precio de contado</th></tr></thead><tbody>${rows}</tbody></table>`;
        },
        7: (t) => {
            const rows = t.rows.map((r) => `<tr><th scope="row">${t.inline(r[0])}<span class="g-sub">${t.inline(r[1])} por mes con tarjeta</span></th><td class="num">${t.inline(r[2])}</td><td class="num">${t.inline(r[3])}</td></tr>`).join('');
            return `<table class="faq-table"><caption>Ventas con tarjeta que suponemos por mes</caption><colgroup><col><col class="num"><col class="num"></colgroup><thead><tr><th scope="col">Comercio</th><th scope="col" class="num">Débito</th><th scope="col" class="num">Crédito en 1 pago</th></tr></thead><tbody>${rows}</tbody></table>`;
        },
    };
    const render = renderers[sectionNum];
    return render ? (t) => render(t) : undefined;
}

function indexNav(sections) {
    const items = sections.map((s) => `<li><a href="#${esc(s.id)}">${esc(s.title)}</a></li>`).join('');
    return `<nav class="g-sec" aria-labelledby="indice"><h2 class="section-title" id="indice">En esta guía</h2><ul class="g-jump">${items}<li><a href="#fuentes">Fuentes</a></li></ul></nav>`;
}

function rankedRows(ctx, profile, monotributista) {
    const rows = profileRows(ctx, profile.key, monotributista);
    const complete = rows.filter(({ p }) => !p.fixedUnknown);
    const partial = rows.filter(({ p }) => p.fixedUnknown);
    return [...complete, ...partial].map(({ p, c }) => ({
        row: {
            name: p.name,
            totalText: p.fixedUnknown ? `${ars(c.total)} + terminal` : ars(c.total),
            noteText: p.fixedUnknown ? `Falta sumar la terminal: ${providerName(p)} no publica su costo.` : '',
        },
        share: c.share,
        partial: Boolean(p.fixedUnknown),
        provider: providerName(p),
        name: p.name,
    }));
}

function missingTerminalClause(rows) {
    const names = [...new Set(rows.filter((r) => r.partial).map((r) => r.provider))];
    return names.length ? `, sin contar la terminal de ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]}` : '';
}

function exampleReceipts(ctx) {
    const { now, later } = exampleAmounts(ctx);
    return {
        now: { keep: now.keep, html: '' },
        later: { keep: later.keep, html: '' },
    };
}

function renderTakeaway(markdown) {
    const html = renderGuideMarkdown(markdown, RENDER_OPTS).bodyHtml;
    return replaceSectionRefs(nbspPercents(html))
        .replace(/<p>/g, '<p class="g-takeaway">')
        .replace(/<ul class="guide-list">/g, '<ul class="guide-list g-takeaways">');
}

function sectionTakeaway(section, ctx) {
    switch (section.num) {
        case 1: {
            const now = mpFee(ctx, 'En el momento').text;
            const later = mpFee(ctx, '10 días').text;
            const getnet = ars(ctx.num('getnet_terminal'));
            return [
                '- **No hay un tope legal de comisión.** Cada procesador y agregador publica su propia comisión.',
                '- **Si sos monotributista, la comisión de débito con Payway y Clover es 0 %.** Pagás la conectividad de la terminal.',
                `- **Cobrar en el momento tiene precio.** Mercado Pago Point cobra ${now} contra ${later} a 10 días.`,
                '- **El IVA de la comisión es costo si sos monotributista.** Un responsable inscripto lo recupera como crédito fiscal.',
                `- **La terminal «gratis» dura 12 meses.** Getnet cobra ${getnet} + IVA por mes desde el mes 13.`,
            ].join('\n');
        }
        case 2: {
            const debit = rateExtremes(ctx, 'Débito');
            const credit = rateExtremes(ctx, 'Crédito');
            return `Cobrar con tarjeta cuesta de ${debit.min} % + IVA a ${debit.max} % + IVA en débito, y de ${credit.min} % + IVA a ${credit.max} % + IVA en crédito.`;
        }
        case 3: {
            const inflation = ctx.num('indec_ipc');
            return `Esperar 10 días una venta de ${pesos(SALE)} te cuesta ${pesos(waitingCost(SALE, 10, inflation))} (${pct(waitingCost(1, 10, inflation))}).`;
        }
        case 4: {
            const payway = ars(ctx.num('payway_conectividad'));
            const getnet = ars(ctx.num('getnet_terminal'));
            return `La terminal cuesta de ${payway} + IVA a ${getnet} + IVA por mes. Mercado Pago y Ualá no cobran abono.`;
        }
        case 5: {
            const iva = firstPercent(ctx.src('iva_general').valor);
            const cheque = firstPercent(ctx.src('icyd_alicuota').valor);
            return `Además de la comisión, pagás IVA del ${iva} %, impuesto al cheque de ${cheque} % e Ingresos Brutos.`;
        }
        case 6: {
            const totals = guide.cuotasTotals(ctx).map((r) => r.mono).sort((a, b) => a - b);
            if (!totals.length) throw new Error('guia: no 3-installment totals in data.json');
            return `En 3 cuotas sin interés, el costo total al vendedor va de ${pct(totals[0])} a ${pct(totals[totals.length - 1])} si sos monotributista.`;
        }
        case 7: {
            const kiosco = monthlyRowData(ctx, 'kiosco', true);
            return `Un kiosco con ${ars(kiosco.profile.sales)} en ventas con tarjeta paga al menos ${ars(kiosco.minTotal)} por mes.`;
        }
        case 8: {
            const count = (section.body.match(/^-\s+/gm) || []).length;
            return `No usamos ${count} afirmaciones que circulan sin una fuente primaria.`;
        }
        default:
            throw new Error(`guia: no takeaway for section ${section.num}`);
    }
}

function renderBody(context, root = path.join(__dirname, '..', '..')) {
    const meta = context.guideMeta || guideMeta();
    const { markdown, ctx } = guide.render();
    const parsed = parseGuide(markdown);
    const byNum = (n) => {
        const found = parsed.numbered.find((s) => s.num === n);
        if (!found) throw new Error(`guia: the guide has no section ${n}`);
        return found;
    };

    const tocSections = parsed.numbered.map((s) => ({ id: s.id, title: s.title }));
    const parts = [
        '<article class="guide-page g-strip">',
        `<p class="guide-meta">Datos al <time datetime="${esc(meta.dateModifiedIso)}">${esc(meta.dateModifiedVisible)}</time>. Esta guía no es asesoramiento impositivo. Para tu caso concreto, consultá con tu contador.</p>`,
        exampleSection(ctx),
        indexNav(tocSections),
    ];

    for (const section of parsed.numbered) {
        const takeaway = renderTakeaway(sectionTakeaway(section, ctx));
        if (section.num === 1) {
            const legal = renderSectionBody(section.body, ctx, section.num);
            parts.push(sectionBlock(section.id, section.title,
                takeaway + drawerHtml({ summary: 'Ver el detalle y las fuentes de estos puntos', bodyHtml: legal })));
            continue;
        }
        if (section.num === 7) {
            const tail = renderSectionBody(withoutProfileTables(section.body), ctx, section.num);
            const body = '<p>Esto pagás por mes con cada forma de cobro, según tu comercio y tu situación ante ARCA. Para calcular tu caso, usá <a href="/">la calculadora</a>.</p>'
                + monthlyTable(ctx)
                + tail;
            parts.push(sectionBlock(section.id, section.title,
                takeaway + drawerHtml({ summary: 'Ver el costo por mes según tipo de comercio', bodyHtml: body })));
            continue;
        }
        const body = renderSectionBody(section.body, ctx, section.num);
        if (section.num === 2 && typeof ctx.feeRowCount !== 'number') {
            throw new Error('guia: section 2 fee table did not report its row count');
        }
        const summaries = {
            2: () => `Ver las comisiones publicadas por proveedor (${ctx.feeRowCount} filas)`,
            3: () => 'Ver cómo se calcula el costo de esperar',
            4: () => 'Ver costos mensuales de terminal y letra chica',
            5: () => 'Ver los 4 impuestos y retenciones',
            6: () => 'Ver los costos de cuotas de cada proveedor',
            8: () => `Ver las ${(section.body.match(/^-\s+/gm) || []).length} afirmaciones que no pudimos verificar`,
        };
        parts.push(sectionBlock(section.id, section.title,
            takeaway + drawerHtml({ summary: summaries[section.num](), bodyHtml: body })));
    }

    const methodology = parsed.intro.find((p) => /nota al pie/.test(p));
    if (!methodology) throw new Error('guia: the guide intro lost its footnote paragraph');
    parts.push(
        '<p class="topic-cta"><a href="/#calculadora">Calculá cuánto te queda de una venta</a></p>',
        `<section class="g-sec" aria-labelledby="fuentes"><h2 class="section-title" id="fuentes">Fuentes</h2><p>${md(methodology)}</p>`
        + `<details class="faq-item g-notes" id="notas"><summary>Ver las ${ui.FOOTNOTE_COUNT_SLOT} notas con su fuente y fecha</summary><ol class="guide-footnotes">${ui.FOOTNOTES_SLOT}</ol></details></section>`,
    );
    const siblings = siblingTopicLinks('guia');
    parts.push(`<section class="topic-siblings" aria-labelledby="guia-siblings"><h2 class="section-title" id="guia-siblings">Otras comisiones por tema</h2><ul class="topic-links">${siblings.map((l) => `<li><a href="${esc(l.href)}">${esc(l.label)}</a></li>`).join('')}</ul></section>`);
    parts.push('</article>');

    const band = pageBandHtml({ breadcrumbLabel: 'Guía de costos', h1: H1, subtitleHtml: esc(ANSWER), subtitleClass: 'g-answer' });
    const numbered = ui.numberFootnotes(`${band}\n        <div class="wrap">\n${parts.join('\n')}\n        </div>`, parsed.notes);
    if (numbered.unused.length) {
        throw new Error(`guia: sources with no citation in the page: ${numbered.unused.join(', ')}`);
    }
    return numbered.html.trimEnd();
}

module.exports = {
    pageMeta,
    renderBody,
    SEO_TITLE,
    META_DESCRIPTION,
    H1,
    guideMeta,
    guideMarkdown,
    parseGuide,
    rankedRows,
    missingTerminalClause,
    providerName,
    exampleReceipts,
    rateExtremes,
    exampleAmounts,
};