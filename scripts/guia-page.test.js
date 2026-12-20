'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build } = require('./build-pages');
const { guideMarkdown, SEO_TITLE, pageMeta, rankedRows, exampleReceipts, rateExtremes, missingTerminalClause, providerName } = require('./pages/guia');
const guide = require('./build-guide');

const root = path.join(__dirname, '..');

function builtGuia() {
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const changelog = JSON.parse(fs.readFileSync(path.join(root, 'changelog.json'), 'utf8'));
    return build({ entities, changelog }, { write: false, root }).pages.guia;
}

const textOf = (html) => html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<sup>[\s\S]*?<\/sup>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ');

// Text a reader sees with every drawer closed: everything outside a closed drawer's body.
function visibleWhenClosed(html) {
    const main = html.match(/<main[\s\S]*<\/main>/)[0];
    return main
        .replace(/(<details class="faq-item g-drawer"[^>]*><summary>[\s\S]*?<\/summary>)[\s\S]*?<\/details>/g, '$1</details>')
        .replace(/<aside[\s\S]*?<\/aside>/, '');
}

test('published guia HTML matches guide markdown figures', () => {
    const html = builtGuia();
    assert.ok(html, 'guia page must be built');
    const md = guideMarkdown(root);
    const figures = [...md.matchAll(/\d+[.,]\d+\s*%/g)].map((m) => m[0].replace(/\s+/g, ' '));
    assert.ok(figures.length > 10, 'fixture markdown should contain rate figures');
    for (const fig of figures.slice(0, 40)) {
        const compact = fig.replace(' ', ' ');
        assert.ok(html.includes(fig) || html.includes(compact), `missing figure ${fig}`);
    }
    assert.doesNotMatch(html, /el monitor/i);
    assert.doesNotMatch(html, /⚠️/);
    assert.match(html, /application\/ld\+json/);
    assert.match(html, /"@type":\s*"Article"/);
    assert.doesNotMatch(html, /FAQPage/);
    assert.doesNotMatch(html, /&lt;https:\/\//);
    assert.doesNotMatch(html, /<code>data\.json<\/code>/);
    assert.doesNotMatch(html, /aria-label="Tabla"/);
    assert.doesNotMatch(html, /<title>[^<]+ · cobrocontarjeta\.com\.ar<\/title>/);
    assert.doesNotMatch(html, /Vigente: 20\d{2}-\d{2}-\d{2}/);
    assert.doesNotMatch(html, /<td>20\d{2}-\d{2}-\d{2}<\/td>/);
    const main = html.match(/<main[\s\S]*<\/main>/)?.[0] || html;
    const bodyText = main
        .replace(/<script[\s\S]*?<\/script>/g, '')
        .replace(/<time[^>]*datetime="[^"]*"[^>]*>/g, '<time>')
        .replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(bodyText, /\b20\d{2}-\d{2}-\d{2}\b/);
    assert.equal((html.match(/class="g-meta">Datos al/g) || []).length, 1, 'guide date line should appear once near the top');
    assert.doesNotMatch(html, /<p><strong>Datos al /);
});

test('guide page title omits the domain suffix', () => {
    const meta = pageMeta();
    assert.equal(meta.title, SEO_TITLE);
    assert.doesNotMatch(meta.title, /cobrocontarjeta\.com\.ar/);
});

test('whole-word banned terms do not appear in the published guide prose', () => {
    const raw = guideMarkdown(root);
    const text = raw
        .replace(/\[\^[^\]]+\]/g, '')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[`*_]/g, '');
    for (const term of ['tarifa', 'tarifas', 'arancel', 'aranceles']) {
        assert.doesNotMatch(text, new RegExp(`\\b${term}\\b`, 'i'), term);
    }
});

test('section order, ids and headings (issue 153)', () => {
    const html = builtGuia();
    const at = (needle) => {
        const i = html.indexOf(needle);
        assert.ok(i > 0, needle);
        return i;
    };
    const order = [
        'class="breadcrumb"', '<h1>', 'class="g-answer"', 'class="g-meta">Datos al', 'id="ejemplo"', 'id="1-lo-esencial"',
        'id="7-cuanto-pagas-por-mes-segun-tu-comercio"', 'id="indice"', 'id="2-que-cobra-cada-uno"',
        'id="3-cuanto-te-cuesta-esperar-la-plata"', 'id="4-costos-fijos-y-letra-chica"', 'id="5-impuestos-y-retenciones"',
        'id="6-cuotas-el-costo-que-no-se-ve"', 'id="8-lo-que-no-pudimos-verificar"', 'class="topic-cta g-cta"', 'id="fuentes"', 'id="guia-siblings"',
    ];
    const positions = order.map(at);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'sections are out of order');
    const headings = [...html.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => [Number(m[1]), m[2]]);
    assert.equal(headings.filter(([l]) => l === 1).length, 1);
    let last = 1;
    for (const [level, text] of headings) {
        assert.ok(level <= last + 1, `skipped heading level before "${text}"`);
        last = level;
        assert.doesNotMatch(text, /^\d+\.\s/, `"${text}" keeps its step number`);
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
    const toc = html.match(/<ul class="g-toc">[\s\S]*?<\/ul>/)[0];
    assert.equal((toc.match(/<li>/g) || []).length, 10);
    assert.equal((html.match(/<ul class="g-toc">/g) || []).length, 2, 'inline list and desktop list');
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
    const listed = [...html.matchAll(/<li id="fn-([^"]+)"><span class="g-fn-num">(\d+)\./g)];
    assert.deepEqual(listed.map((m) => m[1]), firstSeen, 'source list follows first appearance');
    listed.forEach((m, i) => assert.equal(Number(m[2]), i + 1));
    assert.equal(listed.length, 48, 'all 48 sources are listed');
    const refIds = markers.map((m) => m[2]);
    assert.equal(new Set(refIds).size, refIds.length, 'repeat citations need unique ids');
    for (const [, fn] of markers) assert.ok(html.includes(`id="fn-${fn}"`), `marker ${fn} has no note`);
    assert.match(html, /<details class="faq-item g-drawer" id="notas"><summary>Ver las 48 notas con su fuente y fecha<\/summary>/);
    assert.doesNotMatch(html, /guide-fn-back|↑<\/a>/);
});

test('the case switcher has 6 cases, all in the HTML, with the incomplete row last (issue 153)', () => {
    const html = builtGuia();
    const cases = [...html.matchAll(/<div class="g-case-out" data-case="([^"]+)">([\s\S]*?)<\/ol><\/div>/g)];
    assert.deepEqual(cases.map((c) => c[1]).sort(), ['mono-almacen', 'mono-ferreteria', 'mono-kiosco', 'ri-almacen', 'ri-ferreteria', 'ri-kiosco']);
    for (const [, key, body] of cases) {
        const names = [...body.matchAll(/<span class="g-rank-name">([^<]+)/g)].map((m) => m[1]);
        const totals = [...body.matchAll(/<span class="g-rank-amt">([^<]+)/g)].map((m) => m[1]);
        assert.equal(names.length, 7, key);
        assert.match(names[6], /^Banco Provincia/, `${key}: the incomplete row goes last`);
        assert.match(totals[6], / \+ terminal$/);
        assert.equal((body.match(/Menor costo/g) || []).length, 1, key);
        assert.ok(body.indexOf('Menor costo') < body.indexOf(names[1]), `${key}: only the first complete row is best`);
        assert.match(body, /Falta sumar la terminal: Banco Provincia no publica su costo\./);
        const complete = totals.slice(0, 6).map((t) => Number(t.replace(/\D/g, '')));
        assert.deepEqual(complete, [...complete].sort((a, b) => a - b), `${key}: complete rows run low to high`);
    }
});

test('rankedRows never marks an incomplete row best, even when it is the lowest total', () => {
    const ctx = guide.render().ctx;
    for (const profile of guide.PROFILES) {
        for (const mono of [true, false]) {
            const rows = rankedRows(ctx, profile, mono);
            const partial = rows.filter((r) => r.partial);
            assert.ok(partial.length >= 1);
            assert.ok(rows.slice(-partial.length).every((r) => r.partial), 'incomplete rows are last');
            assert.ok(partial.every((r) => !r.row.best));
            assert.equal(rows.filter((r) => r.row.best).length, 1);
            assert.ok(!rows[0].partial);
        }
    }
});

test('the $100.000 Mercado Pago credit receipts keep $92.389 now and $93.953 at 10 days (issue 153)', () => {
    const { now, later } = exampleReceipts(guide.render().ctx);
    assert.equal(now.keep, 92389);
    assert.equal(later.keep, 93953);
    assert.equal(later.keep - now.keep, 1564);
    const html = builtGuia();
    assert.match(html, /Te quedan <strong>\$92\.389<\/strong>/);
    assert.match(html, /Te quedan <strong>\$93\.953<\/strong>/);
    assert.match(html, /Si esperás 10 días, te quedan \$1\.564 más\./);
    assert.match(html, /aria-label="De \$100\.000: te quedan \$92\.389; comisión \$6\.290; IVA \$1\.321\."/);
    assert.match(html, /aria-label="De \$100\.000: te quedan \$93\.953; comisión \$4\.400; IVA \$924; costo de esperar \$723\."/);
    // The first receipt's amount sits before every other receipt and takeaway.
    assert.ok(html.indexOf('$92.389') < html.indexOf('id="1-lo-esencial"'));
});

test('Otras comisiones por tema lists the 6 published topic pages', () => {
    const html = builtGuia();
    const block = html.match(/id="guia-siblings">[\s\S]*?<\/section>/)[0];
    const hrefs = [...block.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(hrefs, ['/posnet/', '/mercado-pago/', '/uala-bis/', '/getnet/', '/naranja-x/', '/payway/']);
});

test('no inline script, handler or style attribute in the guide body; the only page script is guia-details.js', () => {
    const html = builtGuia();
    const main = html.match(/<main[\s\S]*<\/main>/)[0];
    assert.doesNotMatch(main, /\sstyle=/);
    assert.doesNotMatch(main, /<script/);
    assert.doesNotMatch(html, /\son[a-z]+=/i);
    const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]).filter((s) => s.startsWith('/'));
    assert.deepEqual(scripts, ['/scripts/faq-table-focus.js', '/scripts/guia-details.js']);
    assert.match(html, /<script src="\/scripts\/guia-details\.js" defer><\/script>/);
});

test('no table has more than 3 columns and none sits in a sideways-scroll region', () => {
    const html = builtGuia();
    assert.doesNotMatch(html, /faq-table-scroll/);
    const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => m[0]);
    assert.equal(tables.length, 5);
    for (const table of tables) {
        assert.match(table, /<caption/);
        for (const row of table.match(/<tr[\s\S]*?<\/tr>/g)) {
            const cols = [...row.matchAll(/<t[hd]([^>]*)>/g)].reduce((n, m) => n + Number((m[1].match(/colspan="(\d+)"/) || [0, 1])[1]), 0);
            assert.ok(cols <= 3, `row with ${cols} columns`);
        }
    }
});

test('with every drawer closed the page shows under 2.000 words (live page: 5.158)', () => {
    const closed = textOf(visibleWhenClosed(builtGuia()));
    const words = closed.split(' ').filter(Boolean).length;
    assert.ok(words < 2000, `${words} words visible with drawers closed`);
});

test('plain-language copy: no tasa, tarifa, arancel, crédito fiscal, padrón or procesador outside drawers', () => {
    const closed = textOf(visibleWhenClosed(builtGuia()))
        .replace(/Arancel máximo/g, '')
        .replace(/tasa de interés/g, '');
    for (const term of [/\btasa\b/i, /\btarifa/i, /\barancel/i, /crédito fiscal/i, /\bpadrón/i, /\bprocesador/i, /\bcomisiones? real/i]) {
        assert.doesNotMatch(closed, term, String(term));
    }
    assert.doesNotMatch(closed, /[—–]/, 'no dashes in new copy');
    assert.doesNotMatch(closed, /descubrí|simplemente/i);
});

test('takeaway figures come from the data, not from copy', () => {
    const ctx = guide.render().ctx;
    const debit = rateExtremes(ctx, 'Débito');
    const credit = rateExtremes(ctx, 'Crédito');
    assert.deepEqual([debit.min, debit.max, credit.min, credit.max], ['0,8', '3,14', '1,8', '7,28']);
    const html = builtGuia();
    assert.match(html, /Con débito, las comisiones publicadas van de 0,8 % \+ IVA a 3,14 % \+ IVA\. Con crédito en 1 pago, de 1,8 % \+ IVA a 7,28 % \+ IVA\./);
    assert.match(html, /\$6\.100 \+ IVA en Payway y \$51\.500 \+ IVA en Getnet desde el mes 13/);
    assert.match(html, /entre 8,80 % y 20,30 % de la venta/);
    // A changed rate changes the extremes.
    const changed = JSON.parse(JSON.stringify(ctx.data));
    changed.find((e) => e.id === 'mercadopago').fees.find((f) => f.concept === 'Point - Débito').rate = '9.99% + IVA';
    const next = guide.makeContext({ data: changed, sources: ctx.sources });
    assert.equal(rateExtremes(next, 'Débito').max, '9,99');
});

test('every external source link of the guide is still on the page', () => {
    const html = builtGuia();
    const md = guideMarkdown(root);
    const urls = [...new Set([...md.matchAll(/<(https?:\/\/[^>]+)>/g)].map((m) => m[1]))];
    assert.ok(urls.length >= 30);
    for (const url of urls) assert.ok(html.includes(`href="${url.replace(/&/g, '&amp;')}"`), url);
});

test('the missing-terminal note and takeaway name the providers from the data, for any number of incomplete rows', () => {
    assert.equal(providerName({ name: 'Banco Provincia vía Fiserv, sin terminal' }), 'Banco Provincia');
    assert.equal(providerName({ name: 'Otro banco, sin terminal' }), 'Otro banco');
    assert.equal(missingTerminalClause([{ partial: false, provider: 'A' }]), '');
    assert.equal(missingTerminalClause([{ partial: true, provider: 'Banco Provincia' }]), ', sin contar la terminal de Banco Provincia');
    assert.equal(
        missingTerminalClause([{ partial: true, provider: 'A' }, { partial: true, provider: 'B' }, { partial: true, provider: 'C' }, { partial: false, provider: 'D' }]),
        ', sin contar la terminal de A, B y C',
    );
    const rows = rankedRows(guide.render().ctx, guide.PROFILES[0], true);
    for (const r of rows.filter((x) => x.partial)) assert.equal(r.row.noteText, `Falta sumar la terminal: ${r.provider} no publica su costo.`);
});

test('breadcrumb JSON-LD keeps the live name (issue 153 review)', () => {
    assert.deepEqual(pageMeta().breadcrumbNames, ['Guía de costos ocultos']);
    assert.match(builtGuia(), /"name": "Guía de costos ocultos"/);
});
