const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');

function createElement(tag, attrs = {}) {
    const el = {
        tagName: tag.toUpperCase(),
        attributes: { ...attrs },
        children: [],
        parent: null,
        classList: {
            _set: new Set((attrs.class || '').split(/\s+/).filter(Boolean)),
            add(...c) { c.forEach((x) => this._set.add(x)); },
            contains(c) { return this._set.has(c); },
        },
        style: {},
        dataset: attrs.dataset || {},
        hidden: false,
        disabled: false,
        checked: Boolean(attrs.checked),
        value: attrs.value ?? '',
        textContent: '',
        innerHTML: '',
        animate: null,
        get id() { return this.attributes.id; },
        set id(v) { this.attributes.id = v; },
        getAttribute(n) { return this.attributes[n] ?? null; },
        setAttribute(n, v) { this.attributes[n] = v; },
        removeAttribute(n) { delete this.attributes[n]; },
        appendChild(child) { child.parent = this; this.children.push(child); return child; },
        querySelector(sel) {
            const radio = sel.match(/^input\[name="(medio|orden|cuotas)"\]:checked$/);
            if (radio) {
                const name = radio[1];
                const walk = (n) => {
                    if (n.tagName === 'INPUT' && n.attributes.name === name && n.checked) return n;
                    for (const c of n.children || []) { const f = walk(c); if (f) return f; }
                    return null;
                };
                return walk(this);
            }
            return null;
        },
        querySelectorAll() { return []; },
        closest() { return { dataset: {} }; },
        addEventListener() {},
        removeAttribute() {},
        setSelectionRange() {},
        select() {},
        blur() {},
        focus() {},
    };
    return el;
}

function bootApp({ amount = '100.000', medio = 'debito', cuotas = '1', datos, province = 'Buenos Aires', provinceTable, gtag } = {}) {
    const data = datos || JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const form = createElement('form', { id: 'calculadora' });
    const monto = createElement('input', { id: 'monto', value: amount });
    const iva = createElement('input', { id: 'iva', type: 'checkbox', checked: true });
    const medioDebito = createElement('input', { name: 'medio', value: 'debito', checked: medio === 'debito' });
    const medioCredito = createElement('input', { name: 'medio', value: 'credito', checked: medio === 'credito' });
    const cuotasInputs = ['1', '3', '6', '12'].map((n) => createElement('input', { name: 'cuotas', value: n, checked: n === cuotas }));
    const ordenCosto = createElement('input', { name: 'orden', value: 'costo', checked: true });
    const ordenRapido = createElement('input', { name: 'orden', value: 'rapido' });
    // Disabled in the HTML; app.js enables it once the data is read.
    const provincia = createElement('select', { id: 'tu-provincia', value: province });
    provincia.disabled = true;
    form.appendChild(provincia);
    [monto, iva, medioDebito, medioCredito, ...cuotasInputs, ordenCosto, ordenRapido].forEach((n) => form.appendChild(n));

    const list = createElement('tbody', { id: 'resultados' });
    list.classList.add('results');
    const title = createElement('h2', { id: 'resultados-titulo' });
    title.textContent = 'Te quedan';
    const status = createElement('p', { id: 'resultados-estado' });
    const aside = createElement('p', { id: 'resultados-aparte' });
    const amountError = createElement('p', { id: 'monto-error' });
    const globalLastUpdated = createElement('time', { id: 'globalLastUpdated' });
    const datosEl = createElement('script', { id: 'datos', type: 'application/json' });
    datosEl.textContent = JSON.stringify(data);
    const provider = createElement('article', { id: 'entidad-bna', 'data-entity': 'bna' });
    const tableDataEl = provinceTable ? createElement('script', { id: 'provincias-tabla', type: 'application/json' }) : null;
    if (tableDataEl) tableDataEl.textContent = JSON.stringify(provinceTable);
    const tableNote = createElement('span', { class: 'u-sub u-sub-province' });
    const tableCells = [0, 1, 2, 3].map(() => createElement('td', { role: 'cell' }));
    const tableRow = createElement('tr', { id: 'entidad-mercadopago', 'data-entity': 'mercadopago' });
    tableRow.querySelectorAll = (sel) => (sel === 'td[role="cell"]' ? tableCells : []);
    tableRow.querySelector = (sel) => (sel === '.u-sub-province' ? tableNote : null);

    const byId = {
        calculadora: form,
        monto,
        iva,
        provincia,
        'tu-provincia': provincia,
        resultados: list,
        'resultados-titulo': title,
        'resultados-estado': status,
        'resultados-aparte': aside,
        'monto-error': amountError,
        globalLastUpdated,
        datos: datosEl,
        'entidad-bna': provider,
        'provincias-tabla': tableDataEl,
    };

    const document = {
        getElementById(id) { return byId[id] || null; },
        querySelector(sel) {
            if (sel === '[name="orden"]:checked') return ordenCosto.checked ? ordenCosto : ordenRapido;
            if (sel === 'input[name="orden"]:checked') return ordenCosto.checked ? ordenCosto : ordenRapido;
            if (sel === '#todas tr[data-entity="mercadopago"]') return provinceTable ? tableRow : null;
            return null;
        },
        querySelectorAll() { return []; },
    };

    const window = {
        document,
        fees: null,
        verificationDate: null,
        gtag: gtag || (() => {}),
        matchMedia() { return { matches: false }; },
        location: { hash: '' },
        addEventListener() {},
        Intl,
        setTimeout,
        clearTimeout,
        console,
    };
    list.closest = () => list;
    // The province select sits inside the Mercado Pago row of the results.
    list.querySelector = (sel) => (sel === '#tu-provincia' ? provincia : null);

    const ctx = { window, document, console, Intl, setTimeout, clearTimeout, gtag: window.gtag };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'verification-date.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'fees.js'), 'utf8'), ctx);
    window.fees = ctx.fees;
    window.verificationDate = ctx.verificationDate;
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), ctx);
    return { window, document, title, globalLastUpdated, list, provincia, aside, tableNote, tableCells };
}

test('app.js init runs without throwing', () => {
    assert.doesNotThrow(() => bootApp());
});

test('corrupt fee data clears the results title (issue 98)', () => {
    const form = createElement('form', { id: 'calculadora' });
    const monto = createElement('input', { id: 'monto', value: '100.000' });
    const iva = createElement('input', { id: 'iva', type: 'checkbox', checked: true });
    form.appendChild(monto);
    form.appendChild(iva);
    const list = createElement('tbody', { id: 'resultados' });
    const title = createElement('h2', { id: 'resultados-titulo' });
    title.textContent = 'Te quedan de $100.000 con débito';
    const datosEl = createElement('script', { id: 'datos', type: 'application/json' });
    datosEl.textContent = '{not json';
    const byId = {
        calculadora: form,
        monto,
        iva,
        resultados: list,
        'resultados-titulo': title,
        datos: datosEl,
    };
    const document = {
        getElementById: (id) => byId[id] || null,
        querySelectorAll: () => [],
    };
    const window = {
        document,
        fees: null,
        verificationDate: null,
        gtag() {},
        matchMedia: () => ({ matches: false }),
        location: { hash: '' },
        addEventListener() {},
        Intl,
        setTimeout,
        clearTimeout,
        console,
    };
    list.closest = () => list;
    const ctx = { window, document, console, Intl, setTimeout, clearTimeout };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'verification-date.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'fees.js'), 'utf8'), ctx);
    window.fees = ctx.fees;
    window.verificationDate = ctx.verificationDate;
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), ctx);
    assert.match(title.textContent, /No pudimos cargar las comisiones/);
    assert.doesNotMatch(title.textContent, /\$100\.000/);
});

test('restored calculator values trigger a redraw after init', () => {
    const { title, list } = bootApp({ amount: '25.000', medio: 'credito' });
    assert.match(title.textContent, /crédito/i);
    assert.doesNotMatch(title.textContent, /débito/i);
    assert.ok(list.innerHTML.includes('result-row'), 'results list should be rendered');
});

test('simulator_use event does not send calculator inputs to GA4', async () => {
    const calls = [];
    bootApp({
        amount: '25.000',
        medio: 'credito',
        cuotas: '12',
        province: 'Santa Fe',
        gtag: (...args) => calls.push(args),
    });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const event = calls.find((args) => args[1] === 'simulator_use');
    assert.equal(event?.[0], 'event');
    assert.equal(event?.[1], 'simulator_use');
    assert.equal(event?.[2], undefined, 'GA event carries no calculator inputs');
});

test('the sources strip date adds a stale suffix when sources are past the check', () => {
    const stale = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8')).map((e, i) => ({
        ...e,
        lastUpdated: i === 0 ? '2020-01-01T00:00:00.000Z' : e.lastUpdated,
    }));
    const { globalLastUpdated } = bootApp({ datos: stale });
    const text = globalLastUpdated.textContent || globalLastUpdated.innerHTML;
    assert.match(text, /fuente(s)? sin verificar/);
});
test('the province select is enabled once the data loads (issue 92)', () => {
    const { provincia } = bootApp();
    assert.equal(provincia.disabled, false);
});

test('a restored province redraws the Mercado Pago row with its rates (issue 92)', () => {
    const { list } = bootApp({ province: 'Santa Fe' });
    const row = list.innerHTML.split('<tr ').find((tr) => tr.includes('data-entity="mercadopago"'));
    assert.match(row, /<option value="Santa Fe" selected>Santa Fe<\/option>/);
    assert.match(row, /3,05\u00a0%/);
});

test('the home comparison table row follows the restored province (issue 175)', () => {
    const provinceTable = {
        default: 'Buenos Aires',
        provinces: {
            'Buenos Aires': { caveat: 'Comisiones de la provincia de Buenos Aires: <a href="#tu-provincia">elegí la tuya</a>.', cells: ['ba0', 'ba1', 'ba2', 'ba3'] },
            'Santa Fe': { caveat: 'Comisiones de Santa Fe: <a href="#tu-provincia">elegí la tuya</a>.', cells: ['sf0', 'sf1', 'sf2', 'sf3'] },
        },
    };
    const { tableNote, tableCells } = bootApp({ province: 'Santa Fe', provinceTable });
    assert.equal(tableNote.innerHTML, 'Comisiones de Santa Fe: <a href="#tu-provincia">elegí la tuya</a>.');
    assert.deepEqual(tableCells.map((cell) => cell.innerHTML), ['sf0', 'sf1', 'sf2', 'sf3']);
});

test('a restored crédito en cuotas choice ranks that number of cuotas and shows the note (issue 91)', () => {
    const { title, list, aside } = bootApp({ medio: 'credito', cuotas: '12' });
    assert.match(title.textContent, /con crédito en 12 cuotas sin interés/);
    assert.match(list.innerHTML, /costo[\s\u00a0]financiero/);
    assert.doesNotMatch(list.innerHTML, /data-entity="galicia"/);
    assert.equal(aside.hidden, false);
    assert.match(aside.textContent, /No publican el costo de cuotas/);
});

test('crédito in 1 pago is the plain crédito ranking, and débito ignores the cuotas picker (issue 91)', () => {
    const fees = require('./fees.js');
    const data = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const { title, list } = bootApp({ medio: 'credito', cuotas: '1' });
    assert.match(title.textContent, /^Te quedan de \$100\.000 con crédito$/);
    assert.doesNotMatch(list.innerHTML, /costo[\s\u00a0]financiero/);
    for (const entity of new Set(fees.ranking(data, 'credito').map((o) => o.entityId))) {
        assert.ok(list.innerHTML.includes(`data-entity="${entity}"`), entity);
    }
    const debito = bootApp({ amount: '20.000', medio: 'debito', cuotas: '12' });
    assert.match(debito.title.textContent, /con débito$/);
    assert.doesNotMatch(debito.list.innerHTML, /costo[\s\u00a0]financiero/);
});
