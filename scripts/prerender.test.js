const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { build } = require('./prerender');
const { META_DESCRIPTION, SOCIAL_DESCRIPTION, pageTitle } = require('./seo');
const { formatDate, formatMonth, verificationSummary, isStale, buildTime } = require('./verification-date');
const { faqPlainTextFromHtml, FAQ_FORBIDDEN_NBSP_IN_HTML_RE } = require('./faq-plain-text');

const root = path.join(__dirname, '..');
const readData = () => JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const readHtml = () => fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('home title and meta description match SEO sign-off', () => {
    const data = readData();
    const html = readHtml();
    const summary = verificationSummary(data);
    const monthLabel = formatMonth(summary.datetime || new Date().toISOString());
    assert.ok(html.includes(`<title>${pageTitle(monthLabel)}</title>`));
    assert.ok(html.includes(`<meta name="description" content="${META_DESCRIPTION}">`));
    assert.ok(html.includes(`<meta property="og:description" content="${SOCIAL_DESCRIPTION}">`));
    assert.ok(html.includes(`<meta name="twitter:description" content="${SOCIAL_DESCRIPTION}">`));
    const headerWhen = formatDate(summary.datetime);
    assert.ok(headerWhen && html.includes(headerWhen), 'title month and verification date share verificationSummary.datetime');
});

test('index.html has no banned brand variants in visible copy', () => {
    const html = readHtml()
        .replace(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/, '')
        .replace(/<p class="provider-type">[^<]*<\/p>/g, '');
    const banned = [
        'Cobro con Tarjeta Argentina',
        'Monitor de Comisiones Bancarias',
    ];
    for (const phrase of banned) {
        assert.doesNotMatch(html, new RegExp(phrase.replace(/[()]/g, '\\$&')));
    }
    assert.match(html, /comisiones de Payway si adherís por Banco Nación/);
});

test('index.html matches what prerender builds from data.json', () => {
    const html = readHtml();
    assert.ok(
        build(readData(), html).html === html,
        'index.html is out of date with data.json. Run: node scripts/prerender.js'
    );
});

// _headers caches CSS and scripts for a day while the HTML revalidates. Without a version
// in the URL, a returning visitor runs the old fees.js on the new markup after a deploy.
test('every stylesheet and script of the home has its content hash in the URL (issue 185)', () => {
    const html = readHtml();
    const urls = [...html.matchAll(/<(?:link rel="stylesheet" href|script [^>]*?src)="([^"]+)"/g)].map((m) => m[1]).filter((url) => !/^https:/.test(url));
    const versions = Object.fromEntries(urls.map((url) => url.replace(/^\//, '').split('?v=')));
    assert.deepEqual(Object.keys(versions).sort(), [
        'scripts/app.js', 'scripts/fees.js', 'scripts/province-memory.js', 'scripts/site-menu.js', 'scripts/verification-date.js', 'tailwind.min.css'
    ]);
    for (const [file, version] of Object.entries(versions)) {
        const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
        assert.equal(version, hash.slice(0, 10), `${file} changed after index.html was built. Run: node scripts/prerender.js`);
    }
    // A page built with an older version, or with none, gets the current one.
    for (const old of ['?v=0000000000', '']) {
        assert.ok(build(readData(), html.replace(/\?v=[0-9a-f]{10}/g, old)).html === html, `from "${old}"`);
    }
});

test('home header gets the same menu and desktop nav as secondary pages (#94, #183)', () => {
    const { html } = build(readData(), readHtml());
    assert.match(html, /<!-- build:site-nav -->\s*<details class="site-menu">/);
    assert.match(html, /<nav class="site-nav" aria-label="Secciones">/);
    assert.match(html, /<a href="\/" aria-current="page">Calculadora<\/a>/);
    assert.match(html, /<a href="\/guia\/">Guía de costos<\/a>/);
    assert.match(html, /<a href="\/cambios\/">Registro de cambios<\/a>/);
});

test('the Dataset spatialCoverage uses Place, not Country (issue 135)', () => {
    const { html } = build(readData(), readHtml());
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const dataset = ld['@graph'].find((n) => n['@type'] === 'Dataset');
    assert.equal(dataset.spatialCoverage['@type'], 'Place');
    assert.equal(dataset.spatialCoverage.name, 'Argentina');
});

test('the results list is not a live region; the status and error elements exist', () => {
    const html = readHtml();
    const list = html.match(/<tbody[^>]*id="resultados"[^>]*>/);
    assert.ok(list, '#resultados exists');
    assert.doesNotMatch(list[0], /aria-live/);
    const status = html.match(/<[^>]*id="resultados-estado"[^>]*>/);
    assert.ok(status, '#resultados-estado exists');
    assert.match(status[0], /role="status"/);
    assert.match(html, /id="monto-error"/);
});

test('scraped rate text is escaped in the FAQ and cannot close the JSON-LD script', () => {
    const data = readData();
    const mp = data.find((e) => e.id === 'mercadopago');
    const fee = mp.fees.find((f) => /Point/.test(f.concept) && /Débito/.test(f.concept));
    fee.rate = '</script><img src=x onerror=alert(1)>%';

    const { html } = build(data, readHtml());
    assert.doesNotMatch(html, /<img src=x/);
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ld, 'JSON-LD block is intact');
    const faq = JSON.parse(ld[1])['@graph'].find((n) => n['@type'] === 'FAQPage');
    assert.match(faq.mainEntity[0].acceptedAnswer.text, /<\/script><img src=x/);
});

test('built HTML and JSON-LD use display names, not canonical Payway or Ualá (Bis) labels', () => {
    const { html } = build(readData(), readHtml());
    const withoutData = html.replace(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/, '');
    const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    assert.doesNotMatch(withoutData, /Ualá \(Bis\)/);
    assert.doesNotMatch(withoutData, /Payway \(vía BNA\)/);
    assert.doesNotMatch(jsonLd, /Ualá \(Bis\)/);
    assert.doesNotMatch(jsonLd, /Payway \(vía BNA\)/);
    assert.match(withoutData, /Ualá Bis/);
    const datos = html.match(/<script type="application\/json" id="datos">([\s\S]*?)<\/script>/)[1];
    assert.match(datos, /"name":"Payway \(vía BNA\)"/);
});

test('og:image and twitter:image point at the same 1200x630 PNG in the repo', () => {
    const html = readHtml();
    const meta = (attr, name) => {
        const m = html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]+)"`));
        assert.ok(m, `missing ${name}`);
        return m[1];
    };
    const og = meta('property', 'og:image');
    assert.equal(meta('name', 'twitter:image'), og);
    const png = fs.readFileSync(path.join(root, path.basename(new URL(og).pathname)));
    assert.equal(png.readUInt32BE(16), Number(meta('property', 'og:image:width')));
    assert.equal(png.readUInt32BE(20), Number(meta('property', 'og:image:height')));
    assert.ok(
        png.equals(fs.readFileSync(path.join(root, 'og-image-v5.png'))),
        'og-image-v5.png must match the current preview. Run: node scripts/render-og-image.js'
    );
});

test('the sources strip carries the verification date, and says so when there is none (issue 185)', () => {
    const updated = (data) => build(data, readHtml()).html.match(/<!-- build:updated -->([\s\S]*?)<!-- \/build:updated -->/)[1];
    // Fixed dates, so a source that is stale in data.json this week changes nothing here:
    // first every source on the same day, then one of them past the 14-day check.
    const dated = readData().map((e) => ({ ...e, lastUpdated: '2026-11-30T12:00:00.000Z' }));
    assert.ok(updated(dated).endsWith(`>verificadas el <span class="updated-date">${formatDate('2026-11-30T12:00:00.000Z')}</span></time>`));
    dated[0].lastUpdated = '2026-11-10T12:00:00.000Z';
    assert.ok(updated(dated).endsWith(`>verificadas el <span class="updated-date">${formatDate('2026-11-10T12:00:00.000Z')}</span><span class="site-stale"> · 1 fuente sin verificar</span></time>`));

    const none = updated(readData().map((e) => ({ ...e, lastUpdated: undefined })));
    assert.equal(none, '<time id="globalLastUpdated">sin fecha de verificación</time>');
});

test('the new providers rank in every calculator tab (issue 62)', () => {
    const fees = require('./fees');
    const data = readData();
    for (const type of ['debito', 'credito', 'qr']) {
        const ids = new Set(fees.options(data, type).map((o) => o.entityId));
        for (const id of ['getnet', 'galicia', 'clover']) assert.ok(ids.has(id), `${id} missing from the ${type} ranking`);
    }
});

test('the calculator offers 1 pago, 3, 6 and 12 cuotas, with no Cuotas payment type (issue 91)', () => {
    const html = readHtml();
    const medios = [...html.matchAll(/name="medio" value="(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(medios, ['debito', 'credito', 'qr']);
    const counts = [...html.matchAll(/name="cuotas" value="(\d+)"( checked)?/g)].map((m) => m[1] + (m[2] || ''));
    assert.deepEqual(counts, ['1 checked', '3', '6', '12']);
});

const homeLd = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const homeFaqLd = (html) => homeLd(html)['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
const faqRegion = (html) => html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
const tableRow = (html, id) => html.match(new RegExp(`<tr role="row" id="entidad-${id}"[\\s\\S]*?</tr>`))[0];
const ENTITY_ORDER = ['bna', 'bapro', 'mercadopago', 'uala', 'getnet', 'naranjax', 'galicia', 'clover'];
const flat = (s) => s.replace(/ /g, ' ');

test('the home has the ranked table and one unified table: no <details>, no FAQ tables, one row per entity (issues 158, 185)', () => {
    const html = readHtml();
    assert.equal((html.match(/<table\b/g) || []).length, 2);
    assert.equal((html.match(/<table class="rank" role="table"/g) || []).length, 1);
    assert.equal((html.match(/<table class="u-table" role="table">/g) || []).length, 1);
    // The only <details> on the home are the two header menus (issue 183).
    const body = html.replace(/<header class="site-header">[\s\S]*?<\/header>/, '');
    assert.equal((body.match(/<details\b/g) || []).length, 0);
    assert.equal((html.match(/class="faq-table/g) || []).length, 0);
    assert.equal((html.match(/<article class="provider/g) || []).length, 0);
    const section = html.match(/<section[^>]*id="todas"[\s\S]*?<\/section>/)[0];
    assert.match(section, /<!-- build:table -->/);
    const rows = [...html.matchAll(/<tr role="row" id="entidad-([a-z]+)" data-entity="([a-z]+)" data-updated="[^"]+">/g)];
    assert.deepEqual(rows.map((m) => m[1]), ENTITY_ORDER);
    assert.deepEqual(rows.map((m) => m[2]), ENTITY_ORDER);
    assert.equal(rows.length, readData().length);
    assert.match(html, /<th scope="col" role="columnheader">3 cuotas sin interés<\/th>/);
});

test('table rows link the topic pages that exist, and only those (issue 158)', () => {
    const html = readHtml();
    const linked = { bna: '/payway/', mercadopago: '/mercado-pago/', uala: '/uala-bis/', getnet: '/getnet/', naranjax: '/naranja-x/' };
    for (const id of ENTITY_ORDER) {
        const head = tableRow(html, id).match(/<th scope="row"[\s\S]*?<\/th>/)[0];
        if (linked[id]) assert.ok(head.includes(`<a class="u-name" href="${linked[id]}">`), `${id} links ${linked[id]}`);
        else assert.doesNotMatch(head, /<a class="u-name"/, `${id} has no topic page`);
    }
});

test('table rows carry each entity caveat, read from data.json (issue 158)', () => {
    const html = readHtml();
    assert.match(tableRow(html, 'mercadopago'), /Comisiones de la provincia de Buenos Aires: <a href="#tu-provincia">elegí la tuya<\/a>\./);
    assert.match(flat(tableRow(html, 'bapro')), /Clave DNI 0,6 % sin IVA adicional publicado, en el momento\./);
    assert.match(tableRow(html, 'galicia'), /Nave necesita cuenta en Banco Galicia\./);
    const clover = tableRow(html, 'clover');
    assert.match(flat(clover), /Monotributistas: 0 % en débito\./);
    assert.match(clover, /<a href="\/clover\/">Ver comisiones de Clover<\/a>/);
    const payway = tableRow(html, 'bna');
    assert.match(flat(payway), /Monotributistas: 0 % en débito\./);
    // A caveat whose source row disappears fails the build instead of vanishing.
    const data = readData();
    const cloverRow = data.find((e) => e.id === 'clover');
    cloverRow.notes = cloverRow.notes.filter((n) => !/^Monotributistas/.test(n));
    assert.throws(() => build(data, html), /no Monotributistas note for "clover"/);
    const paywayData = readData();
    const paywayRow = paywayData.find((e) => e.id === 'bna');
    paywayRow.notes = paywayRow.notes.filter((n) => !/^Monotributistas/.test(n));
    assert.throws(() => build(paywayData, html), /no Monotributistas note for "bna"/);
});

test('the Payway row says its rates are maximums, with its notes and no Banco Nación logo (issue 66)', () => {
    const payway = readData().find((e) => e.id === 'bna');
    assert.equal(payway.ratesAreMaximum, true, 'data.json bna must keep ratesAreMaximum');
    assert.doesNotMatch(payway.logoUrl || '', /bna/i);
    const html = readHtml();
    const row = flat(tableRow(html, 'bna'));
    assert.match(row, /<span class="u-rate">hasta 1,4 a 1,6 %<\/span><span class="u-sub">según marca, en 1 día hábil<\/span>/);
    assert.match(row, /<span class="u-rate">hasta 2 %<\/span>/);
    assert.match(row, /<span class="u-rate">hasta 0,8 %<\/span>/);
    assert.doesNotMatch(html, /logos\/bna\.svg/);
    assert.match(html, /«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor/);
    // The FAQ and its JSON-LD do not state the ceiling as the fee, nor Clave DNI as QR (issue 68).
    const payFaq = homeFaqLd(html).find((q) => /Payway/.test(q.name)).acceptedAnswer.text;
    assert.match(payFaq, /1,4 a 1,6 % \+ IVA \(según marca\) en débito y 2 % \+ IVA en crédito, sus comisiones máximas públicas/);
    assert.doesNotMatch(faqRegion(html), /Payway \(vía BNA\)/);
});

test('a rate note such as "según marca" sits under the number, not inside it', () => {
    assert.match(flat(readHtml()), /<span class="u-rate">hasta 1,4 a 1,6 %<\/span><span class="u-sub">según marca/);
});

test('the home lead counts providers and keeps generic posnet as plain prose (issue 104, #173)', () => {
    const data = readData();
    const summary = verificationSummary(data);
    const monthLabel = formatMonth(summary.datetime || new Date().toISOString());
    const html = build(data, readHtml()).html;
    const lead = html.match(/<p class="lead"><!-- build:lead -->([\s\S]*?)<!-- \/build:lead -->/)?.[1] ?? '';
    assert.equal(lead, `Compará las comisiones oficiales de ${data.length} formas de cobro, incluidas las terminales posnet, actualizadas a ${monthLabel}.`);
    assert.doesNotMatch(lead, /<a\b|Payway|Mercado|tasas oficiales/);
});

test('the date is under the full table and in the footer; the sources strip has its own (issues 158, 185)', () => {
    const summary = verificationSummary(readData());
    const html = readHtml();
    const when = formatDate(summary.datetime);
    assert.equal((html.match(/<time class="verified-date"/g) || []).length, 2);
    assert.equal((html.match(/id="globalLastUpdated"/g) || []).length, 1);
    assert.match(html, new RegExp(`Verificado el <time class="verified-date" datetime="[^"]+">${when}</time>`));
});

test('a FAQ fee that no longer matches fails the build instead of dropping the answer', () => {
    const data = readData();
    const nx = data.find((e) => e.id === 'naranjax');
    nx.fees = nx.fees.filter((f) => !/Crédito/.test(f.concept));
    assert.throws(() => build(data, readHtml()), /no crédito fee for "naranjax"/);
});

test('the FAQ reads settlement terms from data.json', () => {
    const data = readData();
    data.find((e) => e.id === 'mercadopago').fees.find((f) => /Point/.test(f.concept) && /Débito/.test(f.concept)).term = '24 hs';
    const { html } = build(data, readHtml());
    assert.match(homeFaqLd(html)[0].acceptedAnswer.text, /con acreditación 24 hs/);
});

test('the home shows no legacy tasa/arancel/tarifa wording (issue 119)', () => {
    let html = readHtml().replace(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/, '');
    html = html.replace(/https?:\/\/[^\s"<>]+/g, '');
    const hits = [...html.matchAll(/\b(tasas?|arancel(es)?|tarifas?)\b/gi)].map((m) => m[0]);
    assert.deepEqual(hits, [], 'comisiones everywhere: no tasa, arancel or tarifa in published HTML');
});

test('the home FAQ is 11 plain Q&A pairs, 1:1 with FAQPage JSON-LD, ASCII spaces only (issue 158)', () => {
    const { html } = build(readData(), readHtml());
    const region = faqRegion(html);
    const questions = [...region.matchAll(/<div class="qa">\s*<h3>([\s\S]*?)<\/h3>/g)].map((m) => m[1]);
    const answers = [...region.matchAll(/<h3>[\s\S]*?<\/h3>\s*<p>([\s\S]*?)<\/p>\s*<\/div>/g)].map((m) => m[1]);
    assert.equal(questions.length, 11);
    assert.equal(answers.length, 11);
    assert.doesNotMatch(region, /<details|<summary|<table|faq-lead/);
    const ld = homeFaqLd(html);
    assert.equal(ld.length, 11);
    for (let i = 0; i < 11; i++) {
        assert.doesNotMatch(questions[i], FAQ_FORBIDDEN_NBSP_IN_HTML_RE, `FAQ question ${i} HTML must not contain nbsp`);
        assert.doesNotMatch(answers[i], FAQ_FORBIDDEN_NBSP_IN_HTML_RE, `FAQ answer ${i} HTML must not contain nbsp`);
        assert.equal(ld[i].name, faqPlainTextFromHtml(questions[i]), `FAQ question ${i}`);
        assert.equal(ld[i].acceptedAnswer.text, faqPlainTextFromHtml(answers[i]), `FAQ answer ${i}`);
        assert.doesNotMatch(ld[i].name, / /);
        assert.doesNotMatch(ld[i].acceptedAnswer.text, / |</);
    }
});

test('Getnet and Galicia have FAQ entries with rates and links (issue 62)', () => {
    const { html } = build(readData(), readHtml());
    const faq = homeFaqLd(html);
    const answer = (re) => {
        const q = faq.find((item) => re.test(item.name));
        assert.ok(q, `no FAQ question matching ${re}`);
        return q.acceptedAnswer.text;
    };
    // Getnet publishes ceilings: the answer says "hasta", never the bare rate.
    assert.match(answer(/cobra Getnet/), /^Getnet cobra hasta [\d,]+ % \+ IVA en débito a 1 día hábil y hasta [\d,]+ % \+ IVA en crédito a 8 días hábiles: son máximos publicados/);
    assert.match(answer(/cobra Banco Galicia/), /máximos publicados/);
    assert.match(answer(/cobra Banco Galicia/), /Nave necesita una cuenta en Banco Galicia/);
    assert.match(answer(/Galicia o Mercado Pago/), /Galicia es más barato en débito: [\d,]+ % \+ IVA contra [\d,]+ % \+ IVA/);
    const region = faqRegion(html);
    assert.match(region, /href="\/getnet\/">Ver todas las comisiones de Getnet<\/a>/);
    const sources = html.match(/<ul class="sources"[\s\S]*?<\/ul>/)[0];
    for (const url of ['https://www.getnet.net/ar/aranceles', 'https://www.galicia.ar/empresas/tarjetas-y-cuentas/cuenta-comercio/nave']) {
        assert.ok(sources.includes(`href="${url}"`), `sources link ${url}`);
    }
});

test('Naranja X has FAQ entries with rates and a link (issue 79)', () => {
    const { html } = build(readData(), readHtml());
    const faq = homeFaqLd(html);
    const nxRate = faq.find((q) => /cobra Naranja X/.test(q.name));
    assert.ok(nxRate, 'Naranja X rate FAQ');
    assert.match(nxRate.acceptedAnswer.text, /Naranja X cobra 1,2 % \+ IVA en débito y 4,5 % \+ IVA en crédito/);
    assert.match(faqRegion(html), /href="\/naranja-x\/">Más sobre Naranja X<\/a>/);
    assert.ok(nxRate.acceptedAnswer.text.includes('Más sobre Naranja X'));
    assert.ok(html.match(/<ul class="sources"[\s\S]*?<\/ul>/)[0].includes('href="https://www.naranjax.com/codigo-qr-comercios"'));
});

test('Clover has a FAQ entry with rates, and its row has its logo-free name and source (issue 93)', () => {
    const { html } = build(readData(), readHtml());
    const rate = homeFaqLd(html).find((q) => q.name === '¿Cuánto cobra Clover de comisión por cobrar con débito, crédito y QR?');
    assert.ok(rate, 'Clover rate FAQ');
    assert.match(rate.acceptedAnswer.text, /^Clover cobra 1 % \+ IVA en débito, con acreditación a 1 día hábil, y 1,8 % \+ IVA en crédito en 1 pago, con acreditación a 8 días hábiles/);
    assert.match(rate.acceptedAnswer.text, /Monotributistas: 0\s% en débito/);
    assert.match(faqRegion(html), /href="\/clover\/">Ver comisiones de Clover<\/a>/);
    assert.doesNotMatch(faqRegion(html), />Tasas de Clover</);
    assert.ok(html.match(/<ul class="sources"[\s\S]*?<\/ul>/)[0].includes('href="https://ar.clover.com/clover-app/"'));
    assert.doesNotMatch(flat(tableRow(html, 'clover')), /máximo|hasta/i, 'Clover publishes exact rates, not ceilings');
});

test('the crédito FAQ names a range in pesos and keeps "Hasta" as a published maximum (PR #117)', () => {
    const { html } = build(readData(), readHtml());
    const q = '¿Cuánto me descuentan si cobro con tarjeta de crédito en Argentina?';
    const entry = homeFaqLd(html).find((e) => e.name === q);
    assert.match(entry.acceptedAnswer.text, /^Por una venta de \$100\.000 con crédito te descuentan entre \$\d\.\d{3} y \$\d\.\d{3}, IVA incluido/);
    const sentence = '«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor.';
    assert.equal(entry.acceptedAnswer.text.split(sentence).length - 1, 1, 'once in the JSON-LD');
    const visible = flat(faqRegion(html)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.ok(visible.includes(sentence), 'visible in the FAQ');
    // With no "hasta" row there is nothing to explain.
    const data = readData();
    for (const e of data) for (const f of e.fees || []) f.rate = String(f.rate).replace(/^hasta\s+/i, '').replace(/\s*\([^)]*máximo[^)]*\)\s*$/i, '');
    for (const e of data) if (e.ratesAreMaximum) e.ratesAreMaximum = false;
    const plain = homeFaqLd(build(data, readHtml()).html).find((e) => e.name === q).acceptedAnswer.text;
    assert.doesNotMatch(plain, /«Hasta» es un máximo publicado/);
});

test('a published ceiling keeps its "hasta" label in the table (issue 62)', () => {
    const html = flat(readHtml()).replace(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/, '');
    assert.match(tableRow(html, 'getnet'), /<span class="u-rate">hasta 2 %<\/span>/);
    assert.match(tableRow(html, 'galicia'), /<span class="u-rate">hasta 1,8 %<\/span><span class="u-sub">hasta 18 días hábiles<\/span>/);
    assert.doesNotMatch(html, /\(máximo publicado\)/);
});

test('MODO has a FAQ entry built from the Payway and Clover rows, and no row (issue 93)', () => {
    const data = readData();
    assert.ok(!data.some((e) => /modo/i.test(e.id) || /\bMODO\b/.test(e.name)), 'MODO must not be a data.json row');
    const modoAnswer = (html) => homeFaqLd(html).find((q) => q.name === '¿Cuánto cobra MODO de comisión a los comercios?').acceptedAnswer.text;
    assert.match(modoAnswer(readHtml()), /^MODO no cobra comisión propia: pagás la que cobra tu procesadora/);
    assert.match(modoAnswer(readHtml()), /\(comisiones para aceptar MODO\)\.$/);
    data.find((e) => e.id === 'bna').fees.find((f) => /Transferencias/.test(f.concept)).rate = '0.71% + IVA';
    data.find((e) => e.id === 'clover').fees.find((f) => /^QR/.test(f.concept)).rate = '0.72% + IVA';
    assert.match(modoAnswer(build(data, readHtml()).html), /Payway cobra hasta 0,71\s% \+ IVA y Clover 0,72\s% \+ IVA/);
});

test('a provider past the 14-day check is flagged in the page source, without JS (issue 82)', () => {
    const data = readData();
    const newest = Math.max(...data.map((e) => Date.parse(e.lastUpdated)));
    // Banco Provincia ranks first in débito today; make it 15 days old.
    data.find((e) => e.id === 'bapro').lastUpdated = new Date(newest - 15 * 24 * 60 * 60 * 1000).toISOString();
    const { html } = build(data, readHtml());

    const head = tableRow(html, 'bapro').match(/<th scope="row"[\s\S]*?<\/th>/)[0];
    assert.match(head, /<span class="u-sub provider-stale">No pudimos verificar estas comisiones desde el \d{1,2} de [a-z]{3,4}\.? de \d{4}\. Confirmalas en la fuente oficial\.<\/span>/);
    const results = html.match(/<!-- build:results -->[\s\S]*?<!-- \/build:results -->/)[0];
    const row = results.match(/<tr role="row" class="result-row[^"]*" data-entity="bapro">[\s\S]*?<\/tr>/)[0];
    assert.match(row, /Sin verificar desde el/);
    assert.doesNotMatch(row, /Menor costo/);
    // Exactly the stale rows are flagged: Banco Provincia, plus any source that is
    // already past the check in data.json. The strip counts the same ones.
    const stale = data.filter((e) => isStale(e.lastUpdated, buildTime(data))).map((e) => e.id);
    assert.ok(stale.includes('bapro'));
    assert.deepEqual(data.map((e) => e.id).filter((id) => tableRow(html, id).includes('provider-stale')), stale);
    assert.equal((html.match(/provider-stale/g) || []).length, stale.length);
    assert.match(html, new RegExp(`<span class="site-stale"> · ${stale.length} fuentes? sin verificar</span>`));
    // The inlined data has no marker.
    assert.doesNotMatch(html.match(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/)[0], /unverified/);
    assert.doesNotMatch(homeLd(html)['@graph'].map((n) => JSON.stringify(n)).join(''), /provider-stale/);
});

test('Mercado Pago says which province the page shows and links to the province select (issue 92)', () => {
    const html = readHtml();
    assert.match(tableRow(html, 'mercadopago'), /Comisiones de la provincia de Buenos Aires: <a href="#tu-provincia">elegí la tuya<\/a>\./);
    assert.doesNotMatch(html, /son de la provincia de Buenos Aires/, 'old FAQ notes must be gone');
    assert.doesNotMatch(html, /Las tasas de Mercado/, 'the old wording must be gone');
    const debitFaq = homeFaqLd(html).find((q) => q.name === '¿Cuánto cobra Mercado Pago por cobrar con tarjeta de débito?');
    assert.match(debitFaq.acceptedAnswer.text, /Son las comisiones de la provincia de Buenos Aires: mirá las de tu provincia\./);
    assert.match(faqRegion(html), /href="\/mercado-pago\/">mirá las de tu provincia<\/a>/);
    // The province picker lives in the Mercado Pago result row, not in a settings block.
    assert.doesNotMatch(html, /province-field|provincia-ayuda|build:provinces/);
    const select = html.match(/<select id="tu-provincia"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(select && /disabled/.test(select[0]), 'the select is disabled until app.js runs');
    assert.equal((select[1].match(/<option /g) || []).length, 24);
    // The province reads "Provincia de Buenos Aires" and the city "CABA", right after it.
    assert.match(select[1], /^<option value="Buenos Aires" selected>Provincia de Buenos Aires<\/option><option value="Ciudad de Buenos Aires">CABA<\/option><option value="Catamarca">/);
    // The rest is alphabetical by visible label.
    assert.match(select[1], /<option value="Chubut">Chubut<\/option><option value="Córdoba">/);
    const results = html.match(/<!-- build:results -->([\s\S]*?)<!-- \/build:results -->/)[1];
    const mpRow = results.split('<tr ').find((tr) => tr.includes('data-entity="mercadopago"'));
    assert.match(mpRow, /<label for="tu-provincia">Tu provincia:<\/label> <span class="province-inline"><select id="tu-provincia"/);
    assert.equal((results.match(/id="tu-provincia"/g) || []).length, 1, 'one picker, in the Mercado Pago row only');
});

test('the home Mercado Pago table row has a province payload matching the default row', () => {
    const html = readHtml();
    const payload = JSON.parse(html.match(/<script type="application\/json" id="provincias-tabla">([\s\S]*?)<\/script>/)[1]);
    assert.equal(payload.default, 'Buenos Aires');
    assert.equal(Object.keys(payload.provinces).length, 24);
    const row = tableRow(html, 'mercadopago');
    const cells = [...row.matchAll(/<td role="cell">([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    assert.deepEqual(payload.provinces['Buenos Aires'].cells, cells);
    assert.equal(payload.provinces['Buenos Aires'].caveat, 'Comisiones de la provincia de Buenos Aires: <a href="#tu-provincia">elegí la tuya</a>.');
    assert.equal(payload.provinces['Chaco'].caveat, 'Comisiones de Chaco: <a href="#tu-provincia">elegí la tuya</a>.');
    assert.match(payload.provinces['Chaco'].cells[0], /2,94/);
    assert.match(payload.provinces['Chaco'].cells[3], /14,62/);
    assert.match(row, /<span class="u-sub u-sub-province">Comisiones de la provincia de Buenos Aires: <a href="#tu-provincia">elegí la tuya<\/a>\.<\/span>/);
});

test('the cuotas FAQ answer and the table column are built from data.json (issue 91)', () => {
    const q = '¿Cuánto cobran de comisión por ofrecer cuotas sin interés?';
    const answer = (data) => homeFaqLd(build(data, readHtml()).html).find((e) => e.name === q).acceptedAnswer.text;
    const text = answer(readData());
    assert.ok(text.startsWith('Por una venta con crédito en 3 cuotas, el costo publicado va de 7,56 % a 16,47 % + IVA, según el proveedor.'), text.slice(0, 140));
    assert.match(text, /Suma la comisión y el costo financiero: tu cliente no paga interés\.$/);
    const data = readData();
    const clover = data.find((e) => e.id === 'clover').cuotas.plans.find((p) => p.cuotas === 3);
    clover.financing = 7.77;
    clover.arancel = 2;
    const edited = build(data, readHtml()).html;
    assert.match(flat(tableRow(edited, 'clover')), /<span class="u-rate">9,77 %<\/span>/);
    assert.match(flat(readHtml()), /<span class="u-rate">8,8 %<\/span>/);
    assert.doesNotMatch(readHtml(), /3 cuotas, 2,7 %/, 'the per-card cuotas lines are gone');
    // No plan, no cost: a dash with a screen-reader note.
    assert.match(tableRow(readHtml(), 'bapro'), /<span aria-hidden="true">—<\/span><span class="sr-only">No publica este costo<\/span>/);
});

test('the prerender reads cuotas end dates at the data date, not at the wall clock (PR #117)', () => {
    const fees = require('./fees/index.js');
    const data = readData();
    const html = readHtml();
    const builds = ['2026-12-15T12:00:00-03:00', '2027-01-01T00:00:00-03:00', '2031-06-01T00:00:00Z'].map((iso) => {
        const previous = fees.setNow(() => new Date(iso));
        try {
            return build(data, html).html;
        } finally {
            fees.setNow(previous);
        }
    });
    assert.equal(builds[1], builds[0]);
    assert.equal(builds[2], builds[0]);
    assert.equal(builds[0], html, 'the committed index.html is what build makes from data.json');
    // Nave's offer ends 31/12/2026 and data.json is dated before that: still listed, with its end date.
    assert.match(flat(tableRow(builds[0], 'galicia')), /<span class="u-rate">hasta 7,56 %<\/span><span class="u-sub">hasta 7 días hábiles, vence el 31\/12\/2026<\/span>/);
    // Moving the end date moves the note.
    const moved = readData();
    moved.find((e) => e.id === 'galicia').cuotas.validUntil = '2027-02-05';
    assert.match(tableRow(build(moved, html).html, 'galicia'), /vence el 05\/02\/2027/);
    // The data's own date decides: once the data is dated after the offer, it is gone.
    const later = data.map((e) => ({ ...e, lastUpdated: '2027-01-02T10:00:00Z' }));
    assert.doesNotMatch(tableRow(build(later, html).html, 'galicia'), /7,56|vence el/);
    // build() puts the caller's clock back.
    const marker = () => new Date('2020-01-01T00:00:00Z');
    fees.setNow(marker);
    build(data, html);
    assert.equal(fees.setNow(), marker);
});

test('the ad slots on the home have distinct accessible names (issue 158)', () => {
    const html = readHtml();
    const labels = [...html.matchAll(/<aside[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(labels.includes('Publicidad superior'));
    assert.ok(labels.includes('Publicidad inferior'));
    assert.equal(new Set(labels).size, labels.length, 'no two landmarks share a name');
});

test('the calculator is one form that holds the inputs and the results (issue 158)', () => {
    const html = readHtml();
    const form = html.match(/<form class="calc-form" id="calculadora"[\s\S]*?<\/form>/)[0];
    for (const id of ['monto', 'iva', 'respuesta', 'grafico', 'tu-provincia', 'resultados', 'resultados-estado']) assert.ok(form.includes(`id="${id}"`), `${id} is inside the form`);
    for (const name of ['medio', 'cuotas', 'orden']) assert.ok(form.includes(`name="${name}"`), `${name} is inside the form`);
    assert.doesNotMatch(html, /calc-peek|results-promise|id="como-funciona"/);
});
