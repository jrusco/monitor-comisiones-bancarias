#!/usr/bin/env node
// Builds the data-driven parts of index.html from data.json:
// the default calculator results, the unified comparison table, the FAQ
// (visible copy and FAQPage JSON-LD, from one list), the JSON-LD graph, the
// title/description month, the verification dates and the inlined data the
// calculator reads. Each part sits between <!-- build:NAME --> and
// <!-- /build:NAME --> markers, so the script can run again on its own
// output. The page's own CSS and scripts get a ?v= content hash. prerender.test.js
// fails when index.html is not what build() makes from data.json and those files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const fees = require('./fees/index.js');
const { META_DESCRIPTION, SOCIAL_DESCRIPTION, pageTitle } = require('./seo');
const { formatDate, formatMonth, verificationSummary, isStale, markStale, buildTime, verifiedStripHtml } = require('./verification-date');
const { rateHtml } = require('./render-provider-html');
const { unifiedTableHtml, mercadoPagoTablePayload, sourcesHtml, verifiedInnerHtml } = require('./render-home-table');
const { faqPlainTextFromHtml } = require('./faq-plain-text');
const { siteNavHtml, footerNavHtml } = require('./site-nav');
const { OG_IMAGE_HOME } = require('./layout');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://cobrocontarjeta.com.ar/';
const esc = fees.escapeHtml;

// "<" inside a <script> element can close it; < keeps the JSON valid.
const scriptJson = (value, indent) => JSON.stringify(value, null, indent).replace(/</g, '\\u003c');

// _headers caches the CSS and scripts for a day and the HTML not at all, so after a
// deploy a returning visitor could run yesterday's fees.js on today's markup. A hash of
// each file in its URL makes the browser fetch the version this HTML was built with.
// Run this script after npm run build:css and after editing a script the page loads.
function versionAssets(html) {
    return html.replace(/((?:href|src)=")(\/?(?:tailwind\.min\.css|scripts\/[\w-]+\.js))(?:\?v=[^"]*)?"/g, (_, attr, url) => {
        const file = fs.readFileSync(path.join(ROOT, url));
        return `${attr}${url}?v=${crypto.createHash('sha256').update(file).digest('hex').slice(0, 10)}"`;
    });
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

// MODO sets no fee of its own, so it has a FAQ entry and no data.json row (issue 93).
const MODO_FEES_URL = 'https://www.modo.com.ar/ayuda/preguntas-frecuentes/Cu%C3%A1les-son-las-comisiones-para-aceptar-MODO';

// index.html is a function of data.json and the assets it loads, never of the day it is built.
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

    const repsPlain = nameReplacementsPlain(entities);

    // FAQ text: normal spaces so provider names wrap at word boundaries (not mid-word).
    function embedProviderNamesInFaq(fragment) {
        return applyNameReplacements(fragment, repsPlain);
    }

    // Home FAQ visible copy and FAQPage JSON-LD share ASCII spaces only (no U+00A0).
    function faqAsciiHtml(fragment) {
        return embedProviderNamesInFaq(String(fragment)).replace(/\u00a0/g, ' ');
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

    // ---------- Verification ----------
    // Stale means 14 days behind the newest verification in data.json, not
    // behind the clock, so the same data.json always builds the same page.
    // The browser checks again against the visit's date (scripts/app.js).
    const now = buildTime(entities);
    const checked = markStale(entities, now);

    // ---------- Default calculator results ----------
    // The province select is disabled until app.js runs: without JavaScript it does nothing.
    const resultsHtml = fees.resultsHtml(checked, 'debito', fees.DEFAULT_AMOUNT, true, null, { provinceDisabled: true });

    // ---------- Full fee table ----------
    const summary = verificationSummary(entities);
    const tableHtml = unifiedTableHtml(entities, now, summary.datetime);

    // ---------- FAQ (visible + JSON-LD from one list) ----------
    const mpDebit = need('mercadopago', 'Point débito', (c) => /Point/.test(c) && /Débito/.test(c));
    const mpQR = need('mercadopago', 'QR', (c) => c === 'QR');
    const bnaDebit = need('bna', 'débito', (c) => /Débito/.test(c));
    const bnaCredit = need('bna', 'crédito', (c) => /Crédito/.test(c));
    const bnaQR = need('bna', 'QR con transferencias', (c) => /Transferencias/.test(c));
    const isNow = (t) => /inmediat|momento/i.test(t);
    const getnetDebit = need('getnet', 'débito a plazo', (c, t) => c === 'Débito' && !isNow(t));
    const getnetCredit = need('getnet', 'crédito a plazo', (c, t) => c === 'Crédito' && !isNow(t));
    const nxDebit = need('naranjax', 'débito', (c) => /Débito/.test(c));
    const nxCredit = need('naranjax', 'crédito', (c) => /Crédito/.test(c));
    const galDebitNow = need('galicia', 'débito inmediato', (c, t) => /Débito/.test(c) && isNow(t));
    const galDebit = need('galicia', 'débito a plazo', (c, t) => /Débito/.test(c) && !isNow(t));
    const galCreditNow = need('galicia', 'crédito inmediato', (c, t) => /Crédito/.test(c) && isNow(t));
    const galCredit = need('galicia', 'crédito a plazo', (c, t) => /Crédito/.test(c) && !isNow(t));
    const cloverDebit = need('clover', 'débito', (c) => /Débito/.test(c));
    const cloverCredit = need('clover', 'crédito en 1 pago', (c) => /Crédito/.test(c));
    const cloverQR = need('clover', 'QR con transferencias', (c) => /^QR/.test(c));
    const cloverMono = (byId.clover.notes || []).find((n) => /^Monotributistas: 0\s*% en débito/.test(n));
    if (!cloverMono) throw new Error('prerender: no Monotributistas note for "clover" in data.json. Update the Clover FAQ in scripts/prerender.js.');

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
    // One row of a provider whose other rows are exact (Galicia's slower rates).
    const ceilingHtml = (fee) => `hasta ${rateHtml({ ...fee, rate: fee.rate.replace(/\s*\([^)]*máximo[^)]*\)\s*$/i, '') })}`;
    // "1 día hábil" -> "a 1 día hábil"; "Inmediata" -> "inmediata"; "Hasta 18 días" -> "hasta 18 días".
    const whenText = (term) => (/inmediat|momento|^hasta/i.test(term) ? esc(lcFirst(term)) : `a ${esc(term)}`);
    const lower = (s) => esc(s.toLowerCase());

    const creditRank = fees.options(entities, 'credito').map((o) => ({
        rate: fees.optionRateText(o),
        fee: esc(fees.money(fees.calculate(o, fees.DEFAULT_AMOUNT, true).feeMax))
    }));

    // Cuotas sin interés: the providers that publish the cost, cheapest first.
    const cuotasRank = fees.ranking(entities, 'credito-3');
    if (cuotasRank.length < 2) throw new Error('prerender: fewer than 2 providers with a 3-cuotas cost in data.json. Update the cuotas FAQ in scripts/prerender.js.');

    // The single source of the home FAQ. Each answer is 1 to 2 sentences, in
    // HTML already escaped; the visible list and the FAQPage JSON-LD are both
    // made from it, so they cannot drift apart.
    const faq = [
        {
            q: '¿Cuánto cobra Mercado Pago por cobrar con tarjeta de débito?',
            a: `Mercado Pago cobra ${rateHtml(mpDebit)} por ventas con débito en Point, con acreditación ${lower(mpDebit.term)}. Son las comisiones de la provincia de ${esc(fees.DEFAULT_PROVINCE)}: <a href="/mercado-pago/">mirá las de tu provincia</a>.`
        },
        creditRank.length && {
            q: '¿Cuánto me descuentan si cobro con tarjeta de crédito en Argentina?',
            a: `Por una venta de ${fees.money(fees.DEFAULT_AMOUNT)} con crédito te descuentan entre ${creditRank[0].fee} y ${creditRank[creditRank.length - 1].fee}, IVA incluido, según el proveedor y el plazo de acreditación.${creditRank.some((r) => /^hasta /i.test(r.rate)) ? ' «Hasta» es un máximo publicado: tu contrato puede tener una comisión menor.' : ''}`
        },
        {
            q: '¿Cuánto cobran de comisión por ofrecer cuotas sin interés?',
            a: `Por una venta con crédito en 3 cuotas, el costo publicado va de ${esc(fees.rateText(cuotasRank[0]))} a ${esc(fees.rateText(cuotasRank[cuotasRank.length - 1]))} + IVA, según el proveedor. Suma la comisión y el costo financiero: tu cliente no paga interés.`
        },
        {
            q: '¿Cuáles son las comisiones de Payway si adherís por Banco Nación?',
            a: `Payway cobra ${rateHtml(bnaDebit)} en débito y ${rateHtml(bnaCredit)} en crédito, sus comisiones máximas públicas. Banco Nación no publica una comisión propia: ofrece terminales Payway. <a href="/payway/">Ver todas las comisiones de Payway</a>.`
        },
        {
            q: '¿Cuánto cobra Getnet por cobrar con débito y crédito?',
            a: `Getnet cobra hasta ${rateHtml(getnetDebit)} en débito ${whenText(getnetDebit.term)} y hasta ${rateHtml(getnetCredit)} en crédito ${whenText(getnetCredit.term)}: son máximos publicados y tu contrato puede tener una comisión menor. <a href="/getnet/">Ver todas las comisiones de Getnet</a>.`
        },
        {
            q: '¿Cuánto cobra Naranja X por cobrar con débito y crédito?',
            a: `Naranja X cobra ${rateHtml(nxDebit)} en débito y ${rateHtml(nxCredit)} en crédito con Tap o QR desde su app, con acreditación ${lower(nxDebit.term)}. <a href="/naranja-x/">Más sobre Naranja X</a>.`
        },
        {
            q: '¿Cuánto cobra Banco Galicia por cobrar con débito y crédito?',
            a: `Con Nave, Galicia cobra ${rateHtml(galDebitNow)} en débito y ${rateHtml(galCreditNow)} en crédito con acreditación ${lower(galDebitNow.term)}; a plazo, cobra ${ceilingHtml(galDebit)} en débito (${whenText(galDebit.term)}) y ${ceilingHtml(galCredit)} en crédito (${whenText(galCredit.term)}), máximos publicados. Nave necesita una cuenta en Banco Galicia.`
        },
        {
            q: '¿Banco Galicia o Mercado Pago: cuál conviene?',
            a: `Con acreditación en el momento, ${cheaper(galDebitNow, mpDebit, 'Galicia', 'Mercado Pago', isCap('galicia', galDebitNow), false)} en débito: ${rateHtml(galDebitNow)} contra ${rateHtml(mpDebit)}. Elegí Galicia si ya tenés cuenta ahí, porque Nave la necesita; Mercado Pago no la pide y cobra según tu provincia (<a href="/mercado-pago/">ver las comisiones de tu provincia</a>).`
        },
        {
            q: '¿Cuánto cobra Clover de comisión por cobrar con débito, crédito y QR?',
            a: `Clover cobra ${rateHtml(cloverDebit)} en débito, con acreditación ${whenText(cloverDebit.term)}, y ${rateHtml(cloverCredit)} en crédito en 1 pago, con acreditación ${whenText(cloverCredit.term)}. ${esc(cloverMono.match(/^[^,.]*/)[0])}. <a href="/clover/">Ver comisiones de Clover</a>.`
        },
        {
            // MODO sets no fee of its own: the figures are Payway's and Clover's QR rows.
            q: '¿Cuánto cobra MODO de comisión a los comercios?',
            a: `MODO no cobra comisión propia: pagás la que cobra tu procesadora por los pagos con QR. Con QR por transferencias, Payway cobra ${capHtml('bna', bnaQR)} y Clover ${capHtml('clover', cloverQR)} (<a href="${MODO_FEES_URL}" rel="noopener" target="_blank">comisiones para aceptar MODO</a>).`
        },
        {
            q: '¿Qué conviene más, cobrar con QR o con Point?',
            a: `Depende de cómo te pague tu cliente: el QR es más barato cuando paga con saldo en cuenta. Con tarjeta, el QR cuesta parecido al Point: en Mercado Pago, ${rateHtml(mpQR)} contra ${rateHtml(mpDebit)} en débito con Point.`
        }
    ].filter(Boolean);

    // Visible copy and JSON-LD share ASCII spaces only (no U+00A0), and the
    // provider names in them wrap at word boundaries.
    const faqEntries = faq.map((item) => ({
        question: faqAsciiHtml(esc(item.q)),
        answer: faqAsciiHtml(item.a)
    }));
    const faqHtml = faqEntries.map(({ question, answer }) => `
            <div class="qa">
                <h3>${question}</h3>
                <p>${answer}</p>
            </div>`).join('');

    // ---------- JSON-LD ----------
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
                spatialCoverage: { '@type': 'Place', name: 'Argentina' },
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
                mainEntity: faqEntries.map(({ question, answer }) => ({
                    '@type': 'Question',
                    name: faqPlainTextFromHtml(question),
                    acceptedAnswer: { '@type': 'Answer', text: faqPlainTextFromHtml(answer) },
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
    fill('updated', `<time id="globalLastUpdated"${summary.datetime ? ` datetime="${esc(summary.datetime)}"` : ''}>${verifiedStripHtml(summary.datetime, staleCount)}</time>`);
    fill('sources', sourcesHtml(entities));
    // No verified date in the home header: the sources strip carries it (issue 185).
    fill('site-nav', siteNavHtml({ currentId: 'home' }));
    fill('footer-nav', footerNavHtml({ currentId: 'home' }));
    fill('results', resultsHtml);
    fill('heading', esc(fees.resultsHeading(checked, 'debito')));
    fill('answer', fees.answerHtml(checked, 'debito', fees.DEFAULT_AMOUNT, true));
    fill('chart-caption', fees.chartCaptionHtml('debito', fees.DEFAULT_AMOUNT, true));
    fill('chart', fees.chartBarsHtml(checked, 'debito', fees.DEFAULT_AMOUNT, true));
    fill('chart-spread', fees.chartSpreadHtml(checked, 'debito', fees.DEFAULT_AMOUNT, true));
    fill('cta', `Ver los ${entities.length} proveedores`);
    fill('province', esc(fees.provinceLabel(fees.DEFAULT_PROVINCE)));
    fill('title', esc(fees.resultsTitle('debito', fees.DEFAULT_AMOUNT, true)));
    fill('table', tableHtml);
    fill('faq', faqHtml);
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
    fill(
        'lead',
        `Compará las comisiones oficiales de ${entities.length} formas de cobro, incluidas las terminales posnet, actualizadas a ${monthLabel}.`,
    );
    fill(
        'comparacion-lead',
        'Comisiones publicadas por cada entidad, más 21&nbsp;% de IVA, y cuándo te acreditan la plata.',
    );
    fill('footer-verified', verifiedInnerHtml(summary.datetime));
    // The calculator reads this instead of fetching data.json, so it always
    // matches the prerendered HTML and has no network request to fail.
    fill('data', `<script type="application/json" id="datos">${scriptJson(entities)}</script>
    <script type="application/json" id="provincias-tabla">${scriptJson(mercadoPagoTablePayload(entities))}</script>`);

    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(pageTitle(monthLabel))}</title>`);
    const imageAlt = `cobrocontarjeta.com.ar: ¿Cuánto te cobran por vender con tarjeta? Logos de ${entityList}.`;
    html = html.replace(/<meta property="og:site_name" content="[^"]*">/, '<meta property="og:site_name" content="cobrocontarjeta.com.ar">');
    html = html.replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${OG_IMAGE_HOME}">`);
    html = html.replace(/<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${OG_IMAGE_HOME}">`);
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

    html = versionAssets(html);

    return { html, debitCount: fees.ranking(entities, 'debito').length, faqCount: faq.length, monthLabel };
}

module.exports = { build };

if (require.main === module) {
    const entities = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
    const htmlPath = path.join(ROOT, 'index.html');
    const out = build(entities, fs.readFileSync(htmlPath, 'utf8'));
    fs.writeFileSync(htmlPath, out.html, 'utf8');
    console.log(`✓ index.html: ${out.debitCount} débito results, ${entities.length} providers, ${out.faqCount} FAQ entries, month "${out.monthLabel}"`);

}
