'use strict';

// /guia/ in the drawer layout (#153). The prose and tables come from
// docs/guia-costos-reales-comercios.md; every figure in the new copy (the answer
// receipts, takeaways, ranked bars) is computed from data.json and docs/guia-costos/fuentes.json
// through scripts/build-guide.js, so a rate change reaches the page without a copy edit.
const fs = require('fs');
const path = require('path');
const { renderGuideMarkdown, inlineMarkdown, headingId } = require('../render-guide-markdown');
const { formatDate } = require('../verification-date');
const guide = require('../build-guide');
const ui = require('../guide-components');
const fees = require('../fees/index.js');
const { pageUrl } = require('../site-urls');
const { siblingTopicLinks } = require('../site-nav');

const esc = fees.escapeHtml;
const { md } = ui;
const { ars, pct, ratePercents, spanishRate, waitingCost, formatNumber } = guide;

const SEO_TITLE = 'Costos ocultos al cobrar con tarjeta: IVA, retenciones y cuotas (2026)';
const META_DESCRIPTION =
    'Conocé qué se suma a la comisión al cobrar con tarjeta y QR: IVA, impuesto al cheque, Ingresos Brutos, costo de la terminal y cuotas. Con fuentes oficiales.';
const H1 = 'Cuánto te cuesta de verdad cobrar con tarjeta y QR';
const DATE_PUBLISHED = '2026-12-20';
const SALE = 100000;
const ANSWER = 'Además de la comisión, cobrar con tarjeta o QR te cuesta el IVA de la comisión, esperar la plata, el abono de la terminal y algunas retenciones.';

const COMMERCES = { kiosco: 'Kiosco', almacen: 'Almacén', ferreteria: 'Ferretería' };
const SITUATIONS = [
    { key: 'mono', label: 'Monotributista', monotributista: true },
    { key: 'ri', label: 'Responsable inscripto', monotributista: false },
];
const SWITCHER_GROUPS = [
    { name: 'sit', legend: 'Tu situación ante ARCA', options: SITUATIONS.map((s) => ({ key: s.key, label: s.label })) },
    { name: 'com', legend: 'Tu comercio', options: Object.entries(COMMERCES).map(([key, label]) => ({ key, label })) },
];
const NUMBER_WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];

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

// ---------------------------------------------------------------- markdown -> parts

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
            notes.set(note[1], inlineMarkdown(note[2]));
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

// Drops the "### 7.x Kiosco / Almacén / Ferretería" subsections: the ranked bars replace their tables.
function withoutProfileTables(body) {
    const parts = body.split(/^(?=### )/m);
    const names = Object.values(COMMERCES);
    return parts.filter((part) => {
        const heading = part.match(/^###\s+(?:\d+(?:\.\d+)+\s+)?(.+)$/m);
        return !(heading && names.includes(heading[1].trim()));
    }).join('');
}

// ---------------------------------------------------------------- figures from data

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

// Lowest and highest published rate over fees whose concept starts with (or follows "- ") the word.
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

function monthPhrase(ctx) {
    const m = ctx.src('indec_ipc').valor.match(/\(([^)]+)\)/);
    if (!m) throw new Error('fuentes.json indec_ipc has no "(mes de año)" in valor');
    return m[1];
}

function mpFee(ctx, term) {
    const f = ctx.fee('mercadopago', 'Point - Crédito', term);
    return { text: spanishRate(f.rate), ratio: ratePercents(f.rate)[0] };
}

// The two receipts. Every amount is a whole peso and the lines add up to the sale.
function exampleReceipts(ctx) {
    const iva = ctx.num('iva_general');
    const inflation = ctx.num('indec_ipc');
    const build = (titleHtml, term, days) => {
        const rate = mpFee(ctx, term);
        const commission = Math.round(SALE * rate.ratio);
        const vat = Math.round(commission * iva);
        const wait = days ? Math.round(waitingCost(SALE, days, inflation)) : 0;
        return ui.receipt({
            titleHtml,
            sale: SALE,
            items: [
                { name: 'comisión', cls: 'fee', labelHtml: md(`Comisión ${rate.text}[^dj-mercadopago]`), amount: commission },
                { name: 'IVA', cls: 'iva', labelHtml: md(`IVA de la comisión, ${formatNumber(iva * 100, 0)} %[^iva_general]`), amount: vat },
                { name: 'costo de esperar', cls: 'wait', labelHtml: md(`Costo de esperar${wait ? '[^indec_ipc]' : ''}`), amount: wait },
            ],
        });
    };
    return { now: build('Cobrás en el momento', 'En el momento', 0), later: build('Cobrás a 10 días', '10 días', 10) };
}

function exampleSection(ctx) {
    const { now, later } = exampleReceipts(ctx);
    const cheque = firstPercent(ctx.src('icyd_alicuota').valor);
    const [ibLow, ibHigh] = percentRange(ctx.src('arba_billeteras').valor);
    const bodyHtml = `<div class="g-example-grid">${now.html}${later.html}</div>`
        + `<p class="g-example-diff">Si esperás 10 días, te quedan ${ui.pesos(later.keep - now.keep)} más.</p>`
        + `<p class="g-example-note">${md('Si sos responsable inscripto, el IVA de la comisión lo recuperás: lo descontás del IVA que le pagás a ARCA[^monotributo_iva].')}</p>`
        + '<h3 class="g-h3" id="despues">Lo que se puede descontar después</h3>'
        + '<ul class="g-after">'
        + `<li>${md(`**Impuesto al cheque, ${cheque} %.** Si la plata entra en una cuenta bancaria: ${ui.pesos(SALE * asNumber(cheque) / 100)} de ${ui.pesos(SALE)}[^icyd_alicuota].`)}</li>`
        + `<li>${md(`**Retención de Ingresos Brutos, de ${ibLow} % a ${ibHigh} %.** En la Provincia de Buenos Aires, sobre lo que entra a una billetera. El porcentaje te lo asigna ARBA, la agencia de impuestos de la provincia: de ${ui.pesos(SALE * asNumber(ibLow) / 100)} a ${ui.pesos(SALE * asNumber(ibHigh) / 100)} de ${ui.pesos(SALE)}[^arba_billeteras].`)}</li>`
        + '</ul>';
    return ui.section({
        id: 'ejemplo',
        title: `Adónde va una venta de ${ui.pesos(SALE)} con crédito`,
        leadHtml: 'Mercado Pago Point en la Provincia de Buenos Aires, si sos monotributista.',
        bodyHtml,
        className: 'g-example',
    });
}

// ---------------------------------------------------------------- Lo esencial

function essentialsSection(ctx, section) {
    const bullets = section.body.split('\n').filter((l) => /^-\s+/.test(l)).map((l) => l.replace(/^-\s+/, ''));
    const mpNow = mpFee(ctx, 'En el momento');
    const mpLater = mpFee(ctx, '10 días');
    const terminal = ui.pesos(ctx.num('getnet_terminal'));
    const short = [
        'Desde diciembre de 2023 la ley no fija un máximo: cada empresa de cobro pone y publica su comisión. El 0,8 % en débito y el 1,8 % en crédito que circulan como topes no salen de la ley vigente.[^dnu70]',
        'Payway no te cobra comisión en débito si sos monotributista. La conectividad de la terminal la pagás igual.[^payway_monotributo_debito]',
        `En Mercado Pago Point, el crédito en el momento cuesta ${mpNow.text} y a 10 días, ${mpLater.text}.[^dj-mercadopago]`,
        'Un responsable inscripto lo descuenta del IVA que le paga a ARCA. Un monotributista, no.[^monotributo_iva]',
        `Getnet bonifica la terminal 12 meses y desde el mes 13 cobra ${terminal} + IVA por mes.[^getnet_terminal]`,
    ];
    if (bullets.length !== short.length) {
        throw new Error(`guia: "Lo esencial" has ${bullets.length} bullets but the page has copy for ${short.length}`);
    }
    const items = bullets.map((bullet, i) => {
        const heading = bullet.match(/^\*\*(.+?)\*\*/);
        if (!heading) throw new Error(`guia: "Lo esencial" bullet ${i + 1} has no bold heading`);
        return `<li><h3 class="g-ess-h">${md(heading[1])}</h3><p>${md(short[i])}</p></li>`;
    }).join('');
    const full = renderGuideMarkdown(section.body, {}).bodyHtml;
    const bodyHtml = `<ul class="g-ess">${items}</ul>`
        + ui.drawer({ summary: 'Leer lo esencial completo, con todas las fuentes', bodyHtml: full });
    return ui.section({ id: section.id, title: section.title, bodyHtml });
}

// ---------------------------------------------------------------- monthly ranked bars

// "Banco Provincia vía Fiserv, sin terminal" -> "Banco Provincia".
function providerName(provider) {
    return provider.name.split(/ vía |,/)[0].trim();
}

function joinNames(names) {
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0];
}

// The clause that says whose terminal cost is missing, or nothing when every total is complete.
function missingTerminalClause(rows) {
    const names = [...new Set(rows.filter((r) => r.partial).map((r) => r.provider))];
    return names.length ? `, sin contar la terminal de ${joinNames(names)}` : '';
}

// Ranked low to high by monthly total. A row whose total leaves out a cost the
// provider does not publish goes last and is never the cheapest.
function rankedRows(ctx, profile, monotributista) {
    const rows = guide.profileRows(ctx, profile.key, monotributista);
    const complete = rows.filter(({ p }) => !p.fixedUnknown);
    const partial = rows.filter(({ p }) => p.fixedUnknown);
    const maxTotal = Math.max(...rows.map(({ c }) => c.total));
    return [...complete, ...partial].map(({ p, c }, i) => ({
        row: {
            name: p.name,
            totalText: p.fixedUnknown ? `${ars(c.total)} + terminal` : ars(c.total),
            widthPercent: (c.total / maxTotal) * 100,
            subText: `${pct(c.share)} de las ventas. Comisión ${ars(c.fees)}, costo fijo ${p.fixedUnknown ? 'no publicado' : ars(c.fixed)}, costo de esperar ${ars(c.waiting)}.`,
            noteText: p.fixedUnknown ? `Falta sumar la terminal: ${providerName(p)} no publica su costo.` : '',
            best: !p.fixedUnknown && i === 0,
        },
        share: c.share,
        partial: Boolean(p.fixedUnknown),
        provider: providerName(p),
        name: p.name,
    }));
}

function switcherSection(ctx, section, takeaway) {
    const switcher = ui.caseSwitcher({
        groups: SWITCHER_GROUPS,
        renderCase: ([sitKey, comKey]) => {
            const sit = SITUATIONS.find((x) => x.key === sitKey);
            const profile = guide.PROFILES.find((x) => x.key === comKey);
            return {
                headingHtml: esc(`${COMMERCES[comKey]} que vende ${ars(profile.sales)} por mes con tarjeta, ${sit.label.toLowerCase()}`),
                bodyHtml: ui.rankList(rankedRows(ctx, profile, sit.monotributista).map((r) => r.row)),
            };
        },
    });
    const rest = renderGuideMarkdown(withoutProfileTables(section.body), { tableHtml: tableRenderers(ctx, section.num) }).bodyHtml;
    const bodyHtml = switcher.controlsHtml + switcher.outputsHtml
        + ui.drawer({ summary: 'Ver los supuestos y cuándo conviene una terminal con abono', bodyHtml: rest });
    return ui.section({
        id: section.id,
        title: section.title,
        leadHtml: `${esc(takeaway)} Elegí tu situación ante ARCA y tu comercio. Abajo ves cuánto pagás por mes con cada forma de cobro, de menor a mayor costo. Si falta sumar un costo que el proveedor no publica, va al final.`,
        bodyHtml,
        className: 'g-case',
    });
}

function switcherTakeaway(ctx) {
    const profile = guide.PROFILES.find((p) => p.key === 'kiosco');
    const ranked = rankedRows(ctx, profile, true);
    const complete = ranked.filter((r) => !r.partial);
    const low = complete[0];
    const high = complete[complete.length - 1];
    return `Para un kiosco monotributista que vende ${ars(profile.sales)} por mes con tarjeta, cobrar cuesta entre ${pct(low.share)} (${low.name}) y ${pct(high.share)} (${high.name}) de las ventas${missingTerminalClause(ranked)}.`;
}

// ---------------------------------------------------------------- tables inside drawers

const cell = (html, num = false) => ({ html, num });

function tableRenderers(ctx, sectionNum) {
    const renderers = {
        2: (t) => {
            const dates = new Set(t.rows.map((r) => r[4]));
            const sameDate = dates.size === 1;
            const groups = [];
            for (const r of t.rows) {
                const last = groups[groups.length - 1];
                if (!last || last.key !== r[0]) groups.push({ key: r[0], nameHtml: t.inline(r[0]), rows: [] });
                groups[groups.length - 1].rows.push({
                    labelHtml: t.inline(r[1]),
                    subHtml: t.inline(r[2]) + (sameDate ? '' : ` · verificada el ${esc(r[4])}`),
                    valueHtml: t.inline(r[3]),
                });
            }
            ctx.feeRowCount = t.rows.length;
            return ui.groupedTable({
                captionHtml: sameDate ? `Verificadas el ${esc([...dates][0])}.` : 'Cada fila lleva su fecha de verificación.',
                head: ['Forma de cobro y plazo de acreditación', 'Comisión'],
                groups,
            });
        },
        4: (t) => ui.dataTable({
            caption: 'Costo mensual de la terminal',
            head: [cell('Proveedor'), cell('Costo mensual')],
            rows: t.rows.map((r) => [
                cell(t.inline(r[0])),
                cell(t.inline(r[1]) + (/^[—-]$/.test(r[2]) ? '' : `<span class="g-sub">Con IVA, si sos monotributista: ${t.inline(r[2])}</span>`)),
            ]),
        }),
        6: (t) => {
            if (t.index === 0) {
                return ui.dataTable({
                    caption: 'Costo total al vendedor en 3 cuotas sin interés',
                    head: [cell('Proveedor'), cell('Monotributista', true), cell('Responsable inscripto', true)],
                    rows: t.rows.map((r) => {
                        const m = r[1].match(/^(.*?)\s*\(monotributista\)\s*·\s*(.*?)\s*\(responsable inscripto\)$/);
                        if (!m) throw new Error(`guia: cuotas row has an unexpected shape: ${r[1]}`);
                        return [cell(t.inline(r[0])), cell(t.inline(m[1]), true), cell(t.inline(m[2]), true)];
                    }),
                });
            }
            return ui.dataTable({
                caption: 'Coeficientes publicados y lo que perdés si no los aplicás',
                head: [cell('Plan'), cell('Coeficiente', true), cell('Lo que perdés si cobrás precio de contado', true)],
                rows: t.rows.map((r) => [cell(t.inline(r[0])), cell(t.inline(r[1]), true), cell(t.inline(r[2]), true)]),
            });
        },
        7: (t) => ui.dataTable({
            caption: 'Ventas con tarjeta que suponemos por mes',
            head: [cell('Comercio'), cell('Débito', true), cell('Crédito en 1 pago', true)],
            rows: t.rows.map((r) => [
                cell(`${t.inline(r[0])}<span class="g-sub">${t.inline(r[1])} por mes con tarjeta</span>`),
                cell(t.inline(r[2]), true),
                cell(t.inline(r[3]), true),
            ]),
        }),
    };
    const render = renderers[sectionNum];
    return render ? (t) => render(t) : undefined;
}

// ---------------------------------------------------------------- generic sections

function countLabel(n) {
    return NUMBER_WORDS[n] && n > 1 ? NUMBER_WORDS[n] : String(n);
}

function unverifiedCount(section) {
    const items = section.body.split(/\n\s*\n/).find((block) => /^-\s+/.test(block.trim()));
    return items ? items.trim().split('\n').filter((l) => /^-\s+/.test(l)).length : 0;
}

function takeaways(ctx, sections) {
    const debit = rateExtremes(ctx, 'Débito');
    const credit = rateExtremes(ctx, 'Crédito');
    const mpNow = mpFee(ctx, 'En el momento');
    const mpLater = mpFee(ctx, '10 días');
    const gap = SALE * (mpNow.ratio - mpLater.ratio);
    const totals = guide.cuotasTotals(ctx);
    const cuotasLow = Math.min(...totals.map((t) => t.ri));
    const cuotasHigh = Math.max(...totals.map((t) => t.mono));
    const unverified = unverifiedCount(sections.find((s) => s.num === 8));
    return {
        2: `Con débito, las comisiones publicadas van de ${debit.min} % + IVA a ${debit.max} % + IVA. Con crédito en 1 pago, de ${credit.min} % + IVA a ${credit.max} % + IVA. Las más caras son las que te pagan en el momento.`,
        3: `Con la inflación de ${monthPhrase(ctx)}, una venta de ${ui.pesos(SALE)} que cobrás a 10 días pierde ${ui.pesos(waitingCost(SALE, 10, ctx.num('indec_ipc')))}. Cobrarla en el momento en Mercado Pago cuesta ${ui.pesos(gap)} + IVA más de comisión.`,
        4: `Las terminales bancarias cobran un abono por mes: ${ui.pesos(ctx.num('payway_conectividad'))} + IVA en Payway y ${ui.pesos(ctx.num('getnet_terminal'))} + IVA en Getnet desde el mes 13. Los lectores de Mercado Pago y Ualá no tienen abono: los comprás una vez.`,
        5: `Además de la comisión, pueden descontarte el IVA de la comisión (${formatNumber(ctx.num('iva_general') * 100, 0)} %), el impuesto al cheque (${firstPercent(ctx.src('icyd_alicuota').valor)} %) y retenciones de Ingresos Brutos que dependen de tu provincia.`,
        6: `En 3 cuotas sin interés, al vendedor le cuesta entre ${pct(cuotasLow)} y ${pct(cuotasHigh)} de la venta, según el proveedor y tu situación ante ARCA.`,
        7: switcherTakeaway(ctx),
        8: `${countLabel(unverified).replace(/^./, (c) => c.toUpperCase())} afirmaciones que circulan y que no usamos porque no encontramos una fuente primaria.`,
    };
}

function drawerSummary(ctx, section) {
    const labels = {
        2: () => `Ver las ${ctx.feeRowCount} comisiones publicadas y las de otras provincias`,
        3: () => 'Ver cómo lo calculamos y los plazos del BCRA',
        4: () => 'Ver el costo de cada terminal y la letra chica',
        5: () => 'Ver cada impuesto y retención',
        6: () => 'Ver el costo en cuotas de cada proveedor',
        8: () => `Ver las ${unverifiedCount(section)} afirmaciones`,
    };
    if (!labels[section.num]) throw new Error(`guia: section ${section.num} has no drawer label in scripts/pages/guia.js`);
    return labels[section.num]();
}

// ---------------------------------------------------------------- page

function renderBody(context, root = path.join(__dirname, '..', '..')) {
    const meta = context.guideMeta || guideMeta();
    const { markdown, ctx } = guide.render();
    const parsed = parseGuide(markdown);
    const byNum = (n) => {
        const found = parsed.numbered.find((s) => s.num === n);
        if (!found) throw new Error(`guia: the guide has no section ${n}`);
        return found;
    };
    const handled = new Set([1, 7]);
    const generic = parsed.numbered.filter((s) => !handled.has(s.num));
    const copy = takeaways(ctx, parsed.numbered);
    // Rendered in page order: the fees table records its row count for the drawer label.
    const genericHtml = generic.map((s) => {
        if (!copy[s.num]) throw new Error(`guia: section ${s.num} has no takeaway copy in scripts/pages/guia.js`);
        const bodyHtml = renderGuideMarkdown(s.body, { tableHtml: tableRenderers(ctx, s.num) }).bodyHtml;
        return ui.section({
            id: s.id,
            title: s.title,
            leadHtml: esc(copy[s.num]),
            bodyHtml: ui.drawer({ summary: drawerSummary(ctx, s), bodyHtml }),
        });
    }).join('');

    const one = byNum(1);
    const seven = byNum(7);
    const switcher = switcherSection(ctx, seven, copy[7]);

    const tocItems = [
        { id: 'ejemplo', title: `Adónde va una venta de ${ui.pesos(SALE)}` },
        { id: one.id, title: one.title },
        { id: seven.id, title: seven.title },
        ...generic.map((s) => ({ id: s.id, title: s.title })),
        { id: 'fuentes', title: 'Fuentes' },
    ];
    const tocList = ui.toc(tocItems);

    const methodology = parsed.intro.find((p) => /nota al pie/.test(p));
    if (!methodology) throw new Error('guia: the guide intro lost its footnote paragraph');
    const sources = `<section class="g-section g-sources" aria-labelledby="fuentes"><h2 class="g-h2" id="fuentes">Fuentes</h2><p>${md(methodology)}</p>`
        + ui.drawer({
            summary: `Ver las ${ui.FOOTNOTE_COUNT_SLOT} notas con su fuente y fecha`,
            bodyHtml: ui.FOOTNOTES_SLOT,
            id: 'notas',
            prose: false,
        })
        + '</section>';

    const siblings = siblingTopicLinks('guia');
    const siblingsHtml = `<section class="topic-siblings" aria-labelledby="guia-siblings"><h2 class="g-h2" id="guia-siblings">Otras comisiones por tema</h2><ul class="topic-links g-links">${siblings.map((l) => `<li><a href="${esc(l.href)}">${esc(l.label)}</a></li>`).join('')}</ul></section>`;

    const article = '<article class="g-page">'
        + '<nav class="breadcrumb" aria-label="Ruta"><a href="/">Calculadora</a><span aria-hidden="true"> / </span><span aria-current="page">Guía de costos</span></nav>'
        + `<h1>${esc(H1)}</h1>`
        + `<p class="g-answer">${esc(ANSWER)}</p>`
        + `<p class="g-meta">Datos al <time datetime="${esc(meta.dateModifiedIso)}">${esc(meta.dateModifiedVisible)}</time>.</p>`
        + '<p class="g-meta">Esta guía no es asesoramiento impositivo. Para tu caso concreto, consultá con tu contador.</p>'
        + exampleSection(ctx)
        + essentialsSection(ctx, one)
        + switcher
        + `<nav class="g-section g-toc-inline" aria-labelledby="indice"><h2 class="g-h2" id="indice">En esta guía</h2>${tocList}</nav>`
        + genericHtml
        + '<p class="topic-cta g-cta"><a href="/#calculadora">Calculá cuánto te queda de una venta</a></p>'
        + sources
        + siblingsHtml
        + '</article>';
    const aside = `<aside class="g-aside" aria-labelledby="indice-aside"><h2 class="g-aside-h" id="indice-aside">En esta guía</h2>${tocList}</aside>`;

    const numbered = ui.numberFootnotes(`<div class="g-layout">${article}${aside}</div>`, parsed.notes);
    if (numbered.unused.length) {
        throw new Error(`guia: sources with no citation in the page: ${numbered.unused.join(', ')}`);
    }
    return `        <div class="wrap">\n${numbered.html}\n        </div>`;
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
};
