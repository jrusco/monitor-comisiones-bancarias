const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const fees = require('./fees.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const css = read('input.css');
const app = read('scripts/app.js');

test('app.js animates with the CSS motion tokens (issue 194)', () => {
    const token = (name) => css.match(new RegExp(`--${name}: ([^;]+);`))[1];
    const constant = (name) => app.match(new RegExp(`const ${name} = '?([^';]+)'?;`))[1];
    assert.equal(constant('EASE_OUT'), token('ease-out'));
    assert.equal(constant('EASE_IN_OUT'), token('ease-in-out'));
    assert.equal(`${constant('DURATION_STATE')}ms`, token('duration-state'));
    assert.equal(`${constant('DURATION_MOVE')}ms`, token('duration-move'));
    assert.equal(token('duration-press'), '100ms');
});

test('the sliding indicator repeats the payment type labels, in order (issue 194)', () => {
    const control = read('index.html').match(/<div class="segmented-options medio-options">([\s\S]*?)<\/div>/)[1];
    const radios = [...control.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
    const copies = [...control.matchAll(/data-l="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(copies, radios);
    assert.match(control, /class="medio-indicator" aria-hidden="true"/);
});

// Class-like parts weigh 100, element names 1. Enough for selectors without ids
// or functional pseudo-classes.
function specificity(selector) {
    const classes = selector.match(/\.[\w-]+|(?<!:):[\w-]+/g) || [];
    const types = selector.match(/(?<![\w.:-])[a-z][\w-]*/g) || [];
    return classes.length * 100 + types.length;
}

test('the checked label under the indicator stays dark: its rule outranks the chip style (issue 194)', () => {
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .flatMap(([, selectors, body]) => selectors.split(',').map((s) => ({ selector: s.trim(), body })));
    const checked = rules.filter((r) => r.selector.endsWith('input:checked + span'));
    const chip = checked.find((r) => r.selector === '.segmented-options input:checked + span');
    const connected = checked.find((r) => r.selector.includes('.medio-options'));
    assert.match(connected.body, /background: transparent;/);
    assert.match(connected.body, /[; ]color: var\(--color-ink\);/);
    assert.ok(specificity(connected.selector) > specificity(chip.selector));
});

// A fake result row. offset stands for the distance a running slide still has to go.
function fakeRow(entity, index) {
    return {
        dataset: { entity },
        classes: new Set(),
        get classList() {
            const set = this.classes;
            return {
                contains: (name) => set.has(name),
                add: (...names) => names.forEach((name) => set.add(name)),
                remove: (...names) => names.forEach((name) => set.delete(name))
            };
        },
        children: [],
        offset: 0,
        animations: [],
        getBoundingClientRect() { return { top: index * 50 + this.offset, left: 0, width: 300 }; },
        getAnimations() { return this.animations; },
        animate(keyframes) {
            const animation = { keyframes, id: '' };
            this.animations.push(animation);
            return animation;
        }
    };
}

// app.js on a results list whose innerHTML builds new rows, as the real one does.
function bootList({ width = 1440 } = {}) {
    const data = JSON.parse(read('data.json')).map((e) => ({ ...e, lastUpdated: new Date().toISOString() }));
    const element = (extra = {}) => ({
        dataset: {},
        value: '',
        textContent: '',
        listeners: [],
        setAttribute() {},
        removeAttribute() {},
        addEventListener(type, fn) { if (type === 'change') this.listeners.push(fn); },
        querySelector: () => null,
        querySelectorAll: () => [],
        closest: () => null,
        ...extra
    });
    let rows = [];
    let html = '';
    const listFades = [];
    const list = element({
        animate(keyframes, { duration }) { listFades.push({ keyframes, duration }); },
        getBoundingClientRect: () => ({ top: 0, left: 0 }),
        querySelectorAll: () => rows
    });
    Object.defineProperty(list, 'innerHTML', {
        get: () => html,
        set(value) {
            html = value;
            rows = [...value.matchAll(/class="result-row[^"]*" data-entity="([^"]+)"/g)].map((m, i) => fakeRow(m[1], i));
        }
    });
    const picked = { medio: 'debito', cuotas: '1', orden: 'costo' };
    const radio = (sel) => ({ value: picked[sel.match(/name="(\w+)"/)[1]] });
    const el = {
        calculadora: element({ querySelector: radio }),
        monto: element({ value: '100.000' }),
        iva: element({ checked: true }),
        resultados: list,
        'resultados-titulo': element(),
        'resultados-estado': element(),
        'monto-error': element(),
        datos: element({ textContent: JSON.stringify(data) })
    };
    const document = {
        getElementById: (id) => el[id] || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const window = {
        document,
        matchMedia: (query) => ({ matches: query === '(max-width: 640px)' && width <= 640 }),
        getComputedStyle: () => ({ opacity: '1' }),
        location: { hash: '' },
        addEventListener() {}
    };
    const ctx = vm.createContext({ window, document, console, Intl, setTimeout: () => 0, clearTimeout() {} });
    for (const file of ['verification-date.js', 'fees.js']) vm.runInContext(read(`scripts/${file}`), ctx);
    window.fees = ctx.fees;
    window.verificationDate = ctx.verificationDate;
    list.innerHTML = fees.resultsHtml(data, 'debito', 100000, true);
    vm.runInContext(read('scripts/app.js'), ctx);
    const change = () => el.calculadora.listeners.forEach((fn) => fn({ target: el.calculadora }));
    return {
        rows: () => rows,
        // As plain data: keyframes come from the vm realm.
        listFades: () => JSON.parse(JSON.stringify(listFades)),
        resize(value) { width = value; },
        pick(value) { picked.medio = value; change(); },
        toggleIva() { el.iva.checked = !el.iva.checked; change(); }
    };
}

const starts = (row) => row.animations.map((a) => a.keyframes[0].transform).filter(Boolean);

test('toggling IVA mid-slide carries each moving row on from where it is (issue 194)', () => {
    const home = bootList();
    home.pick('credito');
    const moving = home.rows().filter((row) => starts(row).length);
    assert.ok(moving.length, 'crédito reorders at least one row');
    for (const row of moving) row.offset = 20;
    home.toggleIva();
    for (const { dataset } of moving) {
        const row = home.rows().find((r) => r.dataset.entity === dataset.entity);
        assert.deepEqual(starts(row), ['translateY(20px)'], dataset.entity);
    }
});

test('toggling IVA with the rows at rest moves none (issue 194)', () => {
    const home = bootList();
    home.toggleIva();
    assert.deepEqual(home.rows().flatMap(starts), []);
});

test('at 640px and below, a new payment type fades the whole list and slides no row (issue 194)', () => {
    const home = bootList({ width: 640 });
    home.pick('credito');
    assert.deepEqual(home.rows().flatMap((row) => row.animations), []);
    assert.deepEqual(home.listFades(), [{ keyframes: [{ opacity: 0.5 }, { opacity: 1 }], duration: 150 }]);
});

test('the width is read when the animation starts (issue 194)', () => {
    const home = bootList({ width: 640 });
    home.resize(641);
    home.pick('credito');
    assert.ok(home.rows().flatMap(starts).length);
    assert.deepEqual(home.listFades(), []);
});

for (const end of ['onfinish', 'oncancel']) {
    test(`a sliding row is opaque, and on top when rising, until ${end} (issue 194)`, () => {
        const home = bootList({ width: 641 });
        home.pick('credito');
        const moving = home.rows().filter((row) => starts(row).length);
        const up = (row) => parseFloat(starts(row)[0].slice('translateY('.length)) > 0;
        assert.ok(moving.some(up) && moving.some((row) => !up(row)), 'crédito moves rows both ways');
        for (const row of moving) {
            assert.deepEqual([...row.classes], up(row) ? ['is-moving', 'is-rising'] : ['is-moving'], row.dataset.entity);
            row.animations[0][end]();
            assert.deepEqual([...row.classes], [], row.dataset.entity);
        }
    });
}
