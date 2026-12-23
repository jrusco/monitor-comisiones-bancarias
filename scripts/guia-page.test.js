'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build } = require('./build-pages');
const { guideMarkdown, SEO_TITLE, pageMeta, rankedRows, exampleReceipts, rateExtremes, missingTerminalClause, providerName, exampleAmounts, renderBody } = require('./pages/guia');
const guide = require('./build-guide');

const root = path.join(__dirname, '..');

function builtGuia() {
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    return build({ entities, changelog }, { write: false, root }).pages.guia;
}

test('published guia HTML matches guide markdown figures', () => {
    const html = builtGuia();
    assert.ok(html, 'guia page must be built');
    const md = guideMarkdown(root);
    const figures = [...md.matchAll(/\d+[.,]\d+\s*%/g)].map((m) => m[0].replace(/\s+/g, ' '));
    assert.ok(figures.length > 10, 'fixture markdown should contain rate figures');
    for (const fig of figures.slice(0, 40)) {
        const compact = fig.replace(' %', '\u00a0%');
        assert.ok(html.includes(fig) || html.includes(compact), `missing figure ${fig}`);
    }
    assert.doesNotMatch(html, /el monitor/i);
    assert.match(html, /application\/ld\+json/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.equal((html.match(/class="guide-meta">Datos al/g) || []).length, 1);
});

test('guide page title omits the domain suffix', () => {
    const meta = pageMeta();
    assert.equal(meta.title, SEO_TITLE);
    assert.doesNotMatch(meta.title, /cobrocontarjeta\.com\.ar/);
});

test('stripped chrome: one closed drawer per section plus the footnotes drawer, no switcher or receipt UI', () => {
    // The header menus (issue 183) are not guide drawers.
    const html = builtGuia().replace(/<header class="site-header">[\s\S]*?<\/header>/, '');
    assert.equal((html.match(/<details/g) || []).length, 9);
    assert.equal((html.match(/<details[^>]*\bopen\b/g) || []).length, 0, 'drawers start closed');
    assert.match(html, /<details class="faq-item g-notes" id="notas"/);
    assert.doesNotMatch(html, /g-drawer|g-case|g-rank|g-receipt|g-bar|g-toc|g-layout|type="radio"/);
    assert.match(html, /class="guide-page g-strip"/);
});

test('sections 1-8: visible takeaways plus one closed drawer with a specific summary', () => {
    const html = builtGuia();
    const section = (id) => html.match(new RegExp(`<section class="g-sec" aria-labelledby="${id}">[\\s\\S]*?<\\/section>`))[0];
    const summary = (id) => section(id).match(/<summary>([^<]+)<\/summary>/)?.[1];
    const visible = (id) => section(id).replace(/<details[\s\S]*?<\/details>/g, '');

    assert.equal((visible('1-lo-esencial').match(/<li>/g) || []).length, 5, 'section 1 keeps five visible takeaways');
    assert.equal(summary('1-lo-esencial'), 'Ver el detalle y las fuentes de estos puntos');

    const expected = {
        '2-que-cobra-cada-uno': /^Ver las comisiones publicadas por proveedor \(\d+ filas\)$/,
        '3-cuanto-te-cuesta-esperar-la-plata': /^Ver cómo se calcula el costo de esperar$/,
        '4-costos-fijos-y-letra-chica': /^Ver costos mensuales de terminal y letra chica$/,
        '5-impuestos-y-retenciones': /^Ver los 4 impuestos y retenciones$/,
        '6-cuotas-el-costo-que-no-se-ve': /^Ver los costos de cuotas de cada proveedor$/,
        '7-cuanto-pagas-por-mes-segun-tu-comercio': /^Ver el costo por mes según tipo de comercio$/,
        '8-lo-que-no-pudimos-verificar': /^Ver las 7 afirmaciones que no pudimos verificar$/,
    };
    for (const [id, pattern] of Object.entries(expected)) {
        assert.match(summary(id), pattern, id);
        const body = visible(id);
        assert.match(body, /<p class="g-takeaway">/, `${id} has one visible takeaway`);
        assert.equal((body.match(/class="g-takeaway"/g) || []).length, 1, `${id} has exactly one takeaway`);
        assert.doesNotMatch(body, /<table|<h3/, `${id} keeps tables and H3 inside the drawer`);
    }
    assert.doesNotMatch(html, />Ver más</i);
    assert.match(summary('2-que-cobra-cada-uno'), /\(30 filas\)$/, 'row count comes from the table');
});

test('section order, ids and headings (stripped #154)', () => {
    const html = builtGuia();
    const at = (needle) => {
        const i = html.indexOf(needle);
        assert.ok(i > 0, needle);
        return i;
    };
    const order = [
        'class="breadcrumb"', '<h1>', 'class="g-answer"', 'class="guide-meta">Datos al', 'id="ejemplo"', 'id="indice"',
        'id="1-lo-esencial"', 'id="2-que-cobra-cada-uno"', 'id="3-cuanto-te-cuesta-esperar-la-plata"',
        'id="4-costos-fijos-y-letra-chica"', 'id="5-impuestos-y-retenciones"', 'id="6-cuotas-el-costo-que-no-se-ve"',
        'id="7-cuanto-pagas-por-mes-segun-tu-comercio"', 'id="8-lo-que-no-pudimos-verificar"', 'class="topic-cta"', 'id="fuentes"', 'id="guia-siblings"',
    ];
    const positions = order.map(at);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'sections are out of order');
    const headings = [...html.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => [Number(m[1]), m[2].replace(/<[^>]+>/g, '')]);
    for (const [, text] of headings) {
        assert.doesNotMatch(text, /^\d+\.\s/, `"${text}" should not keep step numbers`);
        assert.doesNotMatch(text, /^\d+\.\d+/, `"${text}" should not keep subsection numbers`);
    }
});

test('contents list links all point at ids on the page, with no accented fragments', () => {
    const html = builtGuia();
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
    const hrefs = [...html.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]);
    assert.ok(hrefs.length > 50);
    for (const href of hrefs) {
        assert.match(href, /^[a-z0-9_-]+$/, `fragment ${href} is not plain ASCII`);
        assert.ok(ids.includes(href), `broken fragment #${href}`);
    }
    const toc = html.match(/<ul class="g-jump">[\s\S]*?<\/ul>/)[0];
    assert.equal((toc.match(/<li>/g) || []).length, 9);
    assert.doesNotMatch(html, /sección \d/i);
    assert.doesNotMatch(html, /más sobre/i);
});

test('footnotes: markers numbered by first appearance match the source list, ids are unique', () => {
    const html = builtGuia();
    const markers = [...html.matchAll(/<sup><a href="#fn-([^"]+)" id="([^"]+)" aria-label="Nota (\d+)">(\d+)<\/a><\/sup>/g)];
    assert.ok(markers.length > 60);
    const firstSeen = [];
    for (const [, fn, , label, shown] of markers) {
        if (!firstSeen.includes(fn)) firstSeen.push(fn);
        assert.equal(Number(shown), firstSeen.indexOf(fn) + 1, `marker for ${fn}`);
        assert.equal(label, shown);
    }
    const listed = [...html.matchAll(/<li id="fn-([^"]+)"><span class="guide-fn-num">(\d+)\./g)];
    assert.deepEqual(listed.map((m) => m[1]), firstSeen, 'source list follows first appearance');
    listed.forEach((m, i) => assert.equal(Number(m[2]), i + 1));
    assert.equal(listed.length, 48, 'all 48 sources are listed');
    const refIds = markers.map((m) => m[2]);
    assert.equal(new Set(refIds).size, refIds.length, 'repeat citations need unique ids');
    for (const [, fn] of markers) assert.ok(html.includes(`id="fn-${fn}"`), `marker ${fn} has no note`);
    assert.match(html, /<details class="faq-item g-notes" id="notas"><summary>Ver las 48 notas con su fuente y fecha<\/summary>/);
    assert.match(html, /guide-fn-back/);
});

test('monthly table shows three commerce groups and Banco Provincia last per group', () => {
    const html = builtGuia();
    const body = html.match(/class="faq-table g-month"[\s\S]*?<\/table>/)[0];
    assert.equal((body.match(/class="g-group"/g) || []).length, 3);
    for (const name of ['Kiosco', 'Almacén', 'Ferretería']) {
        assert.match(body, new RegExp(`${name}, \\$[\\d.]+ por mes con tarjeta`));
    }
    const groups = [...body.matchAll(/<tbody>[\s\S]*?<\/tbody>/g)].map((m) => m[0]);
    assert.equal(groups.length, 3);
    for (const g of groups) {
        const rows = [...g.matchAll(/<th scope="row">([^<]+)/g)].map((m) => m[1]);
        assert.equal(rows.length, 7);
        assert.match(rows[6], /^Banco Provincia/);
    }
    assert.doesNotMatch(body, /Menor costo/);
});

test('rankedRows keeps incomplete terminal rows last', () => {
    const ctx = guide.render().ctx;
    for (const profile of guide.PROFILES) {
        for (const mono of [true, false]) {
            const rows = rankedRows(ctx, profile, mono);
            const partial = rows.filter((r) => r.partial);
            assert.ok(partial.length >= 1);
            assert.ok(rows.slice(-partial.length).every((r) => r.partial), 'incomplete rows are last');
            assert.ok(!rows[0].partial);
        }
    }
});

test('the $100.000 Mercado Pago example keeps $92.389 now and $94.676 at 10 days (issue 153 / 175)', () => {
    const { now, later } = exampleAmounts(guide.render().ctx);
    assert.equal(now.keep, 92389);
    assert.equal(later.keep, 94676);
    assert.equal(later.keep - now.keep, 2287);
    assert.equal(later.keepToday, 93953);
    assert.equal(later.keepToday - now.keepToday, 1564);
    const html = builtGuia();
    assert.match(html, /Te quedan <strong>\$92\.389<\/strong>/);
    assert.match(html, /Te quedan <strong>\$94\.676<\/strong>/);
    assert.match(html, /cobrás \$2\.287 más: te depositan \$94\.676 en vez de \$92\.389\./);
    assert.match(html, /equivalen a \$93\.953 de hoy: \$1\.564 más en pesos de hoy\./);
    assert.ok(html.indexOf('$92.389') < html.indexOf('id="1-lo-esencial"'));
    assert.doesNotMatch(html, /aria-label="De \$100\.000/);
});

test('Otras comisiones por tema lists the 6 published topic pages', () => {
    const html = builtGuia();
    const block = html.match(/id="guia-siblings">[\s\S]*?<\/section>/)[0];
    const hrefs = [...block.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(hrefs, ['/clover/', '/mercado-pago/', '/uala-bis/', '/getnet/', '/naranja-x/', '/payway/']);
});

test('no inline script, handler or style attribute in the guide body; the only page script is guia-details.js', () => {
    const html = builtGuia();
    const main = html.match(/<main[\s\S]*<\/main>/)[0];
    assert.doesNotMatch(main, /\sstyle=/);
    assert.doesNotMatch(main, /<script/);
    assert.doesNotMatch(html, /\son[a-z]+=/i);
    const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1].replace(/\?v=[0-9a-f]{10}$/, '')).filter((s) => s.startsWith('/'));
    assert.deepEqual(scripts, ['/scripts/site-menu.js', '/scripts/faq-table-focus.js', '/scripts/guia-details.js']);
});

test('no table has more than 3 columns and none sits in a sideways-scroll region', () => {
    const html = builtGuia();
    assert.doesNotMatch(html, /faq-table-scroll/);
    const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => m[0]);
    assert.ok(tables.length >= 7);
    for (const table of tables) {
        const cap = table.match(/<caption/);
        if (!table.includes('g-example-table')) assert.ok(cap, 'table has caption');
        for (const row of table.match(/<tr[\s\S]*?<\/tr>/g) || []) {
            const cols = [...row.matchAll(/<t[hd]([^>]*)>/g)].reduce((n, m) => n + Number((m[1].match(/colspan="(\d+)"/) || [0, 1])[1]), 0);
            assert.ok(cols <= 3, `row with ${cols} columns`);
        }
    }
});

test('rate helpers still track data.json', () => {
    const ctx = guide.render().ctx;
    const debit = rateExtremes(ctx, 'Débito');
    const credit = rateExtremes(ctx, 'Crédito');
    assert.deepEqual([debit.min, debit.max, credit.min, credit.max], ['0,8', '3,14', '1,8', '7,28']);
    const changed = JSON.parse(JSON.stringify(ctx.data));
    changed.find((e) => e.id === 'mercadopago').fees.find((f) => f.concept === 'Point - Débito').rate = '9.99% + IVA';
    const next = guide.makeContext({ data: changed, sources: ctx.sources });
    assert.equal(rateExtremes(next, 'Débito').max, '9,99');
});

test('fee rows carry their own verification date when the dates differ', (t) => {
    const input = guide.load();
    input.data.forEach((e, i) => { e.lastUpdated = i ? '2026-12-20T12:00:00.000Z' : '2026-12-13T12:00:00.000Z'; });
    const rendered = guide.render(input);
    t.mock.method(guide, 'render', () => rendered);
    const table = renderBody({}).match(/<table class="faq-table g-fees">[\s\S]*?<\/table>/)[0].replace(/&nbsp;| /g, ' ');
    assert.match(table, /Cada fila lleva su fecha de verificación\./);
    const subs = [...table.matchAll(/<th scope="row">.*?<span class="g-sub">(.*?)<\/span>/g)].map((m) => m[1]);
    assert.equal(subs.length, input.data.reduce((n, e) => n + e.fees.length, 0));
    for (const sub of subs) assert.match(sub, /\S, verificada el (?:13|20) de dic de 2026$/);
    assert.equal(subs.filter((s) => s.includes('el 13 de')).length, input.data[0].fees.length);
});

test('every external source link of the guide is still on the page', () => {
    const html = builtGuia();
    const md = guideMarkdown(root);
    const urls = [...new Set([...md.matchAll(/<(https?:\/\/[^>]+)>/g)].map((m) => m[1]))];
    assert.ok(urls.length >= 30);
    for (const url of urls) assert.ok(html.includes(`href="${url.replace(/&/g, '&amp;')}"`), url);
});

test('the missing-terminal note names providers from the data', () => {
    assert.equal(providerName({ name: 'Banco Provincia vía Fiserv, sin terminal' }), 'Banco Provincia');
    assert.equal(missingTerminalClause([{ partial: true, provider: 'Banco Provincia' }]), ', sin contar la terminal de Banco Provincia');
    const rows = rankedRows(guide.render().ctx, guide.PROFILES[0], true);
    for (const r of rows.filter((x) => x.partial)) assert.equal(r.row.noteText, `Falta sumar la terminal: ${r.provider} no publica su costo.`);
});

test('breadcrumb JSON-LD keeps the live name (issue 153 review)', () => {
    assert.deepEqual(pageMeta().breadcrumbNames, ['Guía de costos ocultos']);
    assert.match(builtGuia(), /"name": "Guía de costos ocultos"/);
});