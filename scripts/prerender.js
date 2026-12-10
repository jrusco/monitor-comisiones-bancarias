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
const fees = require('./fees');
const { formatDate, formatMonth, verificationSummary } = require('./verification-date');

const SITE = 'https://cobrocontarjeta.com.ar/';
const esc = fees.escapeHtml;
const NO_IVA_NOTE = 'La fuente no publica IVA adicional para esta tasa.';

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
function rateCell(fee) {
    const label = esc(fees.rateLabel(fee, false));
    return lacksIVA(fee)
        ? `${label}<span aria-hidden="true">*</span><span class="sr-only"> (${NO_IVA_PHRASE})</span>`
        : label;
}

// Conditions under a provider's table. Rates flagged as published ceilings
// say so first, from the flag, so the sentence cannot outlive it.
function providerNotes(entity) {
    const notes = [
        ...(entity.ratesAreMaximum ? ['Son los aranceles máximos que publica la fuente. Tu contrato puede tener una tasa menor.'] : []),
        ...(entity.notes || [])
    ];
    return notes.length ? `
                <ul class="provider-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
}

function build(entities, html) {
    const byId = Object.fromEntries(entities.map((e) => [e.id, e]));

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
                        <td class="num">${rateCell(fee)}</td>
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
                    <thead><tr><th scope="col">Medio</th><th scope="col">Acreditación</th><th scope="col" class="num">${entity.ratesAreMaximum ? 'Arancel máximo + IVA' : 'Comisión + IVA'}</th></tr></thead>
                    <tbody>${rows}
                    </tbody>
                </table>${entity.fees.some(lacksIVA) ? `
                <p class="provider-note" aria-hidden="true">* ${NO_IVA_NOTE}</p>` : ''}${providerNotes(entity)}
                <p class="provider-foot"><span class="provider-verified">${esc(verified)}</span> · ${entity.feeUrl ? sourceLink(entity, 'Fuente oficial') : 'Sin página pública vigente'}</p>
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

    function cheaper(a, b, nameA, nameB) {
        const ra = fees.parseRates(a.rate)[0];
        const rb = fees.parseRates(b.rate)[0];
        if (ra === rb) return `${nameA} y ${nameB} cobran lo mismo`;
        return ra < rb ? `${nameA} es más barato` : `${nameB} es más barato`;
    }

    const lower = (s) => esc(s.toLowerCase());
    const debitSettlement = ualaDebit.term.toLowerCase() === mpDebit.term.toLowerCase()
        ? `, ambos con acreditación ${lower(mpDebit.term)}`
        : ` (Ualá acredita ${lower(ualaDebit.term)} y Mercado Pago ${lower(mpDebit.term)})`;

    const creditRank = fees.options(entities, 'credito').map((o) => {
        const r = fees.calculate(o, fees.DEFAULT_AMOUNT, true);
        return `${o.name}, ${fees.optionRateText(o)} ${/momento|inmediato/i.test(o.term) ? o.term.toLowerCase() : 'a ' + o.term}: ${fees.money(r.feeMax)}`;
    });

    const faq = [
        {
            q: '¿Cuánto cobra Mercado Pago por cobrar con tarjeta de débito?',
            a: `Mercado Pago cobra <strong>${rateHtml(mpDebit)}</strong> por ventas con débito en Point, con acreditación ${lower(mpDebit.term)}.` +
                ` Con QR la comisión va de ${rateHtml(mpQR)}.` +
                ` Las tasas corresponden a la provincia de Buenos Aires. ${sourceLink(byId.mercadopago, 'Ver la página oficial de costos')}.`
        },
        {
            q: '¿Qué conviene más: Mercado Pago o Ualá para cobrar con tarjeta?',
            a: `En débito, ${cheaper(ualaDebit, mpDebit, 'Ualá Bis', 'Mercado Pago')}: Ualá cobra <strong>${rateHtml(ualaDebit)}</strong> y Mercado Pago Point <strong>${rateHtml(mpDebit)}</strong>${debitSettlement}.` +
                ` En crédito, Ualá cobra ${rateHtml(ualaCredit)} con acreditación ${lower(ualaCredit.term)}; Mercado Pago cobra ${rateHtml(mpCreditNow)} ${lower(mpCreditNow.term)} o ${rateHtml(mpCredit10)} si esperás ${lower(mpCredit10.term)}.` +
                ' Usá la calculadora de arriba para ver cuánto te queda según tu monto.'
        },
        creditRank.length && {
            q: '¿Cuánto me descuentan si cobro con tarjeta de crédito en Argentina?',
            a: `Por una venta de ${fees.money(fees.DEFAULT_AMOUNT)} con crédito, IVA incluido: ${esc(creditRank.join('; '))}.` +
                ' Desde el DNU 70/2023 no hay tope legal al arancel que te cobran; el BCRA solo regula el intercambio entre bancos. Sobre la comisión se aplica 21 % de IVA.'
        },
        {
            q: '¿Cuáles son las tarifas Payway si adherís por Banco Nación?',
            a: `Banco Nación no publica un arancel propio: ofrece terminales Payway. Los aranceles máximos públicos de Payway son <strong>${rateHtml(bnaDebit)}</strong> en débito` +
                ` y <strong>${rateHtml(bnaCredit)}</strong> en crédito, con acreditación a ${esc(bnaCredit.term)}` +
                `; el QR con transferencias cuesta ${rateHtml(bnaQR)}.` +
                ` Tu contrato puede tener otras condiciones. ${sourceLink(byId.bna, 'Fuente Payway')}.`
        },
        {
            q: '¿Qué es un agregador de pagos y en qué se diferencia de un banco adquirente?',
            a: 'Un banco adquirente, como Banco Provincia, procesa tus ventas con tarjeta y negocia el arancel con tu comercio. Un agregador, como Mercado Pago o Ualá, procesa bajo su propia cuenta y fija sus comisiones: suelen ser más altas, pero el alta es más simple y la acreditación más rápida.'
        },
        {
            q: '¿Cada cuánto se actualizan las comisiones en este sitio?',
            a: 'Todas las semanas. Un proceso automático consulta las páginas oficiales de cada entidad los domingos y actualiza los datos si cambiaron. Cada entidad muestra su fecha de verificación y el enlace a la fuente. El <a href="https://github.com/jrusco/monitor-comisiones-bancarias" rel="noopener" target="_blank">código es abierto</a>.'
        },
        {
            q: '¿Qué conviene más, cobrar con QR o con Point?',
            a: `Depende de cómo pague tu cliente. En Mercado Pago, el QR va de ${rateHtml(mpQR)} y el Point cobra ${rateHtml(mpDebit)} en débito.` +
                ` Banco Provincia cobra ${rateHtml(baproQR)} por QR con saldo en cuenta y ${esc(fees.rateLabel(baproDNI))} con Clave DNI${lacksIVA(baproDNI) ? ' (la fuente no publica IVA adicional)' : ''}, que ${fees.CLAVE_DNI_NOT_QR}` +
                ' El QR no necesita lector, pero tu cliente tiene que escanear el código.'
        }
    ].filter(Boolean);

    const faqHtml = faq.map((item, i) => `
            <details class="faq-item"${i === 0 ? ' open' : ''}>
                <summary><h3>${esc(item.q)}</h3></summary>
                <div class="faq-body"><p>${item.a}</p></div>
            </details>`).join('');

    const stripTags = (s) => s.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

    // ---------- JSON-LD ----------
    const summary = verificationSummary(entities);
    const monthLabel = formatMonth(summary.datetime || new Date().toISOString());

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

    // ---------- Fill the markers ----------
    function fill(name, content) {
        const re = new RegExp(`(<!-- build:${name} -->)[\\s\\S]*?(<!-- /build:${name} -->)`);
        if (!re.test(html)) throw new Error(`index.html is missing the build:${name} markers`);
        // Function replacer: content holds "$169"-style amounts that a string
        // replacement would read as capture groups.
        html = html.replace(re, (_, open, close) => `${open}${content}${close}`);
    }

    const updatedText = summary.datetime ? `Actualizado el ${formatDate(summary.datetime)}` : 'Sin fecha de verificación';
    fill('updated', `<time id="globalLastUpdated" datetime="${esc(summary.datetime || '')}">${esc(updatedText)}</time>`);
    fill('results', resultsHtml);
    fill('table', tableHtml);
    fill('faq', faqHtml);
    fill('month', esc(monthLabel));
    // The calculator reads this instead of fetching data.json, so it always
    // matches the prerendered HTML and has no network request to fail.
    fill('data', `<script type="application/json" id="datos">${scriptJson(entities)}</script>`);

    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>Comisiones por cobrar con tarjeta (${esc(monthLabel)}): Mercado Pago, Ualá, Payway</title>`);
    html = html.replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
        () => `<script type="application/ld+json">\n${scriptJson(jsonLd, 2)}\n    </script>`
    );

    return { html, debitCount: fees.options(entities, 'debito').length, faqCount: faq.length, monthLabel };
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
