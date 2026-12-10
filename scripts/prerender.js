#!/usr/bin/env node
// Builds the data-driven parts of index.html from data.json:
// the default calculator results, the full fee table, the FAQ (visible copy
// and FAQPage JSON-LD), the JSON-LD graph, the title/description month and
// the verification date. Each part sits between <!-- build:NAME --> and
// <!-- /build:NAME --> markers, so the script can run again on its own output.
const fs = require('fs');
const path = require('path');
const fees = require('./fees');
const { formatDate, verificationSummary } = require('./verification-date');

const root = path.join(__dirname, '..');
const SITE = 'https://cobrocontarjeta.com.ar/';
const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const esc = fees.escapeHtml;

const byId = Object.fromEntries(entities.map((e) => [e.id, e]));
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function findFee(entityId, test) {
    const entity = byId[entityId];
    return entity ? entity.fees.find((f) => test(f.concept, f.term)) : null;
}

// "3.14% + IVA" -> "3,14 % + IVA"; "0.80% - 6.29% + IVA (según medio)" -> "0,8 a 6,29 % + IVA (según medio)"
function rateLabel(fee, withIVA = true) {
    if (!fee) return '';
    const rates = fees.parseRates(fee.rate);
    if (!rates.length) return fee.rate;
    const min = Math.min(...rates);
    const max = Math.max(...rates);
    const base = min === max ? fees.pct(min) : `${fees.pct(min).replace(' %', '')} a ${fees.pct(max)}`;
    const note = fee.rate.match(/\(([^)]+)\)\s*$/);
    return `${base}${withIVA ? ' + IVA' : ''}${note ? ` (${note[1]})` : ''}`;
}

function sourceLink(entity, text) {
    return entity.feeUrl
        ? `<a href="${esc(entity.feeUrl)}" rel="noopener" target="_blank">${esc(text)}</a>`
        : esc(text);
}

// ---------- Default calculator results ----------
const resultsHtml = fees.resultsHtml(entities, 'debito', fees.DEFAULT_AMOUNT, true);

// ---------- Full fee table ----------
const tableHtml = entities.map((entity) => {
    const verified = entity.lastUpdated ? `Verificado el ${formatDate(entity.lastUpdated)}` : 'Sin verificación';
    const logo = entity.logoUrl
        ? `<img src="${esc(entity.logoUrl)}" alt="" width="40" height="40" class="provider-logo ${esc(entity.color)}" loading="lazy">`
        : `<span class="provider-logo ${esc(entity.color)}" aria-hidden="true"></span>`;
    const rows = entity.fees.map((fee) => `
                    <tr>
                        <th scope="row">${esc(fee.concept)}</th>
                        <td>${esc(fee.term)}</td>
                        <td class="num">${esc(rateLabel(fee, false))}</td>
                    </tr>`).join('');
    return `
            <article class="provider" id="entidad-${esc(entity.id)}" data-entity="${esc(entity.id)}" data-updated="${esc(entity.lastUpdated || '')}">
                <header class="provider-head">
                    ${logo}
                    <div>
                        <h3 class="provider-name">${esc(entity.name)}</h3>
                        <p class="provider-type">${esc(entity.type)}</p>
                    </div>
                </header>
                <table class="fee-table">
                    <caption class="sr-only">Comisiones de ${esc(entity.name)}</caption>
                    <thead><tr><th scope="col">Medio</th><th scope="col">Acreditación</th><th scope="col" class="num">Comisión + IVA</th></tr></thead>
                    <tbody>${rows}
                    </tbody>
                </table>
                <p class="provider-foot"><span class="provider-verified">${esc(verified)}</span> · ${entity.feeUrl ? sourceLink(entity, 'Fuente oficial') : 'Sin página pública vigente'}</p>
            </article>`;
}).join('');

// ---------- FAQ (visible + JSON-LD from the same text) ----------
const mpDebit = findFee('mercadopago', (c) => /Point/.test(c) && /Débito/.test(c));
const mpQR = findFee('mercadopago', (c) => c === 'QR');
const mpCredit10 = findFee('mercadopago', (c, t) => /Crédito/.test(c) && /10 días/.test(t));
const mpCreditNow = findFee('mercadopago', (c, t) => /Crédito/.test(c) && /momento/i.test(t));
const ualaDebit = findFee('uala', (c) => /Débito/.test(c));
const ualaCredit = findFee('uala', (c) => /Crédito/.test(c));
const bnaDebit = findFee('bna', (c) => /Débito/.test(c));
const bnaCredit = findFee('bna', (c) => /Crédito/.test(c));
const bnaQR = findFee('bna', (c) => /Transferencias/.test(c));
const baproCredit = findFee('bapro', (c) => /Crédito/.test(c));
const baproQR = findFee('bapro', (c) => /QR/.test(c));
const baproDNI = findFee('bapro', (c) => /DNI/.test(c));

function cheaper(a, b, nameA, nameB) {
    const ra = fees.parseRates(a.rate)[0];
    const rb = fees.parseRates(b.rate)[0];
    if (ra === rb) return `${nameA} y ${nameB} cobran lo mismo`;
    return ra < rb ? `${nameA} es más barato` : `${nameB} es más barato`;
}

const creditRank = fees.options(entities, 'credito').map((o) => {
    const r = fees.calculate(o, fees.DEFAULT_AMOUNT, true);
    return `${o.name}, ${fees.rateText(o)} + IVA ${/momento|inmediato/i.test(o.term) ? o.term.toLowerCase() : 'a ' + o.term}: ${fees.money(r.feeMax)}`;
});

const faq = [
    mpDebit && {
        q: '¿Cuánto cobra Mercado Pago por cobrar con tarjeta de débito?',
        a: `Mercado Pago cobra <strong>${rateLabel(mpDebit)}</strong> por ventas con débito en Point, con acreditación ${esc(mpDebit.term.toLowerCase())}.` +
            (mpQR ? ` Con QR la comisión va de ${rateLabel(mpQR)}.` : '') +
            ` Las tasas corresponden a la provincia de Buenos Aires. ${sourceLink(byId.mercadopago, 'Ver la página oficial de costos')}.`
    },
    mpDebit && ualaDebit && {
        q: '¿Qué conviene más: Mercado Pago o Ualá para cobrar con tarjeta?',
        a: `En débito, ${cheaper(ualaDebit, mpDebit, 'Ualá Bis', 'Mercado Pago')}: Ualá cobra <strong>${rateLabel(ualaDebit)}</strong> y Mercado Pago Point <strong>${rateLabel(mpDebit)}</strong>, ambos con acreditación en el momento.` +
            (ualaCredit && mpCreditNow ? ` En crédito en el momento, Ualá cobra ${rateLabel(ualaCredit)} y Mercado Pago ${rateLabel(mpCreditNow)}` : '') +
            (mpCredit10 ? `; si esperás 10 días, Mercado Pago baja a ${rateLabel(mpCredit10)}.` : '.') +
            ' Usá la calculadora de arriba para ver cuánto te queda según tu monto.'
    },
    creditRank.length && {
        q: '¿Cuánto me descuentan si cobro con tarjeta de crédito en Argentina?',
        a: `Por una venta de ${fees.money(fees.DEFAULT_AMOUNT)} con crédito, IVA incluido: ${esc(creditRank.join('; '))}.` +
            ' Desde el DNU 70/2023 no hay tope legal al arancel que te cobran; el BCRA solo regula el intercambio entre bancos. Sobre la comisión se aplica 21 % de IVA.'
    },
    bnaDebit && {
        q: '¿Cuáles son las tarifas Payway si adherís por Banco Nación?',
        a: `Banco Nación no publica un arancel propio: ofrece terminales Payway. Los aranceles máximos públicos de Payway son <strong>${rateLabel(bnaDebit)}</strong> en débito` +
            (bnaCredit ? ` y <strong>${rateLabel(bnaCredit)}</strong> en crédito (${esc(bnaCredit.term)})` : '') +
            (bnaQR ? `; el QR con transferencias cuesta ${rateLabel(bnaQR)}` : '') +
            `. Tu contrato puede tener otras condiciones. ${sourceLink(byId.bna, 'Fuente Payway')}.`
    },
    {
        q: '¿Qué es un agregador de pagos y en qué se diferencia de un banco adquirente?',
        a: 'Un banco adquirente, como Banco Provincia, procesa tus ventas con tarjeta y negocia el arancel con tu comercio. Un agregador, como Mercado Pago o Ualá, procesa bajo su propia cuenta y fija sus comisiones: suelen ser más altas, pero el alta es más simple y la acreditación más rápida.'
    },
    {
        q: '¿Cada cuánto se actualizan las comisiones en este sitio?',
        a: 'Todas las semanas. Un proceso automático consulta las páginas oficiales de cada entidad los domingos y actualiza los datos si cambiaron. Cada entidad muestra su fecha de verificación y el enlace a la fuente. El <a href="https://github.com/jrusco/monitor-comisiones-bancarias" rel="noopener" target="_blank">código es abierto</a>.'
    },
    mpQR && mpDebit && {
        q: '¿Qué conviene más, cobrar con QR o con Point?',
        a: `Depende de cómo pague tu cliente. En Mercado Pago, el QR va de ${rateLabel(mpQR)} y el Point cobra ${rateLabel(mpDebit)} en débito.` +
            (baproQR ? ` Banco Provincia cobra ${rateLabel(baproQR)} por QR con saldo en cuenta` : '') +
            (baproDNI ? ` y ${rateLabel(baproDNI)} con Clave DNI.` : '.') +
            ' El QR no necesita lector, pero tu cliente tiene que escanear el código.'
    }
].filter(Boolean);

const faqHtml = faq.map((item, i) => `
            <details class="faq-item"${i === 0 ? ' open' : ''}>
                <summary><h3>${esc(item.q)}</h3></summary>
                <div class="faq-body"><p>${item.a}</p></div>
            </details>`).join('');

const stripTags = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// ---------- JSON-LD ----------
const summary = verificationSummary(entities);
const oldest = summary.datetime ? new Date(summary.datetime) : new Date();
const monthLabel = `${MONTHS[oldest.getUTCMonth()]} ${oldest.getUTCFullYear()}`;

const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
        {
            '@type': 'WebApplication',
            '@id': `${SITE}#app`,
            name: 'Cobro con Tarjeta Argentina',
            alternateName: 'Monitor de Comisiones Bancarias',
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
            description: 'Comisiones públicas de Mercado Pago, Ualá, Payway y Banco Provincia por cobrar con débito, crédito y QR, verificadas semanalmente en las páginas oficiales de cada entidad.',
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
                    name: entity.name,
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
                acceptedAnswer: { '@type': 'Answer', text: stripTags(item.a) }
            }))
        }
    ]
};

// ---------- Write ----------
const htmlPath = path.join(root, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

function fill(name, content) {
    const re = new RegExp(`(<!-- build:${name} -->)[\\s\\S]*?(<!-- /build:${name} -->)`);
    if (!re.test(html)) throw new Error(`index.html is missing the build:${name} markers`);
    // Function replacer: content holds "$169"-style amounts that a string
    // replacement would read as capture groups.
    html = html.replace(re, (_, open, close) => `${open}${content}${close}`);
}

const shortDate = (iso) => {
    const d = new Date(iso);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
};
const updatedText = summary.datetime ? `Actualizado el ${shortDate(summary.datetime)}` : 'Sin fecha de verificación';
fill('updated', `<time id="globalLastUpdated" datetime="${esc(summary.datetime || '')}">${esc(updatedText)}</time>`);
fill('results', resultsHtml);
fill('table', tableHtml);
fill('faq', faqHtml);
fill('month', esc(monthLabel));

html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>Comisiones por cobrar con tarjeta (${monthLabel}): Mercado Pago, Ualá, Payway</title>`);
html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    () => `<script type="application/ld+json">\n${JSON.stringify(jsonLd, null, 2)}\n    </script>`
);

fs.writeFileSync(htmlPath, html, 'utf8');
console.log(`✓ index.html: ${fees.options(entities, 'debito').length} débito results, ${entities.length} providers, ${faq.length} FAQ entries, month "${monthLabel}"`);

const sitemapPath = path.join(root, 'sitemap.xml');
if (fs.existsSync(sitemapPath)) {
    const today = new Date().toISOString().split('T')[0];
    const sitemap = fs.readFileSync(sitemapPath, 'utf8').replace(/<lastmod>.*?<\/lastmod>/, `<lastmod>${today}</lastmod>`);
    fs.writeFileSync(sitemapPath, sitemap, 'utf8');
    console.log('✓ sitemap.xml lastmod', today);
}
