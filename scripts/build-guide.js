#!/usr/bin/env node
// Renders docs/guia-costos-reales-comercios.md from data.json, docs/guia-costos/fuentes.json
// and docs/guia-costos/guia.template.md. Every number in the guide comes from one of those
// files or from a formula in this script, so a rate change is a data change, not an edit.
//
//   node scripts/build-guide.js          write the guide
//   node scripts/build-guide.js --check  exit 1 if the committed guide is out of date
//   node scripts/build-guide.js --links  request every source URL and list the ones that fail
const fs = require('fs');
const path = require('path');
const { formatDate, formatMonth } = require('./verification-date');

const ROOT = path.join(__dirname, '..');
const PATHS = {
    data: path.join(ROOT, 'data.json'),
    sources: path.join(ROOT, 'docs', 'guia-costos', 'fuentes.json'),
    template: path.join(ROOT, 'docs', 'guia-costos', 'guia.template.md'),
    out: path.join(ROOT, 'docs', 'guia-costos-reales-comercios.md'),
};
const STALE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const BUSINESS_TO_CALENDAR = 7 / 5;

function formatNumber(n, decimals) {
    const fixed = Math.abs(n).toFixed(decimals);
    const [int, frac] = fixed.split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '−' : '') + grouped + (frac ? ',' + frac : '');
}
const pct = (ratio, decimals = 2) => formatNumber(ratio * 100, decimals) + ' %';
const ars = (n) => '$' + formatNumber(Math.round(n), 0);

function spanishRate(rate) {
    return rate.replace(/(\d)\.(\d)/g, '$1,$2').replace(/(\d)%/g, '$1 %');
}

function ratePercents(rate) {
    return [...rate.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => parseFloat(m[1].replace(',', '.')) / 100);
}

function load(paths = PATHS) {
    return {
        data: JSON.parse(fs.readFileSync(paths.data, 'utf8')),
        sources: JSON.parse(fs.readFileSync(paths.sources, 'utf8')),
        template: fs.readFileSync(paths.template, 'utf8'),
    };
}

function makeContext({ data, sources }) {
    const used = new Set();

    function entity(id) {
        const e = data.find((x) => x.id === id);
        if (!e) throw new Error(`data.json has no entity "${id}"`);
        return e;
    }
    function fee(id, concept, term) {
        const f = entity(id).fees.find((x) => x.concept === concept && x.term === term);
        if (!f) throw new Error(`data.json has no fee ${id} / ${concept} / ${term}`);
        used.add('dj:' + id);
        return f;
    }
    function feeRates(id, concept, term) {
        const rates = ratePercents(fee(id, concept, term).rate);
        if (!rates.length) throw new Error(`no % in data.json fee ${id} / ${concept} / ${term}`);
        return rates;
    }
    function src(key) {
        const s = sources[key];
        if (!s) throw new Error(`fuentes.json has no "${key}"`);
        used.add(key);
        return s;
    }
    function num(key) {
        const n = src(key).n;
        if (typeof n !== 'number') throw new Error(`fuentes.json "${key}" has no numeric "n"`);
        return n;
    }

    const verificationDates = [
        ...data.map((e) => e.lastUpdated),
        ...Object.values(sources).map((s) => s.verificado),
    ].map((d) => new Date(d).getTime()).filter((t) => !Number.isNaN(t));
    const referenceTime = Math.max(...verificationDates);

    return { data, sources, used, entity, fee, feeRates, src, num, referenceTime };
}

// ---------------------------------------------------------------- model

function waitingCost(amount, calendarDays, monthlyInflation) {
    return amount * (1 - 1 / Math.pow(1 + monthlyInflation, calendarDays / 30));
}

function providers(ctx) {
    const iva = ctx.num('iva_general');
    const mpDebit = ctx.feeRates('mercadopago', 'Point - Débito', 'En el momento')[0];
    const mpCredit = ctx.feeRates('mercadopago', 'Point - Crédito', 'En el momento')[0];
    const mpCredit10 = ctx.feeRates('mercadopago', 'Point - Crédito', '10 días')[0];
    const ualaDebit = ctx.feeRates('uala', 'mPOS - Débito', 'En el momento')[0];
    const ualaCredit = ctx.feeRates('uala', 'mPOS - Crédito', 'En el momento')[0];
    const paywayDebit = Math.max(...ctx.feeRates('bna', 'Débito (Terminal/QR)', '1 día hábil'));
    const paywayCredit = ctx.feeRates('bna', 'Crédito (Terminal/QR)', '8 días hábiles (micro/pequeña)')[0];
    const baproDebit = ctx.feeRates('bapro', 'Débito', '24 hs hábiles')[0];
    const baproCredit = ctx.feeRates('bapro', 'Crédito', '8-10 días hábiles')[0];
    const getnet = ctx.src('getnet_aranceles').nums;
    ctx.src('bapro_aranceles');
    ctx.src('payway_monotributo_debito');
    const oneBusinessDay = 1 * BUSINESS_TO_CALENDAR;
    const eightBusinessDays = 8 * BUSINESS_TO_CALENDAR;

    return {
        iva,
        list: [
            { key: 'mp', name: 'Mercado Pago Point, todo en el momento', debit: mpDebit, debitDays: 0, credit: mpCredit, creditDays: 0, fixed: 0 },
            { key: 'mp10', name: 'Mercado Pago Point, crédito a 10 días', debit: mpDebit, debitDays: 0, credit: mpCredit10, creditDays: 10, fixed: 0 },
            { key: 'uala', name: 'Ualá Bis (lector)', debit: ualaDebit, debitDays: 0, credit: ualaCredit, creditDays: 0, fixed: 0 },
            { key: 'payway', name: 'Payway (terminal)', debit: paywayDebit, monoDebit: 0, debitDays: oneBusinessDay, credit: paywayCredit, creditDays: eightBusinessDays, fixed: ctx.num('payway_conectividad') },
            { key: 'getnet', name: 'Getnet, meses 1 a 12', debit: getnet.debito, debitDays: oneBusinessDay, credit: getnet.credito, creditDays: eightBusinessDays, fixed: 0 },
            { key: 'getnet13', name: 'Getnet, desde el mes 13', debit: getnet.debito, debitDays: oneBusinessDay, credit: getnet.credito, creditDays: eightBusinessDays, fixed: ctx.num('getnet_terminal') },
            { key: 'bapro', name: 'Banco Provincia vía Fiserv, sin terminal', debit: baproDebit, debitDays: oneBusinessDay, credit: baproCredit, creditDays: eightBusinessDays, fixed: 0, fixedUnknown: true },
        ],
    };
}

const PROFILES = [
    { key: 'kiosco', name: 'Kiosco', sales: 500000, debitShare: 0.6 },
    { key: 'almacen', name: 'Almacén', sales: 1500000, debitShare: 0.6 },
    { key: 'ferreteria', name: 'Ferretería', sales: 4000000, debitShare: 0.5 },
];

function monthlyCost(provider, profile, monotributista, iva, inflation) {
    const debitSales = profile.sales * profile.debitShare;
    const creditSales = profile.sales - debitSales;
    const debitRate = monotributista && provider.monoDebit !== undefined ? provider.monoDebit : provider.debit;
    const ivaFactor = monotributista ? 1 + iva : 1;
    const fees = (debitSales * debitRate + creditSales * provider.credit) * ivaFactor;
    const fixed = provider.fixed * ivaFactor;
    const waiting = waitingCost(debitSales, provider.debitDays, inflation) + waitingCost(creditSales, provider.creditDays, inflation);
    const total = fees + fixed + waiting;
    return { fees, fixed, waiting, total, share: total / profile.sales };
}

// One row per way of charging, lowest total first, for one merchant profile.
function profileRows(ctx, profileKey, monotributista) {
    const { iva, list } = providers(ctx);
    const inflation = ctx.num('indec_ipc');
    const profile = PROFILES.find((p) => p.key === profileKey);
    return list.map((p) => ({ p, c: monthlyCost(p, profile, monotributista, iva, inflation) }))
        .sort((a, b) => a.c.total - b.c.total);
}

function profileTable(ctx, profileKey, monotributista) {
    const rows = profileRows(ctx, profileKey, monotributista);
    const lines = [
        '| Opción | Comisión' + (monotributista ? ' con IVA' : '') + ' | Costo fijo' + (monotributista ? ' con IVA' : '') + ' | Costo de esperar | Total por mes | % de las ventas |',
        '| --- | ---: | ---: | ---: | ---: | ---: |',
    ];
    for (const { p, c } of rows) {
        const fixed = p.fixedUnknown ? 'no publicado' : ars(c.fixed);
        const total = p.fixedUnknown ? ars(c.total) + ' + terminal' : ars(c.total);
        lines.push(`| ${p.name} | ${ars(c.fees)} | ${fixed} | ${ars(c.waiting)} | ${total} | ${pct(c.share)} |`);
    }
    return lines.join('\n');
}

function breakEvenSales(ctx, cheap, expensive, debitShare, monotributista) {
    const { iva, list } = providers(ctx);
    const inflation = ctx.num('indec_ipc');
    const a = list.find((p) => p.key === cheap);
    const b = list.find((p) => p.key === expensive);
    const unit = { sales: 1, debitShare };
    const ca = monthlyCost({ ...a, fixed: 0 }, unit, monotributista, iva, inflation).total;
    const cb = monthlyCost({ ...b, fixed: 0 }, unit, monotributista, iva, inflation).total;
    const fixed = a.fixed * (monotributista ? 1 + iva : 1);
    return fixed / (cb - ca);
}

function terminalRoom(ctx, profileKey) {
    const { iva, list } = providers(ctx);
    const inflation = ctx.num('indec_ipc');
    const profile = PROFILES.find((p) => p.key === profileKey);
    const uala = monthlyCost(list.find((p) => p.key === 'uala'), profile, true, iva, inflation).total;
    const bapro = monthlyCost(list.find((p) => p.key === 'bapro'), profile, true, iva, inflation).total;
    return (uala - bapro) / (1 + iva);
}

function installmentCost(coef) {
    return 1 - 1 / coef;
}

function calcs(ctx) {
    const iva = ctx.num('iva_general');
    const inflation = ctx.num('indec_ipc');
    const receipt = ctx.src('bna_comprobante').nums;
    const mipyme = ctx.src('cuotas_mipyme').nums;
    const receiptNet = receipt.venta - receipt.comision - receipt.comision_iva - receipt.terceros - receipt.terceros_iva;
    const getnetCoefs = ctx.src('getnet_coef').nums;

    return {
        inflacion_mensual: () => pct(inflation, 1),
        espera_100k_8h: () => ars(waitingCost(100000, 8 * BUSINESS_TO_CALENDAR, inflation)),
        espera_100k_8h_pct: () => pct(waitingCost(1, 8 * BUSINESS_TO_CALENDAR, inflation)),
        espera_100k_10d: () => ars(waitingCost(100000, 10, inflation)),
        espera_100k_10d_pct: () => pct(waitingCost(1, 10, inflation)),
        mp_diferencia_10d: () => {
            const inst = ctx.feeRates('mercadopago', 'Point - Crédito', 'En el momento')[0];
            const ten = ctx.feeRates('mercadopago', 'Point - Crédito', '10 días')[0];
            return formatNumber((inst - ten) * 100, 2);
        },
        iva_sobre_1pct: () => pct(0.01 * iva, 2),
        payway_fijo_con_iva: () => ars(ctx.num('payway_conectividad') * (1 + iva)),
        getnet_fijo_con_iva: () => ars(ctx.num('getnet_terminal') * (1 + iva)),
        getnet_fijo_anual_con_iva: () => ars(ctx.num('getnet_terminal') * (1 + iva) * 12),
        cuota_bapro_3: () => pct(installmentCost(ctx.num('bapro_coef_3'))),
        cuota_getnet_3: () => pct(installmentCost(getnetCoefs.c3)),
        cuota_getnet_6: () => pct(installmentCost(getnetCoefs.c6)),
        cuota_getnet_12: () => pct(installmentCost(getnetCoefs.c12)),
        cuota_mipyme_3_con_iva: () => pct(mipyme.c3 * (1 + iva)),
        cuota_mipyme_6_con_iva: () => pct(mipyme.c6 * (1 + iva)),
        cuota_mipyme_3_coef: () => formatNumber(1 / (1 - mipyme.c3), 4),
        cuota_mipyme_6_coef: () => formatNumber(1 / (1 - mipyme.c6), 4),
        cuota_mipyme_3_coef_iva: () => formatNumber(1 / (1 - mipyme.c3 * (1 + iva)), 4),
        cuota_mipyme_6_coef_iva: () => formatNumber(1 / (1 - mipyme.c6 * (1 + iva)), 4),
        payway_fijo: () => ars(ctx.num('payway_conectividad')) + ' + IVA',
        getnet_fijo: () => ars(ctx.num('getnet_terminal')) + ' + IVA',
        payway_debito_max: () => pct(Math.max(...ctx.feeRates('bna', 'Débito (Terminal/QR)', '1 día hábil'))),
        getnet_coef_3: () => formatNumber(getnetCoefs.c3, 4),
        getnet_coef_6: () => formatNumber(getnetCoefs.c6, 4),
        getnet_coef_12: () => formatNumber(getnetCoefs.c12, 4),
        getnet_tasa_12: () => pct(getnetCoefs.tasa12),
        bna_venta: () => '$' + formatNumber(receipt.venta, 2),
        bna_neto: () => '$' + formatNumber(receiptNet, 2),
        bna_neto_pct: () => pct(receiptNet / receipt.venta),
        bna_comision_pct: () => pct(receipt.comision / receipt.venta),
        bna_terceros_pct: () => pct(receipt.terceros / receipt.venta),
        equilibrio_payway_uala_mono: () => ars(breakEvenSales(ctx, 'payway', 'uala', 0.6, true)),
        equilibrio_payway_uala_ri: () => ars(breakEvenSales(ctx, 'payway', 'uala', 0.6, false)),
        equilibrio_getnet13_uala_mono: () => ars(breakEvenSales(ctx, 'getnet13', 'uala', 0.6, true)),
        terminal_bapro_kiosco: () => ars(terminalRoom(ctx, 'kiosco')),
        terminal_bapro_almacen: () => ars(terminalRoom(ctx, 'almacen')),
        terminal_bapro_ferreteria: () => ars(terminalRoom(ctx, 'ferreteria')),
    };
}

// Total cost to the seller of 3 interest-free installments, per provider, as ratios of the sale.
function cuotasTotals(ctx) {
    const iva = ctx.num('iva_general');
    const rows = [];
    for (const entity of ctx.data) {
        const plans = entity.cuotas && entity.cuotas.plans;
        const plan = plans && plans.find((p) => p.cuotas === 3);
        if (!plan) continue;
        ctx.used.add('dj:' + entity.id);
        const credit = entity.fees.find((f) => /Crédito/i.test(f.concept));
        const creditRates = credit ? ratePercents(credit.rate) : [];
        const arancelPct = plan.arancel !== undefined
            ? plan.arancel
            : (creditRates.length ? Math.max(...creditRates) * 100 : 0);
        const totalPct = arancelPct + plan.financing;
        rows.push({ entity, ri: totalPct / 100, mono: (totalPct / 100) * (1 + iva), prefix: entity.ratesAreMaximum ? 'hasta ' : '' });
    }
    return rows;
}

function tables(ctx) {
    const out = {};
    for (const p of PROFILES) {
        out[`${p.key}_mono`] = () => profileTable(ctx, p.key, true);
        out[`${p.key}_ri`] = () => profileTable(ctx, p.key, false);
    }
    out.perfiles = () => [
        '| Perfil | Ventas con tarjeta por mes | Débito | Crédito en 1 pago |',
        '| --- | ---: | ---: | ---: |',
        ...PROFILES.map((p) => `| ${p.name} | ${ars(p.sales)} | ${ars(p.sales * p.debitShare)} | ${ars(p.sales * (1 - p.debitShare))} |`),
    ].join('\n');
    out.comisiones_monitor = () => {
        const lines = ['| Entidad | Concepto | Plazo | Comisión | Verificado por cobrocontarjeta.com.ar |', '| --- | --- | --- | --- | --- |'];
        for (const e of ctx.data) {
            ctx.used.add('dj:' + e.id);
            for (const f of e.fees) {
                // Published ceilings (Payway, Getnet) must not read as the exact fee.
                const cap = e.ratesAreMaximum ? 'Hasta ' : '';
                const verified = formatGuideDate(e.lastUpdated);
                lines.push(`| ${e.name} [^dj-${e.id}] | ${f.concept} | ${f.term} | ${cap}${spanishRate(f.rate)} | ${verified} |`);
            }
        }
        return lines.join('\n');
    };
    out.cuotas_total_vendedor = () => {
        const lines = [
            '| Proveedor | Costo total al vendedor en 3 cuotas sin interés |',
            '| --- | --- |',
        ];
        for (const { entity, mono, ri, prefix } of cuotasTotals(ctx)) {
            lines.push(`| ${entity.name} | ${prefix}${pct(mono, 2)} (monotributista) · ${prefix}${pct(ri, 2)} (responsable inscripto) |`);
        }
        return lines.join('\n');
    };
    return out;
}

// ---------------------------------------------------------------- render

function isStale(dateString, referenceTime) {
    const t = new Date(dateString).getTime();
    return Number.isNaN(t) || referenceTime - t > STALE_DAYS * DAY_MS;
}

function formatGuideDate(isoOrDate) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
        return formatDate(`${isoOrDate}T12:00:00Z`) || isoOrDate;
    }
    return formatDate(isoOrDate) || isoOrDate;
}

function formatVigente(vigente) {
    return String(vigente)
        .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, (iso) => formatGuideDate(iso))
        .replace(/\b20\d{2}-\d{2}\b/g, (ym) => formatMonth(`${ym}-01T12:00:00Z`) || ym);
}

function footnotes(ctx) {
    const lines = [];
    for (const e of ctx.data) {
        if (!ctx.used.has('dj:' + e.id)) continue;
        const stale = isStale(e.lastUpdated, ctx.referenceTime) ? ` Verificación con más de ${STALE_DAYS} días.` : '';
        const when = formatGuideDate(e.lastUpdated);
        lines.push(`[^dj-${e.id}]: ${e.name}: comisiones de data.json, verificadas por cobrocontarjeta.com.ar el ${when}. Fuente: <${e.feeUrl}>.${stale}`);
    }
    for (const [key, s] of Object.entries(ctx.sources)) {
        if (!ctx.used.has(key)) continue;
        const stale = isStale(s.verificado, ctx.referenceTime) ? ` Verificación con más de ${STALE_DAYS} días.` : '';
        const when = formatGuideDate(s.verificado);
        lines.push(`[^${key}]: ${s.fuente}. Vigente: ${formatVigente(s.vigente)}. Verificado: ${when}. <${s.url}>${stale}`);
    }
    return lines.join('\n');
}

function staleList(ctx) {
    const stale = [];
    for (const e of ctx.data) if (isStale(e.lastUpdated, ctx.referenceTime)) stale.push(`- ${e.name} (\`data.json\`, ${e.lastUpdated.slice(0, 10)})`);
    for (const [key, s] of Object.entries(ctx.sources)) if (isStale(s.verificado, ctx.referenceTime)) stale.push(`- ${s.fuente} (${s.verificado})`);
    const refDate = formatGuideDate(new Date(ctx.referenceTime).toISOString());
    return stale.length ? stale.join('\n') : `Ninguna: todas las cifras se verificaron dentro de los ${STALE_DAYS} días anteriores al ${refDate}.`;
}

function render(input = load()) {
    const ctx = makeContext(input);
    const c = calcs(ctx);
    const t = tables(ctx);
    let body = input.template.replace(/\{\{(\w+):([^}]+)\}\}/g, (whole, kind, arg) => {
        if (kind === 'fee') {
            const [id, concept, term] = arg.split('|');
            return `${spanishRate(ctx.fee(id, concept, term).rate)}[^dj-${id}]`;
        }
        if (kind === 'src') return `${ctx.src(arg).valor}[^${arg}]`;
        if (kind === 'ref') { ctx.src(arg); return `[^${arg}]`; }
        if (kind === 'calc') {
            if (!c[arg]) throw new Error(`unknown calc "${arg}"`);
            return c[arg]();
        }
        if (kind === 'table') {
            if (!t[arg]) throw new Error(`unknown table "${arg}"`);
            return t[arg]();
        }
        throw new Error(`unknown placeholder ${whole}`);
    });
    body = body
        .replaceAll('{{fecha_referencia}}', formatDate(new Date(ctx.referenceTime).toISOString()) || new Date(ctx.referenceTime).toISOString().slice(0, 10))
        .replaceAll('{{dias_vencimiento}}', String(STALE_DAYS))
        .replace('{{vencidas}}', staleList(ctx));
    if (/\{\{/.test(body.replace('{{notas}}', ''))) throw new Error('unresolved placeholder: ' + body.match(/\{\{[^}]*\}\}/)[0]);
    body = body.replace('{{notas}}', footnotes(ctx));
    const unused = Object.keys(input.sources).filter((k) => !ctx.used.has(k));
    return { markdown: body, unused, ctx };
}

async function checkLinks(input = load()) {
    const urls = new Set([...input.data.map((e) => e.feeUrl), ...Object.values(input.sources).map((s) => s.url)]);
    const failures = [];
    for (const url of urls) {
        try {
            const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (link check)' } });
            if (!res.ok) failures.push(`${res.status} ${url}`);
        } catch (err) {
            failures.push(`ERR ${url} (${err.cause ? err.cause.code || err.cause.message : err.message})`);
        }
    }
    return { checked: urls.size, failures };
}

module.exports = {
    render, load, PATHS, waitingCost, installmentCost, formatNumber, ratePercents, spanishRate, monthlyCost, STALE_DAYS,
    PROFILES, providers, profileRows, cuotasTotals, makeContext, ars, pct, BUSINESS_TO_CALENDAR,
};

if (require.main === module) {
    const arg = process.argv[2];
    if (arg === '--links') {
        checkLinks().then(({ checked, failures }) => {
            console.log(`${checked} URLs, ${failures.length} failed`);
            failures.forEach((f) => console.log('  ' + f));
            process.exit(failures.length ? 1 : 0);
        });
    } else {
        const { markdown, unused } = render();
        if (unused.length) {
            console.error('fuentes.json entries not used by the guide: ' + unused.join(', '));
            process.exit(1);
        }
        if (arg === '--check') {
            const current = fs.existsSync(PATHS.out) ? fs.readFileSync(PATHS.out, 'utf8') : '';
            if (current !== markdown) {
                console.error(`${path.relative(ROOT, PATHS.out)} is out of date. Run: node scripts/build-guide.js`);
                process.exit(1);
            }
            console.log('guide is up to date');
        } else {
            fs.writeFileSync(PATHS.out, markdown);
            console.log('wrote ' + path.relative(ROOT, PATHS.out));
        }
    }
}
