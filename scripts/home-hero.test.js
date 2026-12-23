'use strict';
// The home page redesign (issue 185): hero bar chart, spread callout, answer card,
// ranked table, sources strip with the verification date, home-only palette and fonts.
// Three layers: the committed HTML and CSS, app.js run against a small fake DOM, and
// Chrome (CHROME, puppeteer-core). With REQUIRE_BROWSER_TESTS=1 (CI) a missing browser fails.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const fees = require('./fees/index.js');
const { build } = require('./prerender');
const { formatDate, verificationSummary, isStale, markStale, buildTime } = require('./verification-date');

let puppeteer;
let AxePuppeteer;
try {
    puppeteer = require('puppeteer-core');
} catch {
    puppeteer = null;
}
try {
    AxePuppeteer = require('@axe-core/puppeteer').default;
} catch {
    AxePuppeteer = null;
}

const root = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readData = () => JSON.parse(read('data.json'));
// As the prerender reads it: a source 14 days behind the newest one is unverified. The
// weekly job runs these tests on whatever it scraped, so nothing here names a winner.
const checkedData = (data = readData()) => markStale(data, buildTime(data));
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/[\s ]+/g, ' ').trim();
const region = (html, name) => html.match(new RegExp(`<!-- build:${name} -->([\\s\\S]*?)<!-- /build:${name} -->`))[1];
const pesos = (text) => Number(text.replace(/[^\d,]/g, '').replace(',', '.'));

// The bars in a chart's HTML: id, state, width in % and the amounts shown.
function bars(html) {
    return [...html.matchAll(/<li class="bar-row([^"]*)" data-bar="([^"]+)">([\s\S]*?)<\/li>/g)].map(([, state, id, body]) => ({
        id,
        state: state.trim(),
        width: Number((body.match(/<rect class="bar" width="([\d.]+)%"/) || [])[1] || 0),
        amounts: plain(body.match(/<span class="bar-val[^"]*">([\s\S]*)<\/span>/)[1]).match(/\$[\d.,]+/g)?.map(pesos) || []
    }));
}

// What each provider's bar must show, worked out here from the ranking, not from chartRows.
function expectedFees(data, type, amount) {
    return Object.fromEntries(fees.ranking(data, type).map((o) =>
        [o.entityId, [...new Set([o.min, o.max])].map((rate) => Math.round(amount * (rate / 100) * 1.21))]));
}

function assertChart(html, data, type, amount) {
    const drawn = bars(html);
    const expected = expectedFees(data, type, amount);
    assert.deepEqual(drawn.map((b) => b.id).sort(), data.map((e) => e.id).sort(), `${type}: one bar row per provider`);
    const top = Math.max(...Object.values(expected).flat());
    for (const bar of drawn) {
        const want = expected[bar.id];
        if (!want) {
            assert.equal(bar.state, 'is-missing', `${bar.id} publishes no ${type} cost`);
            assert.equal(bar.width, 0);
            continue;
        }
        assert.deepEqual(bar.amounts, want, `${type}: ${bar.id} fee`);
        // Scaled to the largest fee, a range at its upper end.
        assert.ok(Math.abs(bar.width - (Math.max(...want) / top) * 100) < 0.1, `${type}: ${bar.id} bar is ${bar.width} %`);
    }
    const ranked = drawn.filter((b) => b.state !== 'is-missing');
    assert.deepEqual(ranked.map((b) => b.width), ranked.map((b) => b.width).sort((a, b) => a - b), `${type}: cheapest first`);
    // The lowest cost and its ties are highlighted, except an unverified source.
    const unverified = new Set(data.filter((e) => e.unverified).map((e) => e.id));
    for (const bar of ranked) {
        const isLow = String(expected[bar.id]) === String(expected[ranked[0].id]);
        assert.equal(bar.state === 'is-best', isLow && !unverified.has(bar.id), `${type}: ${bar.id} is "${bar.state}"`);
    }
    assert.equal(ranked[ranked.length - 1].state, 'is-worst');
    assert.equal(ranked[ranked.length - 1].width, 100);
    return ranked;
}

// A range at either end, or a published maximum at the top, makes the gap an upper bound.
function assertSpread(html, ranked, data, type, at) {
    const low = ranked[0];
    const top = ranked[ranked.length - 1];
    const gap = Math.max(...top.amounts) - Math.min(...low.amounts);
    const isMaximum = fees.ranking(data, type).find((o) => o.entityId === top.id).isMaximum;
    const upTo = low.amounts.length > 1 || top.amounts.length > 1 || isMaximum ? 'Hasta ' : '';
    assert.equal(plain(html), `${upTo}${fees.money(gap)} de diferencia entre el más barato y el más caro, en una sola venta.`, at);
}

// ---------- The committed page ----------

test('the prerendered chart shows the 8 providers for $100.000 with débito', () => {
    const html = read('index.html');
    const data = checkedData();
    const ranked = assertChart(region(html, 'chart'), data, 'debito', 100000);
    assert.equal(bars(region(html, 'chart')).length, 8);
    assert.equal(ranked.length, 8);
    assert.equal(plain(region(html, 'chart-caption')), 'Comisión + IVA que te descuentan de $100.000 con débito');
    assertSpread(region(html, 'chart-spread'), ranked, data, 'debito', 'default');
    assert.match(html, /id="monto"[^>]*value="100\.000"/, 'the field starts at the amount the page is built for');
});

test('chart rows and spread are right for every payment type and amount', () => {
    const data = readData();
    for (const type of ['debito', 'credito', 'qr']) {
        for (const amount of [10000, 100000, 2500000]) {
            const ranked = assertChart(fees.chartBarsHtml(data, type, amount, true), data, type, amount);
            assertSpread(fees.chartSpreadHtml(data, type, amount, true), ranked, data, type, `${type} ${amount}`);
        }
    }
});

test('the spread callout has no gap to report when every fee is the same', () => {
    const one = (id) => ({ id, name: id, color: 'x', fees: [{ concept: 'Débito', term: '1 día', rate: '1% + IVA' }] });
    assert.equal(fees.chartSpreadHtml([one('a'), one('b')], 'debito', 10000, true), 'Todos descuentan lo mismo en esta venta.');
    assert.equal(fees.chartSpreadHtml([one('a')], 'debito', 10000, true), '');
});

test('the spread callout says "Hasta" when the gap is only an upper bound', () => {
    const mk = (id, rate, max = false) => ({ id, name: id, color: 'x', ratesAreMaximum: max, fees: [{ concept: 'QR', term: 'Inmediato', rate }] });
    const spread = (...entities) => plain(fees.chartSpreadHtml(entities, 'qr', 100000, true));
    const rest = 'de diferencia entre el más barato y el más caro, en una sola venta.';
    assert.equal(spread(mk('a', '1% + IVA'), mk('b', '2% + IVA')), `$1.210 ${rest}`);
    assert.equal(spread(mk('a', '1% + IVA'), mk('b', '1% - 2% + IVA')), `Hasta $1.210 ${rest}`);
    assert.equal(spread(mk('a', '1% + IVA'), mk('b', '2% + IVA', true)), `Hasta $1.210 ${rest}`);
    assert.equal(spread(mk('a', '1% - 1.5% + IVA'), mk('b', '2% + IVA')), `Hasta $1.210 ${rest}`);
});

test('the bars carry their width as an SVG attribute, and the page adds no inline style, script or handler', () => {
    const html = read('index.html');
    assert.doesNotMatch(region(html, 'chart'), /style=/);
    const styled = [...html.matchAll(/<(\w+)[^>]*\sstyle="[^"]*"/g)].map((m) => m[1]);
    assert.deepEqual(styled, ['ins', 'ins'], 'only the two ad units have a style attribute');
    const handlers = [...html.matchAll(/<\w+[^>]*\s(on[a-z]+)="([^"]*)"/g)].map((m) => `${m[1]}=${m[2]}`);
    // Both were there before the redesign; the CSP lists their hashes.
    assert.deepEqual(handlers, ["onerror=document.documentElement.classList.add('ads-blocked')", 'onsubmit=return false']);
});

test('H1, subtitle and the one call to action match the approved copy', () => {
    const html = read('index.html');
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.equal(plain(html.match(/<h1[\s\S]*?<\/h1>/)[0]), 'Cuánto te queda de cada venta.');
    assert.equal(plain(html.match(/<p class="hero-sub">[\s\S]*?<\/p>/)[0]), 'Compará cuánto te descuenta cada proveedor por cobrar con tarjeta o QR, con IVA y plazo de acreditación.');
    const cta = [...html.matchAll(/<a class="hero-cta" href="([^"]+)">([\s\S]*?)<\/a>/g)];
    assert.deepEqual(cta.map((m) => [m[1], plain(m[2])]), [['#comparacion', 'Ver los 8 proveedores']]);
    assert.match(html, /<section[^>]*id="comparacion"/);
});

// The rows that must be tagged "Menor costo", worked out from the rates: the cheapest
// exact and verified rate, and every verified provider with that same cost (issue 185).
function expectedBest(data, type) {
    const verified = fees.ranking(data, type).filter((o) => !o.unverified);
    const exact = verified.filter((o) => !o.isMaximum).sort((a, b) => a.min - b.min || a.max - b.max)[0];
    return exact ? verified.filter((o) => o.min === exact.min && o.max === exact.max).map((o) => o.entityId).sort() : [];
}

function assertRankedTable(html, data) {
    assert.equal(plain(region(html, 'heading')), 'Los 8 proveedores, de menor a mayor costo');
    const rows = [...region(html, 'results').matchAll(/<tr role="row" class="result-row([^"]*)" data-entity="([^"]+)">([\s\S]*?)<\/tr>/g)];
    assert.deepEqual(rows.map((r) => r[2]).sort(), data.map((e) => e.id).sort());
    const best = expectedBest(data, 'debito');
    // The tint (is-best) and the tag go together, on those rows only.
    assert.deepEqual(rows.filter((r) => r[1].includes('is-best')).map((r) => r[2]).sort(), best);
    assert.deepEqual(rows.filter((r) => r[3].includes('<span class="result-tag">Menor costo</span>')).map((r) => r[2]).sort(), best);
    assert.equal((region(html, 'results').match(/result-tag/g) || []).length, best.length);
    return best;
}

test('the ranked table lists the 8 providers and tags every row tied at the lowest cost', () => {
    assertRankedTable(read('index.html'), checkedData());
});

test('the tag follows the rates: a tie, one winner, and an unverified winner', () => {
    const html = read('index.html');
    // Every source verified on the same day, débito at 2 % except the given rates.
    const withDebit = (rates) => readData().map((e) => ({
        ...e,
        ratesAreMaximum: false,
        lastUpdated: '2026-11-30T12:00:00.000Z',
        fees: e.fees.map((f) => (/Débito/.test(f.concept) ? { ...f, rate: rates[e.id] || '2% + IVA' } : f))
    }));
    const tagged = (data) => assertRankedTable(build(data, html).html, checkedData(data));
    const maximum = '0.8% + IVA (máximo publicado)';
    assert.deepEqual(tagged(withDebit({ bapro: '0.8% + IVA', galicia: maximum })), ['bapro', 'galicia']);
    assert.deepEqual(tagged(withDebit({ bapro: '0.8% + IVA', galicia: '0.9% + IVA (máximo publicado)' })), ['bapro']);
    const stale = withDebit({ bapro: '0.8% + IVA', galicia: maximum, clover: '1% + IVA' });
    stale.find((e) => e.id === 'bapro').lastUpdated = '2026-11-01T12:00:00.000Z';
    assert.deepEqual(tagged(stale), ['clover'], 'neither the unverified row nor a lone maximum is "Menor costo"');
});

test('the sentence under the table names the providers the table tags "Menor costo"', () => {
    const data = checkedData();
    const text = plain(region(read('index.html'), 'home-answer'));
    const names = (type) => expectedBest(data, type)
        .map((id) => fees.displayName(data.find((e) => e.id === id).name).replace(/ \(.*\)$/, '')).sort();
    const listed = [...text.matchAll(/ en (débito|crédito) \(([^)]*)\)/g)].map((m) => [m[1], m[2].split(/, | y /).sort()]);
    const debit = names('debito');
    const credit = names('credito');
    // Shared winners are named once, after crédito.
    const want = String(debit) === String(credit) ? [['crédito', credit]] : [['débito', debit], ['crédito', credit]];
    assert.deepEqual(listed, want);
});

test('the verification date is in the sources strip and not in the home header', () => {
    const html = read('index.html');
    const { datetime } = verificationSummary(readData());
    const when = formatDate(datetime);
    const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
    assert.doesNotMatch(header, /Verificado|Verif\.|<time|site-updated/);
    const strip = html.match(/<section class="trust"[\s\S]*?<\/section>/)[0];
    assert.match(strip, /De dónde salen estos números/);
    // The count of stale sources is part of the line, only in a week that has some.
    const stale = readData().filter((e) => isStale(e.lastUpdated, buildTime(readData()))).length;
    const suffix = stale ? `<span class="site-stale"> · ${stale} ${stale === 1 ? 'fuente' : 'fuentes'} sin verificar</span>` : '';
    assert.ok(strip.includes(`<time id="globalLastUpdated" datetime="${datetime}">verificadas el <span class="updated-date">${when}</span>${suffix}</time>`));
    assert.match(strip, /<a href="\/cambios\/">Registro de cambios<\/a>/);
    assert.match(strip, /<a href="https:\/\/github\.com\/[^"]+" rel="noopener" target="_blank">Código abierto en GitHub<\/a>/);
    for (const e of readData()) assert.ok(strip.includes(`href="${fees.escapeHtml(e.feeUrl)}"`), `${e.id} source link`);
    assert.ok(html.indexOf('id="resultados"') < html.indexOf('id="fuentes"'), 'the strip sits below the ranked table');
    // The other pages keep the date in their header.
    for (const page of ['guia', 'cambios', 'clover']) {
        assert.match(read(`${page}/index.html`).match(/<header class="site-header">[\s\S]*?<\/header>/)[0], /<p class="site-updated"><time id="globalLastUpdated"/);
    }
});

test('the strip date follows data.json: a new date, a stale source and no date', () => {
    const html = read('index.html');
    const strip = (data) => region(build(data, html).html, 'updated');
    const at = (iso) => readData().map((e) => ({ ...e, lastUpdated: iso }));
    assert.equal(plain(strip(at('2026-11-05T12:00:00.000Z'))), `verificadas el ${plain(formatDate('2026-11-05T12:00:00.000Z'))}`);
    const oneOld = at('2026-11-30T12:00:00.000Z');
    oneOld[0].lastUpdated = '2026-11-01T12:00:00.000Z';
    assert.match(plain(strip(oneOld)), / · 1 fuente sin verificar$/);
    assert.equal(plain(strip(at(undefined))), 'sin fecha de verificación');
});

// ---------- Fonts and palette ----------

const homeBlock = () => read('input.css').match(/\n\.home \{([^}]*)\}/)[1];

test('fonts: Archivo and IBM Plex Mono are self-hosted, published and scoped to the home', () => {
    const css = read('input.css');
    const { publishedFiles } = require('./build-site');
    const published = new Set(publishedFiles());
    const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => m[1]).filter((f) => /Archivo|IBM Plex Mono/.test(f));
    assert.equal(faces.length, 8);
    for (const face of faces) {
        const file = face.match(/url\('\/(assets\/fonts\/[^']+\.woff2)'\)/)[1];
        assert.ok(published.has(file), `${file} is published`);
        assert.equal(fs.readFileSync(path.join(root, file)).toString('latin1', 0, 4), 'wOF2', file);
        assert.match(face, /unicode-range: U\+/);
        assert.match(face, /font-display: swap/);
    }
    for (const license of ['OFL-Archivo.txt', 'OFL-IBMPlexMono.txt']) assert.match(read(`assets/fonts/${license}`), /SIL OPEN FONT LICENSE/i);
    assert.match(homeBlock(), /--font-sans: 'Archivo'/);
    assert.match(css.match(/@theme static \{[\s\S]*?\n\}/)[0], /--font-sans: 'Figtree'/, 'the other pages keep Figtree');
    assert.match(read('_headers'), /font-src 'self'/);
    assert.match(read('index.html'), /<body class="home">/);
    for (const page of ['guia', 'cambios', 'clover', 'mercado-pago', 'uala-bis', 'getnet', 'naranja-x', 'payway']) {
        assert.doesNotMatch(read(`${page}/index.html`), /class="home"|archivo-latin|ibm-plex/, page);
    }
});

test('"Te acreditan" is not a mono column; the amounts and rates are', () => {
    const row = region(read('index.html'), 'results').match(/<tr[\s\S]*?<\/tr>/)[0];
    assert.match(row, /<td role="cell" class="result-payout" data-l="Te acreditan">/);
    for (const cell of ['result-fee', 'result-keep']) assert.match(row, new RegExp(`class="${cell} num"`));
    // .num is the only selector that sets the mono family.
    const css = read('input.css').replace(/@font-face \{[^}]*\}/g, '');
    const mono = [...css.matchAll(/([^{}]+)\{[^{}]*font-family:\s*var\(--font-mono\)/g)].map((m) => m[1].trim());
    assert.deepEqual(mono, ['.home .num']);
});

test('the home palette is the approved one and passes contrast', () => {
    const token = (name) => {
        const m = homeBlock().match(new RegExp(`--color-${name}: (#[0-9a-f]{6})`)) || read('input.css').match(new RegExp(`--color-${name}: (#[0-9a-f]{6})`));
        return m[1];
    };
    const approved = { forest: '#064e3b', paper: '#ffffff', sunken: '#f4f6f5', mint: '#a7f3d0', 'keep-deep': '#065f46', fee: '#9a3412', 'keep-tint': '#ecfdf5' };
    for (const [name, hex] of Object.entries(approved)) assert.equal(token(name), hex, name);
    const lum = (hex) => [16, 8, 0].map((shift) => {
        const c = ((parseInt(hex.slice(1), 16) >> shift) & 255) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    };
    for (const fg of ['ink', 'ink-soft', 'ink-muted', 'keep', 'keep-deep', 'fee', 'link', 'stale']) {
        for (const bg of ['paper', 'sunken', 'keep-tint', 'stale-tint']) {
            assert.ok(ratio(token(fg), token(bg)) >= 4.5, `${fg} on ${bg}: ${ratio(token(fg), token(bg)).toFixed(2)}`);
        }
    }
    for (const bg of ['paper', 'keep-tint']) assert.ok(ratio(token('keep-deep'), token(bg)) >= 7, `kept amount on ${bg}`);
    for (const bg of ['forest', 'forest-deep']) {
        for (const fg of ['mint', 'mint-soft']) assert.ok(ratio(token(fg), token(bg)) >= 4.5, `${fg} on ${bg}`);
        assert.ok(ratio('#ffffff', token(bg)) >= 4.5, `white on ${bg}`);
    }
});

// ---------- app.js against a fake DOM ----------

function element(attrs = {}) {
    const listeners = {};
    return {
        attributes: attrs,
        dataset: {},
        value: attrs.value ?? '',
        checked: Boolean(attrs.checked),
        hidden: false,
        textContent: '',
        innerHTML: '',
        listeners,
        setAttribute(n, v) { this.attributes[n] = v; },
        getAttribute(n) { return this.attributes[n] ?? null; },
        removeAttribute(n) { delete this.attributes[n]; },
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        fire(type, event = {}) { for (const fn of listeners[type] || []) fn({ target: this, ...event }); },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        closest() { return null; },
        setSelectionRange() {},
        select() {},
        focus() {},
        blur() {}
    };
}

function bootHome({ datosText = JSON.stringify(readData()) } = {}) {
    const ids = ['resultados', 'resultados-titulo', 'resultados-estado', 'resultados-aparte', 'monto-error', 'globalLastUpdated',
        'comparacion-titulo', 'respuesta', 'grafico', 'grafico-titulo', 'grafico-barras', 'grafico-diferencia', 'provincia-actual'];
    const el = Object.fromEntries(ids.map((id) => [id, element({ id })]));
    el.monto = element({ id: 'monto', value: '100.000' });
    el.iva = element({ id: 'iva', checked: true });
    el['tu-provincia'] = element({ id: 'tu-provincia', value: 'Buenos Aires' });
    el['tu-provincia'].id = 'tu-provincia';
    el.datos = element({ id: 'datos' });
    el.datos.textContent = datosText;
    el.calculadora = element({ id: 'calculadora' });
    const picked = { medio: 'debito', cuotas: '1', orden: 'costo' };
    const radio = (sel) => ({ value: picked[sel.match(/name="(\w+)"/)[1]] });
    el.calculadora.querySelector = (sel) => (/:checked$/.test(sel) ? radio(sel) : null);
    const list = el.resultados;
    list.closest = () => element();
    list.querySelector = (sel) => {
        if (sel === '#tu-provincia') return el['tu-provincia'];
        return sel === '.result-row' && list.innerHTML.includes('result-row') ? element() : null;
    };
    const document = {
        getElementById: (id) => el[id] || null,
        querySelector: (sel) => (/orden/.test(sel) ? radio(sel) : null),
        querySelectorAll: () => []
    };
    const quiet = { ...console, error() {} };
    const window = { document, matchMedia: () => ({ matches: false }), location: { hash: '' }, addEventListener() {} };
    // Timers only drive the announcement and analytics; the visible redraw is synchronous.
    const ctx = vm.createContext({ window, document, console: quiet, Intl, setTimeout: () => 0, clearTimeout() {} });
    for (const file of ['verification-date.js', 'fees.js']) vm.runInContext(read(`scripts/${file}`), ctx);
    window.fees = ctx.fees;
    window.verificationDate = ctx.verificationDate;
    vm.runInContext(read('scripts/app.js'), ctx);
    return {
        el,
        type(value) { el.monto.value = value; el.monto.fire('input', { inputType: 'insertFromPaste', data: null }); },
        pick(name, value) { picked[name] = value; el.calculadora.fire('change'); },
        province(value) {
            el['tu-provincia'].value = value;
            list.fire('change', { target: el['tu-provincia'] });
            el.calculadora.fire('change');
        }
    };
}

function assertHero({ el }, data, type, amount, at) {
    const ranked = assertChart(el['grafico-barras'].innerHTML, data, type, amount);
    assertSpread(el['grafico-diferencia'].innerHTML, ranked, data, type, at);
    const phrase = { debito: 'débito', credito: 'crédito', qr: 'QR' }[type];
    assert.equal(plain(el['grafico-titulo'].innerHTML), `Comisión + IVA que te descuentan de ${fees.money(amount)} con ${phrase}`, at);
    assert.equal(el.respuesta.innerHTML, fees.answerHtml(data, type, amount, true), `${at}: answer card`);
    return ranked;
}

test('live: the chart, callout and answer follow the amount and Débito / Crédito / QR', () => {
    // Verified now, so an old checkout does not turn every source stale.
    const home = bootHome({ datosText: JSON.stringify(readData().map((e) => ({ ...e, lastUpdated: new Date().toISOString() }))) });
    const data = readData();
    const answers = new Set();
    for (const type of ['credito', 'qr', 'debito']) {
        home.pick('medio', type);
        for (const [text, amount] of [['250.000', 250000], ['40.000', 40000]]) {
            home.type(text);
            assertHero(home, data, type, amount, `${type} ${text}`);
            answers.add(home.el.respuesta.innerHTML);
        }
    }
    assert.equal(answers.size, 6);
    // Ualá Bis publishes no QR cost: it stays in the chart, without a bar.
    home.pick('medio', 'qr');
    assert.equal(bars(home.el['grafico-barras'].innerHTML).length, 8);
    assert.match(home.el['grafico-barras'].innerHTML, /data-bar="uala"[\s\S]*?No lo publica/);
    assert.equal(home.el['comparacion-titulo'].textContent, '7 de 8 proveedores, de menor a mayor costo');
});

test('live: the Mercado Pago province moves its bar and the note under the button', () => {
    const home = bootHome({ datosText: JSON.stringify(readData().map((e) => ({ ...e, lastUpdated: new Date().toISOString() }))) });
    const mp = () => bars(home.el['grafico-barras'].innerHTML).find((b) => b.id === 'mercadopago').amounts;
    home.type('100.000');
    const before = mp();
    home.province('Chaco');
    assert.notDeepEqual(mp(), before);
    assertHero(home, fees.withProvince(readData(), 'Chaco'), 'debito', 100000, 'Chaco');
    assert.equal(home.el['provincia-actual'].textContent, 'Chaco');
});

test('live: an invalid amount dims the last hero numbers and hides them from screen readers', () => {
    const home = bootHome();
    home.type('200.000');
    home.type('abc');
    for (const id of ['respuesta', 'grafico']) {
        assert.equal(home.el[id].dataset.stale, '', id);
        assert.equal(home.el[id].getAttribute('aria-hidden'), 'true', id);
    }
    assert.equal(bars(home.el['grafico-barras'].innerHTML).length, 8);
    home.type('200.000');
    assert.equal('stale' in home.el.grafico.dataset, false);
    assert.equal(home.el.grafico.getAttribute('aria-hidden'), null);
});

test('live: unreadable data replaces the answer and hides the chart', () => {
    const { el } = bootHome({ datosText: '{not json' });
    assert.match(el.respuesta.innerHTML, /No pudimos cargar las comisiones/);
    assert.equal(el.grafico.hidden, true);
    assert.match(el.resultados.innerHTML, /^<tr role="row"><td role="cell" class="result-empty" colspan="6">/);
});

test('live: the strip date is written from the page data, with the stale count', () => {
    const data = readData().map((e) => ({ ...e, lastUpdated: new Date().toISOString() }));
    const fresh = bootHome({ datosText: JSON.stringify(data) }).el.globalLastUpdated;
    assert.equal(plain(fresh.innerHTML), `verificadas el ${plain(formatDate(verificationSummary(data).datetime))}`);
    assert.equal(fresh.getAttribute('datetime'), verificationSummary(data).datetime);
    data[0].lastUpdated = '2020-01-01T00:00:00.000Z';
    const old = bootHome({ datosText: JSON.stringify(data) }).el.globalLastUpdated;
    assert.equal(old.getAttribute('datetime'), verificationSummary(data).datetime);
    assert.match(plain(old.innerHTML), /^verificadas el .+ · 1 fuente sin verificar$/);
});

// ---------- Chrome ----------

function staticServer() {
    const types = {
        '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
        '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json'
    };
    return http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const full = path.join(root, file);
        if (file.includes('..') || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404);
            res.end();
            return;
        }
        res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'text/html' });
        res.end(fs.readFileSync(full));
    });
}

async function withHome(t, fn) {
    const required = process.env.REQUIRE_BROWSER_TESTS === '1';
    if (!puppeteer) {
        assert.ok(!required, 'puppeteer-core is required in CI');
        t.skip('puppeteer-core not installed');
        return;
    }
    if (!fs.existsSync(CHROME)) {
        assert.ok(!required, `Chrome not found at ${CHROME}`);
        t.skip('Chrome missing');
        return;
    }
    const server = staticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] });
    try {
        await fn(async (width, height = 900) => {
            const page = await browser.newPage();
            await page.setRequestInterception(true);
            page.on('request', (req) => (req.url().startsWith(origin) || req.url().startsWith('data:') ? req.continue() : req.abort()));
            await page.setViewport({ width, height, deviceScaleFactor: 1 });
            await page.goto(origin, { waitUntil: 'networkidle0', timeout: 120000 });
            await page.evaluate(() => document.fonts.ready);
            return page;
        });
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
    }
}

test('browser: "Te acreditan" renders in Archivo and the amounts in IBM Plex Mono', async (t) => {
    await withHome(t, async (open) => {
        for (const width of [390, 1440]) {
            const page = await open(width);
            const family = await page.evaluate(() => {
                const first = (sel) => [...new Set([...document.querySelectorAll(sel)].map((el) => getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '')))];
                return {
                    payout: first('#resultados .result-payout, #resultados .result-payout *'),
                    amounts: first('#resultados .result-fee, #resultados .result-keep, .answer-figure, .bar-val.num'),
                    h1: first('h1'),
                    loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')),
                };
            });
            assert.deepEqual(family.payout, ['Archivo'], `${width}px`);
            assert.deepEqual(family.amounts, ['IBM Plex Mono'], `${width}px`);
            assert.deepEqual(family.h1, ['Archivo'], `${width}px`);
            for (const name of ['Archivo', 'IBM Plex Mono']) assert.ok(family.loaded.includes(name), `${name} file loaded at ${width}px`);
            await page.close();
        }
    });
});

test('browser: bars are drawn to scale and update live; sizes and mobile order match the spec', async (t) => {
    await withHome(t, async (open) => {
        for (const [width, h1, figure] of [[390, '40px', '48px'], [1440, '64px', '56px']]) {
            const page = await open(width);
            const chart = () => page.evaluate(() => ({
                rows: document.querySelectorAll('.bar-row').length,
                bars: [...document.querySelectorAll('.bar-row')].map((li) => {
                    const track = li.querySelector('.bar-track').getBoundingClientRect().width;
                    const bar = li.querySelector('.bar');
                    return bar ? Math.round((bar.getBoundingClientRect().width / track) * 100) : 0;
                }),
                tracks: new Set([...document.querySelectorAll('.bar-track')].map((s) => Math.round(s.getBoundingClientRect().width)).filter(Boolean)).size,
                text: document.querySelector('#grafico').textContent,
            }));
            const debit = await chart();
            assert.equal(debit.rows, 8);
            assert.equal(Math.max(...debit.bars), 100);
            assert.equal(debit.tracks, 1, 'all bars share one scale');
            await page.click('input[name="medio"][value="credito"]');
            const credit = await chart();
            assert.notEqual(credit.text, debit.text);
            assert.match(credit.text, /con crédito/);
            await page.click('#monto');
            await page.keyboard.type('50000');
            assert.match((await chart()).text, /de \$50\.000 con crédito/);
            await page.click('input[name="medio"][value="qr"]');
            assert.match((await chart()).text, /con QR/);
            const m = await page.evaluate(() => {
                const top = (sel) => document.querySelector(sel).getBoundingClientRect().top;
                return {
                    h1: getComputedStyle(document.querySelector('h1')).fontSize,
                    figure: getComputedStyle(document.querySelector('.answer-figure')).fontSize,
                    tops: ['h1', '.hero-sub', '.calc-card', '#grafico'].map(top),
                };
            });
            assert.equal(m.h1, h1);
            assert.equal(m.figure, figure);
            if (width === 390) assert.deepEqual(m.tops, [...m.tops].sort((a, b) => a - b), 'H1, subtitle, card, chart');
            await page.close();
        }
    });
});

test('browser: no overflow at the largest amount, 44 px targets, date in the strip, 0 axe violations', async (t) => {
    await withHome(t, async (open) => {
        for (const width of [320, 360, 390, 768, 1024, 1440]) {
            const page = await open(width);
            await page.click('#monto');
            await page.keyboard.type('100000000');
            for (const value of ['credito', 'qr', 'debito']) {
                await page.click(`input[name="medio"][value="${value}"]`);
                const m = await page.evaluate(() => {
                    const box = (el) => el.getBoundingClientRect();
                    const card = box(document.querySelector('.calc-card'));
                    return {
                        overflow: document.documentElement.scrollWidth - window.innerWidth,
                        figureOut: box(document.querySelector('.answer-figure')).right - card.right,
                        figureScroll: document.querySelector('.answer-figure').scrollWidth - document.querySelector('.answer-figure').clientWidth,
                        rankOut: document.querySelector('.rank').scrollWidth - document.querySelector('.results').clientWidth,
                    };
                });
                assert.equal(m.overflow, 0, `${value} at ${width}px`);
                assert.ok(m.figureOut <= 0 && m.figureScroll <= 0, `answer figure fits the card: ${value} at ${width}px`);
                assert.ok(m.rankOut <= 0 || width < 768, `ranked table fits: ${value} at ${width}px`);
            }
            const info = await page.evaluate(() => {
                const tall = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.getBoundingClientRect().height && el.getBoundingClientRect().height < 44).map((el) => el.textContent.trim());
                return {
                    small: tall('.hero-cta, .medio-options label, .sort-options label, .iva-toggle, .sources a, #tu-provincia'),
                    headerDates: document.querySelectorAll('.site-header time').length,
                    strip: document.querySelector('.trust #globalLastUpdated').textContent,
                };
            });
            assert.deepEqual(info.small, [], `targets under 44px at ${width}px`);
            assert.equal(info.headerDates, 0);
            assert.match(info.strip, /^verificadas el \d{1,2}/);
            if (AxePuppeteer) {
                const { violations } = await new AxePuppeteer(page).analyze();
                assert.deepEqual(violations.map((v) => v.id), [], `axe at ${width}px`);
            } else {
                assert.ok(process.env.REQUIRE_BROWSER_TESTS !== '1', '@axe-core/puppeteer is required in CI');
            }
            await page.close();
        }
    });
});
