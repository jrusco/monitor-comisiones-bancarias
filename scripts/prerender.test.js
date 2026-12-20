const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build } = require('./prerender');
const { META_DESCRIPTION, SOCIAL_DESCRIPTION, pageTitle } = require('./seo');
const { formatDate, formatMonth, verificationSummary } = require('./verification-date');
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
    assert.ok(headerWhen && html.includes(headerWhen), 'title month and header date share verificationSummary.datetime');
});

test('every FAQ table is wrapped for optional horizontal scroll', () => {
    const html = readHtml();
    const tables = (html.match(/<table class="faq-table">/g) || []).length;
    const wraps = (html.match(/<div class="faq-table-scroll"[^>]*role="region"/g) || []).length;
    assert.equal(wraps, tables);
    assert.equal((html.match(/<div class="faq-table-scroll"[^>]*tabindex="/g) || []).length, 0,
        'FAQ scroll wrappers must not add keyboard tab stops when the table fits');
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

test('home header gets the same desktop nav as secondary pages (#94)', () => {
    const { html } = build(readData(), readHtml());
    assert.match(html, /<!-- build:site-nav -->\s*<nav class="site-nav" aria-label="Secciones">/);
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

test('the home lead counts providers and uses the verification month (issue 104)', () => {
    const data = readData();
    const { html } = build(data, readHtml());
    const summary = verificationSummary(data);
    const monthLabel = formatMonth(summary.datetime || new Date().toISOString());
    const lead = html.match(/<p class="lead"><!-- build:lead -->([\s\S]*?)<!-- \/build:lead -->/)?.[1] ?? '';
    assert.match(lead, new RegExp(
        `^Compará las comisiones oficiales de ${data.length} formas de cobro, incluidas las terminales <a href="/posnet/">posnet</a>, actualizadas a ${monthLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.$`
    ));
    assert.doesNotMatch(lead, /Payway|Mercado|tasas oficiales/);
});

test('the results list is not a live region; the status and error elements exist', () => {
    const html = readHtml();
    const list = html.match(/<ol[^>]*id="resultados"[^>]*>/);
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

test('a FAQ fee that no longer matches fails the build instead of dropping the answer', () => {
    const data = readData();
    const uala = data.find((e) => e.id === 'uala');
    uala.fees = uala.fees.filter((f) => !/Crédito/.test(f.concept));
    assert.throws(() => build(data, readHtml()), /no crédito fee for "uala"/);
});

test('the FAQ reads settlement terms from data.json', () => {
    const data = readData();
    data.find((e) => e.id === 'uala').fees.find((f) => /Débito/.test(f.concept)).term = '24 hs';
    const { html } = build(data, readHtml());
    assert.match(html, /Ualá Bis acredita 24 hs y Mercado Pago en el momento/);
});

test('the Payway card says its rates are maximums, shows its conditions and no Banco Nación logo (issue 66)', () => {
    const root = path.join(__dirname, '..');
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const payway = entities.find((e) => e.id === 'bna');
    assert.equal(payway.ratesAreMaximum, true, 'data.json bna must keep ratesAreMaximum');
    assert.doesNotMatch(payway.logoUrl || '', /bna/i);

    const { html } = build(readData(), readHtml());
    const card = html.match(/<article class="provider" id="entidad-bna"[\s\S]*?<\/article>/)[0];
    assert.match(card, /Comisión máxima \+ IVA/);
    assert.match(card, /comisión máxima publicada/);
    assert.match(card, /Son las comisiones máximas que publica la fuente/);
    assert.match(card, /American Express: hasta 2,8\s%/);
    assert.match(card, /Monotributistas: 0\s% en débito/);
    assert.doesNotMatch(html, /logos\/bna\.svg/);

    // The credit FAQ and its JSON-LD must not state the ceiling as the fee.
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faqLd = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
    const credit = faqLd.find((q) => /tarjeta de crédito/.test(q.name)).acceptedAnswer.text;
    assert.match(credit, /Payway[^.:]*hasta 2\s%/);
    const faqHtml = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    assert.match(faqHtml, /Payway <span class="faq-sub">[\s\S]*?<td>hasta 2\s%/);
    assert.doesNotMatch(faqHtml, /Payway \(vía BNA\)/);

    // Clave DNI: the FAQ and its JSON-LD say it is not a QR payment (issue 68).
    const qr = faqLd.find((q) => /QR o con Point/.test(q.name)).acceptedAnswer.text;
    assert.ok(qr.includes(require('./fees').CLAVE_DNI_NOT_QR));
    assert.match(faqHtml, /La Clave DNI no es un pago con QR/);
});


test('legacy fee terms appear only in the kept FAQ "Arancel máximo" headers (issue 119)', () => {
    let html = readHtml().replace(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/, '');
    html = html.replace(/https?:\/\/[^\s"<>]+/g, '');
    const hits = [...html.matchAll(/\b(tasas?|arancel(es)?|tarifas?)\b/gi)].map((m) => m[0]);
    const kept = hits.filter((w) => /^arancel$/i.test(w));
    assert.equal(kept.length, 4, 'Payway and Getnet FAQ tables: visible copy and JSON-LD each say "Arancel máximo"');
    assert.deepEqual(
        hits.filter((w) => !/^arancel$/i.test(w)),
        [],
        'no other tasa/arancel/tarifa wording in published HTML except those headers'
    );
});

test('every FAQ answer opens with a lead and JSON-LD text matches the visible body', () => {
    const { html } = build(readData(), readHtml());
    const faqSection = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    const bodies = [...faqSection.matchAll(/<div class="faq-body">([\s\S]*?)<\/div>\s*<\/details>/g)].map((m) => m[1]);
    assert.ok(bodies.length > 0);
    for (const body of bodies) assert.match(body, /^<p class="faq-lead">/);

    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld['@graph'].find((n) => n['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity.length, bodies.length);
    for (let i = 0; i < bodies.length; i++) {
        assert.equal(faq.mainEntity[i].acceptedAnswer.text, faqPlainTextFromHtml(bodies[i]));
    }
    for (const q of faq.mainEntity) assert.doesNotMatch(q.acceptedAnswer.text, /</);
});

test('Home FAQ: 34/34 visible Q&A fields match FAQPage JSON-LD character-for-character (ASCII spaces)', () => {
    const { html } = build(readData(), readHtml());
    const faqSection = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    const questions = [...faqSection.matchAll(/<summary><h3>([\s\S]*?)<\/h3><\/summary>/g)].map((m) => m[1]);
    const bodies = [...faqSection.matchAll(/<div class="faq-body">([\s\S]*?)<\/div>\s*<\/details>/g)].map((m) => m[1]);
    assert.equal(questions.length, 17);
    assert.equal(bodies.length, 17);

    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faqLd = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
    assert.equal(faqLd.length, 17);

    for (let i = 0; i < 17; i++) {
        const rawQ = questions[i];
        const rawA = bodies[i];
        assert.doesNotMatch(rawQ, FAQ_FORBIDDEN_NBSP_IN_HTML_RE, `FAQ question ${i} HTML must not contain nbsp`);
        assert.doesNotMatch(rawA, FAQ_FORBIDDEN_NBSP_IN_HTML_RE, `FAQ answer ${i} HTML must not contain nbsp`);
        const visibleQ = faqPlainTextFromHtml(rawQ);
        const visibleA = faqPlainTextFromHtml(rawA);
        assert.equal(faqLd[i].name, visibleQ, `FAQ question ${i}`);
        assert.equal(faqLd[i].acceptedAnswer.text, visibleA, `FAQ answer ${i}`);
        assert.doesNotMatch(faqLd[i].name, /\u00a0/);
        assert.doesNotMatch(faqLd[i].acceptedAnswer.text, /\u00a0/);
    }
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
        png.equals(fs.readFileSync(path.join(root, 'og-image-v4.png'))),
        'og-image-v4.png must match the current preview. Run: node scripts/render-og-image.js'
    );
});

test('the header badge keeps the long label for screen readers', () => {
    const { html } = build(readData(), readHtml());
    const badge = html.match(/<!-- build:updated -->([\s\S]*?)<!-- \/build:updated -->/)[1];
    assert.match(badge, /<span class="updated-long">Verificado el <\/span>/);
    assert.match(badge, /<span class="updated-short" aria-hidden="true">Verif\. <\/span>/);

    const undated = readData().map((e) => ({ ...e, lastUpdated: undefined }));
    const none = build(undated, readHtml()).html.match(/<!-- build:updated -->([\s\S]*?)<!-- \/build:updated -->/)[1];
    assert.match(none, />Sin fecha de verificación</);
    assert.doesNotMatch(none, /<span/);
});

test('Getnet and Galicia have FAQ entries with rates and sources (issue 62)', () => {
    const { html } = build(readData(), readHtml());
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
    const answer = (re) => {
        const q = faq.find((item) => re.test(item.name));
        assert.ok(q, `no FAQ question matching ${re}`);
        return q.acceptedAnswer.text;
    };
    // Getnet publishes ceilings: the answer must say "hasta", never the bare rate.
    assert.match(answer(/cobra Getnet/), /^Getnet cobra hasta [\d,]+ % \+ IVA en débito a 1 día hábil y hasta [\d,]+ % \+ IVA en crédito a 8 días hábiles/);
    assert.match(answer(/Getnet o Mercado Pago/), /hasta [\d,]+ % \+ IVA a 8 días hábiles/);
    // Getnet's instant credit is a ceiling: it cannot be called more expensive.
    assert.match(answer(/Getnet o Mercado Pago/), /Mercado Pago cobra menos que el máximo publicado de Getnet/);
    assert.doesNotMatch(answer(/cobra Getnet/), /: \d/, 'Getnet table rows say hasta');
    assert.match(answer(/cobra Banco Galicia/), /máximo publicado/);
    // In Galicia's card a ceiling row reads "hasta", never "(máximo publicado)".
    const galCard = html.match(/<article class="provider" id="entidad-galicia"[\s\S]*?<\/article>/)[0];
    assert.match(galCard, /<td role="cell" class="num"><span class="fee-num">hasta 0,8\s%<\/span><\/td>/);
    assert.doesNotMatch(galCard, /\(máximo publicado\)/);
    assert.match(galCard, /«Hasta» es la comisión máxima/);
    assert.match(answer(/Galicia o Mercado Pago/), /Banco Galicia \(Nave\)/);
    assert.match(answer(/Galicia o Mercado Pago/), /[\d,]+ % \+ IVA/);

    const faqHtml = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    for (const url of ['https://www.getnet.net/ar/aranceles', 'https://www.galicia.ar/empresas/tarjetas-y-cuentas/cuenta-comercio/nave']) {
        assert.ok(faqHtml.includes(`href="${url}"`), `FAQ links ${url}`);
    }
});

test('Naranja X has FAQ entries with rates and source (issue 79)', () => {
    const { html } = build(readData(), readHtml());
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
    const nxRate = faq.find((q) => /cobra Naranja X/.test(q.name));
    const nxCompare = faq.find((q) => /Naranja X o Ualá/.test(q.name));
    assert.ok(nxRate, 'Naranja X rate FAQ');
    assert.match(nxRate.acceptedAnswer.text, /Naranja X cobra 1,2 % \+ IVA en débito y 4,5 % \+ IVA en crédito/);
    assert.ok(nxCompare, 'Naranja X vs Ualá FAQ');
    const faqHtml = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    assert.ok(faqHtml.includes('href="https://www.naranjax.com/codigo-qr-comercios"'));
    assert.match(faqHtml, /href="\/naranja-x\/">Más sobre Naranja/);
    assert.ok(nxRate.acceptedAnswer.text.includes('Más sobre Naranja X'));
});

test('Clover has FAQ entries with rates and source (issue 93)', () => {
    const { html } = build(readData(), readHtml());
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
    const rate = faq.find((q) => q.name === '¿Cuánto cobra Clover de comisión por cobrar con débito, crédito y QR?');
    const compare = faq.find((q) => q.name === '¿Clover o Getnet: cuál conviene?');
    assert.ok(rate, 'Clover rate FAQ');
    assert.match(rate.acceptedAnswer.text, /^Clover cobra 1 % \+ IVA en débito, con acreditación a 1 día hábil, y 1,8 % \+ IVA en crédito en 1 pago, con acreditación a 8 días hábiles/);
    assert.match(rate.acceptedAnswer.text, /Monotributistas: 0\s% en débito/);
    assert.ok(compare, 'Clover vs Getnet FAQ');
    // Getnet publishes ceilings: Clover can be cheaper than the ceiling, never "more expensive".
    assert.match(compare.acceptedAnswer.text, /^En crédito en 1 pago, Clover cobra menos que el máximo publicado de Getnet: 1,8 % \+ IVA a 8 días hábiles .* contra hasta 2 % \+ IVA a 8 días hábiles\./);
    assert.match(compare.acceptedAnswer.text, /En débito, Getnet cobra como mucho lo mismo que Clover\./);
    assert.ok(rate.acceptedAnswer.text.includes('Clover es la plataforma de cobro de Fiserv (el «posnet Clover»). La tabla tiene las comisiones para comercios que no son monotributistas.'));
    assert.ok(compare.acceptedAnswer.text.includes('Las comisiones de Getnet son máximos publicados: tu contrato puede tener una comisión menor.'));
    const faqHtml = html.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    assert.ok(faqHtml.includes('href="https://ar.clover.com/clover-app/"'));
    assert.match(faqHtml, />Comisiones de Clover</);
    assert.doesNotMatch(faqHtml, />Tasas de Clover</);
    const card = html.match(/<article class="provider" id="entidad-clover"[\s\S]*?<\/article>/)[0];
    assert.ok(card.includes('assets/logos/clover.svg'));
    assert.ok(!/máximo/i.test(card), 'Clover publishes exact rates, not ceilings');
});

test('a published ceiling keeps its label in the credit ranking (issue 62)', () => {
    const { html } = build(readData(), readHtml());
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const credit = ld['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity
        .find((q) => /tarjeta de crédito/.test(q.name)).acceptedAnswer.text;
    assert.match(credit, /Banco Galicia \(Nave\) hasta 18 días hábiles hasta [\d,]+ % \+ IVA/);
    assert.match(credit, /Getnet a 8 días hábiles hasta/);
    assert.doesNotMatch(credit, /, a Inmediata|, a Hasta/);
});

test('MODO has a FAQ entry built from the Payway and Clover rows, and no row (issue 93)', () => {
    const data = readData();
    assert.ok(!data.some((e) => /modo/i.test(e.id) || /\bMODO\b/.test(e.name)), 'MODO must not be a data.json row');
    const modoAnswer = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
        .find((n) => n['@type'] === 'FAQPage').mainEntity
        .find((q) => q.name === '¿Cuánto cobra MODO de comisión a los comercios?').acceptedAnswer.text;
    assert.match(modoAnswer(readHtml()), /^MODO no cobra comisión propia: pagás la que cobra tu procesadora/);
    // Clover's column is Clover's own published rates; Fiserv's QR page can differ (PR #117).
    assert.ok(modoAnswer(readHtml()).includes('Las comisiones de Clover son las de su página oficial; si cobrás con MODO por el QR de Fiserv, tu comisión puede ser distinta.'));
    assert.ok(readHtml().includes('href="https://www.modo.com.ar/ayuda/preguntas-frecuentes/Cu%C3%A1les-son-las-comisiones-para-aceptar-MODO"'));
    data.find((e) => e.id === 'bna').fees.find((f) => /Transferencias/.test(f.concept)).rate = '0.71% + IVA';
    data.find((e) => e.id === 'clover').fees.find((f) => /^QR/.test(f.concept)).rate = '0.72% + IVA';
    assert.match(modoAnswer(build(data, readHtml()).html), /QR con transferencias hasta 0,71\s% \+ IVA 0,72\s% \+ IVA/);
});

test('FAQ tables label every column and name Ualá Bis the same way (issue 103)', () => {
    const faq = readHtml().match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    const heads = [...faq.matchAll(/<thead>([\s\S]*?)<\/thead>/g)].map((m) => m[1]);
    assert.ok(heads.length > 0);
    for (const head of heads) {
        assert.doesNotMatch(head, /<td|<th[^>]*>\s*<\/th>/, 'a FAQ header cell is empty');
    }
    assert.doesNotMatch(faq, /Ualá(?![\s]Bis)/);
});

test('the new providers rank in every calculator tab (issue 62)', () => {
    const fees = require('./fees');
    const data = readData();
    for (const type of ['debito', 'credito', 'qr']) {
        const ids = new Set(fees.options(data, type).map((o) => o.entityId));
        for (const id of ['getnet', 'galicia', 'clover']) assert.ok(ids.has(id), `${id} missing from the ${type} ranking`);
    }
});

test('a rate note such as "según marca" sits under the number, not inside it', () => {
    const { html } = build(readData(), readHtml());
    assert.match(html, /<span class="fee-num">1,4\u00a0a\u00a01,6\s%<\/span><span class="fee-sub">según marca<\/span>/);
});

test('a provider past the 14-day check is flagged in the page source, without JS (issue 82)', () => {
    const data = readData();
    const newest = Math.max(...data.map((e) => Date.parse(e.lastUpdated)));
    // Banco Provincia ranks first in débito today; make it 15 days old.
    const bapro = data.find((e) => e.id === 'bapro');
    bapro.lastUpdated = new Date(newest - 15 * 24 * 60 * 60 * 1000).toISOString();
    const { html } = build(data, readHtml());

    const card = html.match(/<article class="provider" id="entidad-bapro"[\s\S]*?<\/article>/)[0];
    assert.match(card, /<p class="provider-stale">No pudimos verificar estas comisiones desde el \d{1,2} de [a-z]{3,4}\.? de \d{4}\. Confirmalas en la fuente oficial\.<\/p>/);
    const results = html.match(/<!-- build:results -->[\s\S]*?<!-- \/build:results -->/)[0];
    const row = results.match(/<li class="result-row[^"]*" data-entity="bapro">[\s\S]*?<\/li>/)[0];
    assert.match(row, /Sin verificar desde el/);
    assert.doesNotMatch(row, /Menor costo/);
    const peek = html.match(/<!-- build:peek -->([\s\S]*?)<!-- \/build:peek -->/)[1];
    assert.doesNotMatch(peek, /Banco Provincia/);
    // The other cards stay unflagged, and the inlined data has no marker.
    assert.equal((html.match(/class="provider-stale"/g) || []).length, 1);
    assert.doesNotMatch(html.match(/<script type="application\/json" id="datos">[\s\S]*?<\/script>/)[0], /unverified/);
});

test('Mercado Pago says which province the page shows and links to the province select (issue 92)', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const card = html.slice(html.indexOf('id="entidad-mercadopago"'), html.indexOf('</article>', html.indexOf('id="entidad-mercadopago"')));
    assert.match(card, /<li>Comisiones de la provincia de Buenos Aires\. Cobra distinto según la provincia de tu domicilio: <a href="#tu-provincia">elegí la tuya<\/a>\.<\/li>/);
    assert.doesNotMatch(html, /son de la provincia de Buenos Aires/, 'old FAQ notes must be gone');
    const faq = html.match(/<!-- build:faq -->([\s\S]*?)<!-- \/build:faq -->/)[1];
    const mpNote = /Las comisiones de Mercado(?:\u00a0| )Pago son las de la provincia de Buenos Aires; <a href="#tu-provincia">elegí la tuya<\/a> en la calculadora\./g;
    assert.equal((faq.match(mpNote) || []).length, 4);
    assert.doesNotMatch(faq, /Las tasas de Mercado/, 'the old wording must be gone');
    // The structured data says the same, word for word.
    const ldFaq = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find((n) => n['@type'] === 'FAQPage').mainEntity;
    const ldNotes = ldFaq.filter((q) => q.acceptedAnswer.text.includes('Las comisiones de Mercado Pago son las de la provincia de Buenos Aires; elegí la tuya en la calculadora.'));
    assert.equal(ldNotes.length, 4);
    assert.doesNotMatch(JSON.stringify(ldFaq), /Las tasas de Mercado/);
    assert.match(html, /id="provincia-ayuda"[^>]*>Mercado Pago cobra según tu provincia\.</);
    const select = html.match(/<select id="tu-provincia"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(select && /disabled/.test(select[0]), 'the select is disabled until app.js runs');
    assert.equal((select[1].match(/<option /g) || []).length, 24);
    assert.match(select[1], /<option value="Buenos Aires" selected>Buenos Aires \(provincia\)<\/option>/);
    // The city reads "Ciudad de Buenos Aires" (key unchanged), distinct from the province.
    assert.match(select[1], /<option value="Ciudad de Buenos Aires">Ciudad de Buenos Aires<\/option>/);
    assert.match(select[1], /<option value="Buenos Aires" selected>Buenos Aires \(provincia\)<\/option>/);
    assert.doesNotMatch(select[1], /CABA/);
    // The list is alphabetical by visible label.
    assert.match(select[1], /<option value="Chubut">Chubut<\/option><option value="Ciudad de Buenos Aires">Ciudad de Buenos Aires<\/option><option value="Córdoba">/);
    const results = html.match(/<!-- build:results -->([\s\S]*?)<!-- \/build:results -->/)[1];
    assert.match(results, /data-entity="mercadopago"[\s\S]*?Comisiones de la provincia de\u00a0Buenos Aires/);
    assert.match(faq, /href="\/mercado-pago\/">Ver comisiones por provincia<\/a>/);
    const debitFaq = ldFaq.find((q) => q.name === '¿Cuánto cobra Mercado Pago por cobrar con tarjeta de débito?');
    assert.match(debitFaq.acceptedAnswer.text, /Ver comisiones por provincia/);
});

test('the calculator offers 1 pago, 3, 6 and 12 cuotas, with no Cuotas payment type (issue 91)', () => {
    const html = readHtml();
    const medios = [...html.matchAll(/name="medio" value="(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(medios, ['debito', 'credito', 'qr']);
    const counts = [...html.matchAll(/name="cuotas" value="(\d+)"( checked)?/g)].map((m) => m[1] + (m[2] || ''));
    assert.deepEqual(counts, ['1 checked', '3', '6', '12']);
});

test('the cuotas FAQ answer is built from data.json (issue 91)', () => {
    const answer = (data) => JSON.parse(build(data, readHtml()).html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
        .find((n) => n['@type'] === 'FAQPage').mainEntity
        .find((q) => q.name === '¿Cuánto cobran de comisión por ofrecer cuotas sin interés?').acceptedAnswer.text.replace(/\u00a0/g, ' ');
    const text = answer(readData());
    assert.match(text, /3 cuotas/);
    assert.match(text, /retenciones/);
    const data = readData();
    const clover = data.find((e) => e.id === 'clover').cuotas.plans.find((p) => p.cuotas === 3);
    clover.financing = 7.77;
    clover.arancel = 2;
    assert.match(answer(data), /Clover 9,77 %/);
});

test('each provider card shows its cuotas costs with their source (issue 91)', () => {
    const { html } = build(readData(), readHtml());
    const card = (id) => html.split('<article ').find((a) => a.includes(`id="entidad-${id}"`)).split('</article>')[0].replace(/\u00a0/g, ' ');
    assert.match(card('clover'), /3 cuotas, 2,7 % \+ 6,1 %; 6 cuotas, 2,8 % \+ 10,42 %; 12 cuotas, 3,2 % \+ 18,25 %/);
    assert.match(card('uala'), /href="https:\/\/www\.ualabis\.com\.ar\/cft"/);
    assert.match(card('bna'), /3 cuotas, hasta 2 % \+ 14,47 %/);
    assert.match(card('uala'), /Crédito en cuotas sin interés/);
    assert.doesNotMatch(card('bapro'), /cuotas sin interés/i);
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
    // Nave's offer ends 31/12/2026 and data.json is dated before that: still listed.
    const faq = (page) => page.match(/<!-- build:faq -->[\s\S]*?<!-- \/build:faq -->/)[0];
    assert.match(faq(builds[0]), /hasta 7,56/);
    // The data's own date decides: once the data is dated after the offer, it is gone.
    const later = data.map((e) => ({ ...e, lastUpdated: '2027-01-02T10:00:00Z' }));
    assert.doesNotMatch(faq(build(later, html).html), /hasta 7,56/);
    // build() puts the caller's clock back.
    const marker = () => new Date('2020-01-01T00:00:00Z');
    fees.setNow(marker);
    build(data, html);
    assert.equal(fees.setNow(), marker);
});

test('the cuotas FAQ: headline, question, "—" note and Nave end date, visible and in JSON-LD (PR #117)', () => {
    const { html } = build(readData(), readHtml());
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
        .find((n) => n['@type'] === 'FAQPage').mainEntity;
    const q = '¿Cuánto cobran de comisión por ofrecer cuotas sin interés?';
    const entry = ld.find((e) => e.name === q);
    assert.ok(entry, 'the question is in the JSON-LD');
    assert.ok(!ld.some((e) => /Cuánto me cuesta ofrecer crédito/.test(e.name)), 'the old question is gone');
    assert.ok(html.includes(`<summary><h3>${q}</h3></summary>`));
    assert.doesNotMatch(html, /Cuánto me cuesta ofrecer crédito en cuotas/);
    const jsonRaw = entry.acceptedAnswer.text;
    const text = jsonRaw;
    assert.ok(text.startsWith('Por una venta con crédito en 3 cuotas, el costo publicado va de 7,56 % a 16,47 % + IVA, según el proveedor.'), text.slice(0, 140));
    // The visible lead says the same.
    const visible = html.match(/<p class="faq-lead">Por una venta con crédito en 3 cuotas[\s\S]*?<\/p>/)[0].replace(/<[^>]+>/g, '');
    assert.equal(visible, 'Por una venta con crédito en 3 cuotas, el costo publicado va de 7,56 % a 16,47 % + IVA, según el proveedor.');
    // "—" is explained inside the answer.
    assert.ok(text.includes('«—» significa que ese proveedor no ofrece ese plan.'));
    // Nave's rate carries its end date, from data.json (cuotas.validUntil), in 3 and 6 cuotas.
    assert.match(jsonRaw, /hasta 7,56 % \(vence el 31\/12\/2026\) hasta 11,7 % \(vence el 31\/12\/2026\) —/);
    assert.doesNotMatch(jsonRaw.replace('(vence el 31/12/2026)', ''), /vence el 31\/12\/2026\).*vence el 31\/12\/2026\).*vence/);
    assert.match(html, /<span class="faq-sub faq-until">\(vence el 31\/12\/2026\)<\/span>/);
    assert.doesNotMatch(html, /oferta hasta el/);
    const data = readData();
    data.find((e) => e.id === 'galicia').cuotas.validUntil = '2027-02-05';
    const moved = JSON.parse(build(data, readHtml()).html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
        .find((n) => n['@type'] === 'FAQPage').mainEntity.find((e) => e.name === q).acceptedAnswer.text;
    assert.match(moved, /\(vence el 05\/02\/2027\)/);
    // Past its end date at the data date, Nave is gone: no rate, no note.
    const ended = readData();
    ended.find((e) => e.id === 'galicia').cuotas.validUntil = '2026-12-01';
    const gone = JSON.parse(build(ended, readHtml()).html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
        .find((n) => n['@type'] === 'FAQPage').mainEntity.find((e) => e.name === q).acceptedAnswer.text;
    assert.doesNotMatch(gone, /vence el|7,56/);
    assert.doesNotMatch(gone, /«—»/);
});

test('the crédito FAQ says "Hasta" is a published maximum, once, visible and in JSON-LD (PR #117)', () => {
    const { html } = build(readData(), readHtml());
    const q = '¿Cuánto me descuentan si cobro con tarjeta de crédito en Argentina?';
    const sentence = '«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor.';
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
        .find((n) => n['@type'] === 'FAQPage').mainEntity.find((e) => e.name === q);
    const text = ld.acceptedAnswer.text.replace(/ /g, ' ');
    assert.ok(text.includes('hasta 2 %'), 'the table has a "hasta" row');
    assert.equal(text.split(sentence).length - 1, 1, 'once in the JSON-LD');
    const body = html.match(new RegExp('<h3>' + q.replace(/[?¿]/g, '\\$&') + '[\\s\\S]*?</details>'))[0]
        .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.equal(body.split(sentence).length - 1, 1, 'once in the visible FAQ');
    // It comes after the table, in the note.
    assert.match(html, /<\/table><\/div><p class="faq-note">«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor\. No hay tope legal/);
    // With no "hasta" row there is nothing to explain.
    const data = readData();
    for (const e of data) for (const f of e.fees || []) f.rate = String(f.rate).replace(/^hasta\s+/i, '').replace(/\s*\([^)]*máximo[^)]*\)\s*$/i, '');
    for (const e of data) if (e.ratesAreMaximum) e.ratesAreMaximum = false;
    const plain = build(data, readHtml()).html.match(new RegExp('<h3>' + q.replace(/[?¿]/g, '\\$&') + '[\\s\\S]*?</details>'))[0];
    assert.doesNotMatch(plain.replace(/\s+/g, ' '), /«Hasta» es un máximo publicado: tu contrato puede tener una comisión menor\. No hay tope legal/);
});
