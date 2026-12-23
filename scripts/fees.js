// Shared fee logic for the calculator. Runs in the browser (window.fees)
// and in Node (require), so the prerendered HTML and the live calculator
// always rank and format the same way.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.fees = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';
const formatDate = (typeof require === 'function'
        ? require('./verification-date').formatDate
        : (typeof globalThis !== 'undefined' ? globalThis : this).verificationDate.formatDate);

const IVA = 0.21;
    const DEFAULT_AMOUNT = 100000;

    const PAYMENT_TYPES = [
        { id: 'debito', label: 'Débito' },
        { id: 'credito', label: 'Crédito' },
        { id: 'qr', label: 'QR' }
    ];

    // The numbers of cuotas the calculator offers. data.json also stores 2
    // and 9 where they are published.
    const CUOTAS = [3, 6, 12];

    // Cuotas are a way to pay with crédito, so the count follows that type:
    // "credito-6" -> 6; 0 for a payment type alone ("credito" is 1 pago).
    // Every function that takes a type takes these too.
    function cuotasCount(type) {
        const m = String(type).match(/^credito-(\d+)$/);
        return m ? Number(m[1]) : 0;
    }

    // "1.4% - 1.6% + IVA (según marca)" -> [1.4, 1.6]
    function parseRates(rate) {
        return [...String(rate).matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)]
            .map((m) => parseFloat(m[1].replace(',', '.')));
    }

    // Which calculator tab a fee row belongs to. A fee may be in no tab
    // (Clave DNI, Link de Pago); it still shows in the full table.
    function paymentType(concept) {
        if (/Débito/i.test(concept)) return 'debito';
        if (/Crédito/i.test(concept)) return 'credito';
        if (/QR/i.test(concept)) return 'qr';
        return null;
    }

    // "Point - Débito" -> "Point"; "Débito (Terminal/QR)" -> "Terminal o QR"
    function productLabel(concept) {
        const paren = concept.match(/\(([^)]+)\)/);
        if (paren) return paren[1].replace('/', ' o ');
        const dash = concept.split(' - ');
        if (dash.length > 1) return dash[0];
        return '';
    }

    function rateNote(rate) {
        const note = String(rate).match(/\(([^)]+)\)\s*$/);
        return note ? note[1] : '';
    }

    // Display text for a fee's rate: "3.14% + IVA" -> "3,14 % + IVA";
    // "0.80% - 6.29% + IVA (según medio)" -> "0,8 a 6,29 % + IVA (según medio)".
    // withIVA adds "+ IVA" only when the source rate says IVA applies.
    // Returns plain text: escape it before putting it in HTML.
    function rateLabel(fee, withIVA = true) {
        if (!fee) return '';
        const rates = parseRates(fee.rate);
        if (!rates.length) return String(fee.rate);
        const text = rateText({ min: Math.min(...rates), max: Math.max(...rates) });
        const iva = withIVA && /IVA/i.test(fee.rate) ? ' + IVA' : '';
        const note = rateNote(fee.rate);
        return `${text}${iva}${note ? ` (${note})` : ''}`;
    }

    // A rate whose source does not mention IVA, while the page adds IVA on top.
    const NO_IVA_PHRASE = 'sin IVA adicional publicado';
    function lacksIVA(fee) {
        return parseRates(fee.rate).length > 0 && !/IVA/i.test(fee.rate);
    }

    // Mercado Pago charges by the province of the seller's address. data.json
    // keeps Buenos Aires in fees and every jurisdiction in ratesByProvince.
    const DEFAULT_PROVINCE = 'Buenos Aires';
    const CABA = 'Ciudad de Buenos Aires';

    // Option text for a jurisdiction key. The key stays as Mercado Pago
    // spells it; only the visible label changes. The province reads
    // "Provincia de Buenos Aires" and the city "CABA", so the two never read
    // as the same place.
    const PROVINCE_LABEL = { [DEFAULT_PROVINCE]: 'Provincia de Buenos Aires', [CABA]: 'CABA' };
    function provinceLabel(name) {
        return PROVINCE_LABEL[name] ?? name;
    }

    function provinceAnnounceWhere(province) {
        if (province === DEFAULT_PROVINCE) return 'la provincia de Buenos Aires';
        if (province === CABA) return 'la Ciudad de Buenos Aires';
        return province;
    }

    // Every jurisdiction any entity has rates for: the province of Buenos
    // Aires, CABA right after it, then the rest alphabetical (es) by label.
    function provinces(entities) {
        const names = new Set();
        for (const entity of entities) {
            for (const name of Object.keys(entity.ratesByProvince || {})) names.add(name);
        }
        const rest = [...names]
            .filter((name) => name !== DEFAULT_PROVINCE && name !== CABA)
            .sort((a, b) => provinceLabel(a).localeCompare(provinceLabel(b), 'es'));
        return [DEFAULT_PROVINCE, CABA].filter((name) => names.has(name)).concat(rest);
    }

    // The province picker: a native select that reads as a link, where the
    // province changes a number (the Mercado Pago result row on the home page,
    // the first sentence of /mercado-pago/). Native, so 24 options get the
    // system picker on a phone. The caller gives it an accessible name: a
    // <label for> next to it, or ariaLabel when a sentence already frames it.
    // `disabled` is for prerendered HTML: the select does nothing without
    // JavaScript, so a script enables it.
    function provinceSelectHtml(entities, selected, { id = 'tu-provincia', ariaLabel = '', disabled = false } = {}) {
        const options = provinces(entities).map((name) =>
            `<option value="${escapeHtml(name)}"${name === selected ? ' selected' : ''}>${escapeHtml(provinceLabel(name))}</option>`).join('');
        const label = ariaLabel ? ` aria-label="${escapeHtml(ariaLabel)}"` : '';
        return `<span class="province-inline"><select id="${escapeHtml(id)}" name="provincia"${label}${disabled ? ' disabled' : ''}>${options}</select></span>`;
    }

    // entities with regional providers switched to one province: each fee
    // is replaced by the province's row with the same concept and term.
    // When the province is unknown, or lacks a row for any fee, the entity
    // keeps its stored fees and says they are the default province's, so a
    // row labelled "Comisiones de Santa Fe" never shows a Buenos Aires rate.
    // Other fields, such as unverified from markStale, are kept.
    function withProvince(entities, province) {
        return entities.map((entity) => {
            if (!entity.ratesByProvince) return entity;
            const rows = entity.ratesByProvince[province] || [];
            const fees = entity.fees.map((fee) =>
                rows.find((r) => r.concept === fee.concept && r.term === fee.term));
            if (fees.some((fee) => !fee)) return { ...entity, province: DEFAULT_PROVINCE };
            return { ...entity, fees, province };
        });
    }

    // The clock the cuotas end dates are read against. Tests set it with
    // setNow(() => new Date(...)); setNow() puts the real clock back. It
    // returns the clock it replaces, so a caller can restore it.
    const realClock = () => new Date();
    let clock = realClock;
    function setNow(fn) {
        const previous = clock;
        clock = fn || realClock;
        return previous;
    }

    // True while a provider's cuotas offer runs. cuotas.validUntil
    // ("2026-12-31") is the last day, counted in Argentina (UTC-3, no
    // daylight saving): the offer ends at 23:59:59 ART that day and is gone
    // from 00:00 ART the next.
    function cuotasOpen(cuotas, now = clock()) {
        if (!cuotas.validUntil) return true;
        const m = String(cuotas.validUntil).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) throw new Error(`cuotas.validUntil debe ser AAAA-MM-DD: ${cuotas.validUntil}`);
        const lastDay = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        // Midnight ART opening the day after: 03:00 UTC.
        const end = lastDay + 24 * 3600 * 1000 + 3 * 3600 * 1000;
        return now.getTime() < end;
    }

    // What the seller pays to offer count cuotas sin interés: the commission
    // plus the financing cost. A plan without its own arancel is charged the
    // provider's credit rate. With a payout term for cuotas that is the
    // cheapest credit row; without one (Mercado Pago) each credit row is an
    // option, with its own rate and term.
    function cuotasOptions(entities, count) {
        const sum = (a, b) => Math.round((a + b) * 100) / 100;
        const rows = [];
        for (const entity of entities) {
            const plan = entity.cuotas && cuotasOpen(entity.cuotas) && entity.cuotas.plans.find((p) => p.cuotas === count);
            if (!plan) continue;
            const credit = options([entity], 'credito');
            for (const row of entity.cuotas.term ? credit.slice(0, 1) : credit) {
                const arancel = plan.arancel ? { min: plan.arancel, max: plan.arancel } : { min: row.min, max: row.max };
                rows.push({
                    ...row,
                    product: '',
                    note: '',
                    isMaximum: plan.arancel ? Boolean(entity.ratesAreMaximum) : row.isMaximum,
                    term: entity.cuotas.term || row.term,
                    arancel,
                    financing: plan.financing,
                    min: sum(arancel.min, plan.financing),
                    max: sum(arancel.max, plan.financing)
                });
            }
        }
        return rows.sort(byCost);
    }

    // On a tie, an exact rate ranks above a published ceiling.
    function byCost(a, b) {
        return a.min - b.min || a.max - b.max || a.isMaximum - b.isMaximum || a.name.localeCompare(b.name, 'es');
    }

    function options(entities, type) {
        const count = cuotasCount(type);
        if (count) return cuotasOptions(entities, count);
        const rows = [];
        for (const entity of entities) {
            for (const fee of entity.fees) {
                if (paymentType(fee.concept) !== type) continue;
                const rates = parseRates(fee.rate);
                if (rates.length === 0) continue;
                // A single row can be a published ceiling ("(máximo publicado)")
                // in a provider whose other rates are exact (Galicia's Nave).
                const rowNote = rateNote(fee.rate);
                const rowIsMaximum = /máximo/i.test(rowNote);
                rows.push({
                    entityId: entity.id,
                    // Set by verificationDate.markStale when the provider's
                    // rates are past the 14-day check: "Sin verificar desde el …".
                    unverified: entity.unverified || '',
                    name: displayName(entity.name),
                    logoUrl: entity.logoUrl || '',
                    logo: entity.logo || '',
                    color: entity.color,
                    isMaximum: Boolean(entity.ratesAreMaximum) || rowIsMaximum,
                    product: productLabel(fee.concept),
                    term: fee.term,
                    type,
                    // The province these rates are for, on providers that
                    // charge by province (Mercado Pago); '' elsewhere.
                    province: entity.ratesByProvince ? (entity.province || DEFAULT_PROVINCE) : '',
                    note: rowIsMaximum ? '' : rowNote,
                    min: Math.min(...rates),
                    max: Math.max(...rates)
                });
            }
        }
        return rows.sort(byCost);
    }

    function payoutDays(term) {
        const t = String(term).trim();
        if (/^(en el momento|inmediat[oa])/i.test(t)) return 0;
        const hours = t.match(/^(\d+)\s*(hs|horas)\s+hábiles/i);
        if (hours) return Math.ceil(Number(hours[1]) / 24);
        const nums = [...t.replace(/\([^)]*\)/g, '').matchAll(/\d+/g)].map((m) => Number(m[0]));
        if (nums.length && /d[ií]as?/i.test(t)) return Math.max(...nums);
        throw new Error(`payoutDays: término sin formato conocido: ${t}`);
    }

    function termLabel(term) {
        const t = String(term).trim();
        const q = t.match(/\s*(\([^)]*\))\s*$/);
        const base = q ? t.slice(0, q.index).trim() : t;
        const qual = q ? ` ${q[1]}` : '';
        let out;
        if (/^(en el momento|inmediat[oa])$/i.test(base)) out = 'en el momento';
        else if (/^hasta /i.test(base)) out = `hasta ${base.slice(6)}`;
        else if (/^(\d+)\s*(hs|horas)\s+hábiles$/i.test(base)) out = `en ${base.match(/^\d+/)[0]} horas hábiles`;
        else if (/^(\d+)-(\d+)\s+(.*)$/.test(base)) {
            const m = base.match(/^(\d+)-(\d+)\s+(.*)$/);
            out = `en ${m[1]} a ${m[2]} ${m[3]}`;
        } else out = `en ${base}`;
        return out + qual;
    }

    function termCell(term) {
        const l = termLabel(term).replace(/^en (?!el momento)/, '');
        return l.charAt(0).toUpperCase() + l.slice(1);
    }

    function sortOrder() {
        if (typeof document === 'undefined') return 'costo';
        const checked = document.querySelector('input[name="orden"]:checked');
        return checked ? checked.value : 'costo';
    }

    function rankAmount() {
        if (typeof document === 'undefined') return DEFAULT_AMOUNT;
        const raw = (document.getElementById('monto') || {}).value || '';
        const v = validateAmount(raw);
        return v.amount || DEFAULT_AMOUNT;
    }

    function rankIva() {
        if (typeof document === 'undefined') return true;
        const i = document.getElementById('iva');
        return i ? i.checked : true;
    }

    const cheapRanking = (entities, type) => {
        const seen = new Set();
        return options(entities, type).filter((o) => !seen.has(o.entityId) && seen.add(o.entityId));
    };

    function fastRanking(entities, type) {
        const best = new Map();
        for (const o of options(entities, type)) {
            const d = payoutDays(o.term);
            const cur = best.get(o.entityId);
            const better = !cur || d < cur.days
                || (d === cur.days && (o.min < cur.min || (o.min === cur.min && o.max < cur.max)));
            if (better) best.set(o.entityId, { ...o, days: d });
        }
        const keep = (o) => calculate(o, rankAmount(), rankIva()).keepMin;
        return [...best.values()].sort((a, b) => a.days - b.days || keep(b) - keep(a)
            || a.isMaximum - b.isMaximum || a.name.localeCompare(b.name, 'es'));
    }

    function ranking(entities, type) {
        return sortOrder() === 'rapido' ? fastRanking(entities, type) : cheapRanking(entities, type);
    }

    /** Canonical data.json `name` → visible copy (do not edit data.json). */
    const DISPLAY_NAME = {
        'Ualá (Bis)': 'Ualá Bis',
        'Payway (vía BNA)': 'Payway',
    };

    function displayName(canonical) {
        return DISPLAY_NAME[canonical] ?? canonical;
    }

    function nameHtml(canonical) {
        const name = displayName(canonical);
        return escapeHtml(name).replace(/ /g, '\u00a0');
    }

    function namePlain(canonical) {
        return String(displayName(canonical)).replace(/ /g, '\u00a0');
    }

    function calculate(option, amount, includeIVA) {
        const factor = includeIVA ? 1 + IVA : 1;
        const feeMin = amount * (option.min / 100) * factor;
        const feeMax = amount * (option.max / 100) * factor;
        return {
            feeMin,
            feeMax,
            keepMin: amount - feeMax,
            keepMax: amount - feeMin,
            isRange: option.max !== option.min
        };
    }

    const moneyFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
    const centsFmt = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pctFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

    // Whole pesos, or centavos when cents is true (see usesCents). A fee
    // under $1 always keeps its centavos: "$0" would read as free.
    function money(value, cents = false) {
        const rounded = Math.round(value * 100) / 100;
        if (cents || (rounded !== 0 && Math.abs(rounded) < 1)) return '$' + centsFmt.format(rounded);
        return '$' + moneyFmt.format(Math.round(value));
    }

    // One rule for every amount in a calculation: centavos when the sale has
    // them ("1500,50") or is under $1.000, where whole pesos hide the fee.
    function usesCents(amount) {
        return amount < 1000 || !Number.isInteger(Math.round(amount * 100) / 100);
    }

    // Keeps a short phrase on one line: "1 día", "% + IVA", "o QR".
    function nbsp(text) {
        return String(text).replace(/ /g, '\u00a0');
    }

    // A settlement term: "8 días hábiles" stays on one line, but a trailing
    // "(persona física o pequeña empresa)" wraps, or it overflows a 320 px row.
    function termHtml(text) {
        const m = String(text).match(/^(.*?)(\s*\([^)]*\))?$/);
        return nbsp(m[1]) + (m[2] ? ' ' + m[2].trim() : '');
    }

    function pct(value) {
        return pctFmt.format(value) + ' %';
    }

    // Rate of a ranked option with IVA, for any text that states it.
    // Published ceilings (Payway) must not read as the exact fee.
    // includeIVA false (the visitor turned IVA off) says "sin IVA", so a row
    // never claims IVA the amounts beside it leave out.
    function optionRateText(option, includeIVA = true) {
        // Published ceilings (Payway, Getnet, …) read "hasta" in every tab.
        const ceiling = option.isMaximum ? 'hasta ' : '';
        return `${ceiling}${rateText(option)} ${includeIVA ? '+ IVA' : 'sin IVA'}`;
    }

    // "Comisión 2,7 % + costo financiero 6,1 %": the two parts of a cuotas total.
    // "costo financiero" is bound with a no-break space, so a 320 px row never
    // splits it; the rest of the line may still wrap.
    function cuotasParts(option) {
        return `Comisión ${option.isMaximum ? 'hasta ' : ''}${rateText(option.arancel)} + costo\u00a0financiero ${pct(option.financing)}`;
    }

    function capitalize(text) {
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function rateText(option) {
        return option.max !== option.min
            ? `${pctFmt.format(option.min)}\u00a0a\u00a0${pct(option.max)}`
            : pct(option.min);
    }

    // Largest amount the calculator accepts. A single card sale above
    // $100.000.000 is not a small-merchant sale; it is almost always a typo.
    const MAX_AMOUNT = 100000000;

    const AMOUNT_ERRORS = {
        invalid: 'Escribí solo números, por ejemplo 10.000 o 1500,75.',
        zero: 'El monto tiene que ser mayor a $0.',
        max: `El monto máximo es ${money(MAX_AMOUNT)}.`
    };

    // Characters an amount may contain: digits, spaces, "$", "." and ",".
    // Anything else ("-500", "1e6", "abc") is an error, not a different amount.
    const AMOUNT_CHARS = /^[\d\s$.,]*$/;

    // True when raw uses only amount characters and at most one comma.
    function isAmountText(raw) {
        return AMOUNT_CHARS.test(raw) && (raw.match(/,/g) || []).length <= 1;
    }

    const GROUPED = /^\d{1,3}(\.\d{3})+$/;
    // Thousands dots still being typed: the last group has 0 to 2 digits.
    // "1.", "1.0", "1.000.00". es-AR: a dot here is never a decimal point.
    const GROUPING_IN_PROGRESS = /^\d{1,3}(\.\d{3})*\.\d{0,2}$/;
    // A lone dot that can only be a decimal point from another locale:
    // "1234.5" (no valid grouping before it) or ".5".
    const LONE_DECIMAL_DOT = /^\d*\.\d{0,2}$/;

    // True when every dot is a thousands dot (complete or still being
    // typed) or the one decimal dot. compact has no spaces or "$". Accepts
    // "1.234", "1.234,5", "1500,75", "1.000.0" and "1234.5"; rejects
    // "1.2.3", "1..5" and "12.3456".
    function hasValidDots(compact) {
        const [intPart, decimals] = compact.split(',');
        if (decimals !== undefined) {
            return /^\d*$/.test(decimals) && (/^\d*$/.test(intPart) || GROUPED.test(intPart));
        }
        return /^\d*$/.test(compact) || GROUPED.test(compact) ||
            GROUPING_IN_PROGRESS.test(compact) || LONE_DECIMAL_DOT.test(compact);
    }

    // Reads the amount field (es-AR). Returns { amount, error }: amount is 0
    // when the field is empty, zero or has an error; error is null,
    // 'invalid', 'zero' or 'max'. A dot is a thousands separator and only a
    // comma is decimal: "1.000.000" -> 1000000, "1.500,50" -> 1500.5. Dots
    // still being typed count as thousands too, so the amount grows digit by
    // digit ("1.000.0" -> 10000) instead of jumping to centavos. Only a dot
    // that cannot be a thousands dot ("1234.5", ".5") is read as decimal.
    // Pasted text is turned into es-AR first (formatAmountInput).
    function validateAmount(text) {
        const raw = String(text);
        let clean = raw.replace(/[\s$]/g, '');
        if (!isAmountText(raw) || !hasValidDots(clean)) {
            return { amount: 0, error: 'invalid' };
        }
        if (!clean.includes(',') && !GROUPING_IN_PROGRESS.test(clean) && /^\d*\.\d{1,2}$/.test(clean)) {
            clean = clean.replace('.', ',');
        }
        clean = clean.replace(/\./g, '').replace(',', '.');
        const value = parseFloat(clean);
        if (!Number.isFinite(value)) return { amount: 0, error: null };
        // "0" or "0,00" typed on purpose is an error; an empty field is not.
        if (value <= 0) return { amount: 0, error: /\d/.test(clean) ? 'zero' : null };
        if (value > MAX_AMOUNT) return { amount: 0, error: 'max' };
        return { amount: value, error: null };
    }

    // Live formatting for the amount field: groups thousands while typing.
    // raw is the field value, caret the cursor index in it. flags comes from
    // amountEditFlags: prevGrouped is true when the value before this edit
    // had only thousands dots ("1.234"), typedDot when this edit typed a
    // "." key, pasted when it pasted or dropped text.
    // A typed dot is always a thousands dot (es-AR), so "1.000." stays as
    // typed until the next group is complete. Pasted text with one decimal
    // dot ("99.5", "1234.56") gets the decimal comma instead.
    // Returns { value, caret }, or null to leave the field as typed: an
    // invalid value stays visible next to its error, and a group still being
    // typed ("1.000.0") keeps its dot until it has three digits.
    function formatAmountInput(raw, caret, flags = {}) {
        const { prevGrouped = false, typedDot = false, pasted = false } = flags;
        if (!isAmountText(raw)) return null;
        let text = raw;
        const at = caret;
        const pastedCompact = text.replace(/[\s$]/g, '');
        if (pasted && /^\d*\.\d{1,2}$/.test(pastedCompact)) {
            const dot = text.lastIndexOf('.');
            text = text.slice(0, dot) + ',' + text.slice(dot + 1);
        }
        const compact = text.replace(/[\s$]/g, '');
        if (!compact.includes(',') && compact.includes('.')) {
            const groups = compact.split('.');
            const grouped = groups.slice(1).every((g) => g.length === 3);
            if (!grouped) {
                // "1.000." just typed: keep the dot, the next group is coming.
                if (typedDot && GROUPING_IN_PROGRESS.test(compact)) return null;
                if (!prevGrouped) return null;
            }
        }
        // Count digits and the comma before the caret, then rebuild.
        const kept = (s) => s.replace(/[^\d,]/g, '');
        let before = kept(text.slice(0, at)).length;
        const [intRaw, decimals] = kept(text).split(',');
        const intDigits = intRaw.replace(/^0+(?=\d)/, '');
        before = Math.max(0, before - (intRaw.length - intDigits.length));
        const intPart = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        const value = decimals === undefined ? intPart : `${intPart},${decimals}`;
        let pos = 0;
        let seen = 0;
        while (pos < value.length && seen < before) {
            if (value[pos] !== '.') seen++;
            pos++;
        }
        return { value, caret: pos };
    }

    // True when every dot in value is a thousands separator: "1.234", "12.345,6".
    function hasOnlyGroupingDots(value) {
        const intPart = String(value).replace(/[\s$]/g, '').split(',')[0];
        return GROUPED.test(intPart);
    }

    // The flags formatAmountInput needs for one input event. inputType and
    // data come from the event; lastValue is the field before the edit.
    // Pasted text replaces the old value, so the old grouping says nothing
    // about it: "99.5" pasted over "10.000" stays 99,5 instead of 995.
    function amountEditFlags(inputType, data, lastValue) {
        const pasted = /^insertFrom|^insertReplacement/.test(inputType || '');
        return {
            prevGrouped: !pasted && hasOnlyGroupingDots(lastValue),
            typedDot: inputType === 'insertText' && data === '.',
            pasted
        };
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // "Menor costo" is set by the cheapest exact rate, never by a published
    // ceiling (it only says the fee is at most that much; the one exception,
    // a cuotas "hasta" row below every exact rate, is in taggedRows) and never
    // goes to a provider whose rates are past the verification check: the next
    // fresh row gets it, and with every row unverified nothing does. Ties share
    // the tag, a ceiling equal to the cheapest exact rate included (issue 185):
    // it costs that much at most.
    function isBest(option, top) {
        return Boolean(top) && !option.isMaximum && !option.unverified &&
            option.min === top.min && option.max === top.max;
    }

    function bestExact(rows) {
        return rows.find((o) => !o.isMaximum && !o.unverified);
    }

    function keepText(r, cents = false) {
        return r.isRange ? `${money(r.keepMin, cents)} a ${money(r.keepMax, cents)}` : money(r.keepMax, cents);
    }

    // A range as two spans, so on a phone it can break between the ends
    // instead of squeezing the provider name.
    // prefix ("−" for fees) goes on both ends: "−$169 a −$194".
    function rangeHtml(from, to, prefix = '') {
        return `<span class="range-part">${prefix}${from}</span> <span class="range-part">a ${prefix}${to}</span>`;
    }

    // "con débito", "con crédito en 3 cuotas sin interés".
    function paymentPhrase(type) {
        const count = cuotasCount(type);
        return count ? `con crédito en ${count} cuotas sin interés` : `con ${{ debito: 'débito', credito: 'crédito', qr: 'QR' }[type] || type}`;
    }

    // The sale amount as typed: centavos only when it has them.
    function saleText(amount) {
        return money(amount, !Number.isInteger(Math.round(amount * 100) / 100));
    }

    // Line over the results: the amount and payment type the table is for,
    // so it still makes sense once the inputs are scrolled away.
    function resultsTitle(type, amount, includeIVA) {
        if (!amount) return 'Te quedan, de mayor a menor';
        const base = `Te quedan de ${saleText(amount)} ${paymentPhrase(type)}${includeIVA ? '' : ', sin sumar IVA'}`;
        return sortOrder() === 'rapido' ? `${base}, por cobro más rápido` : base;
    }

    // Published ceilings leave the seller at least this much, not exactly.
    function keepLabel(isMaximum) {
        return isMaximum ? 'te quedan como mínimo' : 'te quedan';
    }

    const eligible = (o) => !o.isMaximum && !o.unverified;
    // "Tope más bajo" when every tagged row is a published maximum ("hasta"):
    // they are the lowest ceiling, not an exact price.
    function tagLabel(tagged = []) {
        if (sortOrder() === 'rapido') return 'Cobro más rápido';
        const all = [...tagged];
        return all.length && all.every((o) => o.isMaximum) ? 'Tope más bajo' : 'Menor costo';
    }

    function taggedRows(rows, order = sortOrder()) {
        if (!rows.length) return new Set();
        const fast = order === 'rapido';
        const pool = fast ? rows.filter((o) => o.days === rows[0].days) : rows;
        const top = pool.find(eligible);
        if (!top) return new Set();
        // In a cuotas tab, with "Menor costo": a "hasta" row (its total reads
        // "hasta 7,56 %") whose ceiling is below every exact rate costs less
        // than any of them, so it takes the tag. "Cobro más rápido" is about
        // the term and keeps the tag on exact rates.
        const ceiling = fast ? null
            : pool.find((o) => o.financing && o.isMaximum && !o.unverified && o.max < top.min);
        if (ceiling) return new Set(pool.filter((o) => o.isMaximum && !o.unverified && o.min === ceiling.min && o.max === ceiling.max));
        return new Set(pool.filter((o) => (fast ? eligible(o) : !o.unverified) && o.min === top.min && o.max === top.max));
    }

    // Position of each row: ties share it ("1, 1, 3").
    function positions(rows) {
        const same = (a, b) => a.min === b.min && a.max === b.max && a.days === b.days;
        const out = [];
        rows.forEach((o, i) => out.push(i && same(o, rows[i - 1]) ? out[i - 1] : i + 1));
        return out;
    }

    // Provider logo. alt="" on purpose: the provider name is the next text.
    function logoHtml(option, size) {
        return option.logoUrl
            ? `<img src="${escapeHtml(option.logoUrl)}" alt="" width="${size}" height="${size}" class="result-logo ${escapeHtml(option.color)}">`
            : `<span class="result-logo logo-fallback ${escapeHtml(option.color)}" aria-hidden="true">${escapeHtml(option.logo || '')}</span>`;
    }

    // Heading of the ranked table. Not every provider publishes a cost for QR
    // or for each number of cuotas, so the count follows the rows.
    function resultsHeading(entities, type) {
        const count = ranking(entities, type).length;
        const who = count === entities.length ? `Los ${count} proveedores` : `${count} de ${entities.length} proveedores`;
        return `${who}, ${sortOrder() === 'rapido' ? 'por cobro más rápido' : 'de menor a mayor costo'}`;
    }

    // The ranked table's body: one <tr> per option, or one empty-state row.
    // Same markup in the prerender and the browser. The explicit roles keep
    // it a table when CSS stacks the rows on narrow screens, where each cell
    // shows its data-l as a label. error is validateAmount's error, if any.
    function resultsHtml(entities, type, amount, includeIVA, error, { provinceDisabled = false } = {}) {
        const empty = (text) => `<tr role="row"><td role="cell" class="result-empty" colspan="6">${text}</td></tr>`;
        if (error) return empty('Corregí el monto para ver cuánto te queda.');
        if (!amount) return empty('Ingresá el monto de la venta para ver cuánto te queda.');
        const rows = ranking(entities, type);
        const best = taggedRows(rows);
        const place = positions(rows);
        const cents = usesCents(amount);
        return rows.map((option, i) => {
            const r = calculate(option, amount, includeIVA);
            const isBestRow = best.has(option);
            const keep = r.isRange ? rangeHtml(money(r.keepMin, cents), money(r.keepMax, cents)) : money(r.keepMax, cents);
            const productText = option.product ? nameHtml(option.product) : '';
            const product = productText ? ` <span class="result-product">${productText}</span>` : '';
            const note = option.note ? ` <span class="result-note">(${nbsp(escapeHtml(option.note))})</span>` : '';
            const parts = option.financing ? `
                    <p class="result-parts">${cuotasParts(option).replace(/ %/g, '\u00a0%')}</p>` : '';
            const unverified = option.unverified
                ? ` <span class="result-unverified">${escapeHtml(option.unverified).replace(/\d{1,2} de \S+ de \d{4}$/, nbsp)}</span>`
                : '';
            const province = option.province
                ? `
                    <p class="result-province"><label for="tu-provincia">Tu provincia:</label> ${provinceSelectHtml(entities, option.province, { disabled: provinceDisabled })}</p>`
                : '';
            // A cap row reads "como mínimo" (13px, above the amount) + the amount. The
            // space after the span keeps the words apart in textContent.
            const keepMin = option.isMaximum ? '<span class="result-min">como mínimo</span> ' : '';
            return `<tr role="row" class="result-row${isBestRow ? ' is-best' : ''}${option.unverified ? ' is-unverified' : ''}" data-entity="${escapeHtml(option.entityId)}">
                <td role="cell" class="result-pos num">${place[i]}</td>
                <th role="rowheader" scope="row" class="result-who"><span class="result-prov">${logoHtml(option, 32)}<span class="result-id"><span class="result-name">${nameHtml(option.name)}${product}</span>${isBestRow ? ` <span class="result-tag">${tagLabel(best)}</span>` : ''}${unverified}</span></span></th>
                <td role="cell" class="result-rate" data-l="${option.financing ? 'Costo' : 'Comisión'}">
                    <p class="result-meta"><span class="num">${formatAnnounceRate(option, includeIVA)}</span>${note}</p>${parts}${province}
                </td>
                <td role="cell" class="result-payout" data-l="Te acreditan">${termHtml(escapeHtml(capitalize(termLabel(option.term))))}</td>
                <td role="cell" class="result-fee num" data-l="Te descuentan">${feeHtml(r, cents)}</td>
                <td role="cell" class="result-keep num" data-l="Te quedan">${keepMin}${keep}</td>
            </tr>`;
        }).join('');
    }

    // "−$968", or "−$1.694 a −$1.936" in two spans.
    function feeHtml(r, cents) {
        return r.isRange ? rangeHtml(money(r.feeMin, cents), money(r.feeMax, cents), '−') : `−${money(r.feeMin, cents)}`;
    }

    // "Comisión + IVA"; with cuotas the total includes the financing: "Costo + IVA".
    function feeLabel(type, includeIVA) {
        return `${cuotasCount(type) ? 'Costo' : 'Comisión'} ${includeIVA ? '+ IVA' : 'sin IVA'}`;
    }

    // ---------- Hero: best case and bar chart (issue 185) ----------
    // Both follow cost, whatever order the table is sorted in.

    // The calculator card's answer: the cheapest provider for this sale. A
    // published ceiling or a range leaves the seller that much at least.
    function answerHtml(entities, type, amount, includeIVA) {
        const rows = cheapRanking(entities, type);
        const option = [...taggedRows(rows, 'costo')][0] || rows.find((o) => !o.unverified) || rows[0];
        if (!option || !amount) return '';
        const r = calculate(option, amount, includeIVA);
        const cents = usesCents(amount);
        const figure = money(r.keepMin, cents);
        const min = option.isMaximum || r.isRange ? '<span class="result-min">como mínimo</span> ' : '';
        const medium = capitalize(paymentPhrase(type).replace(/^con /, ''));
        const unverified = option.unverified ? ` <span class="result-unverified">${escapeHtml(option.unverified)}</span>` : '';
        return `<p class="answer-label">Te quedan, en el mejor caso</p>
                            <p class="answer-figure num${figure.length > 8 ? ' is-long' : ''}">${min}${figure}</p>
                            <p class="answer-who">${logoHtml(option, 28)} <span class="answer-id"><span class="answer-name">${nameHtml(option.name)}</span> <span class="answer-detail">${medium}, ${optionRateText(option, includeIVA).replace(/ (%|\+|IVA)/g, '\u00a0$1')} · ${termHtml(escapeHtml(termLabel(option.term)))}</span>${unverified}</span></p>
                            <p class="answer-fee">${feeLabel(type, includeIVA)}: <span class="num">${feeHtml(r, cents)}</span></p>`;
    }

    // One bar per provider, cheapest first, scaled to the largest fee. A range
    // is drawn at its upper end. Providers that publish no cost for this
    // payment type come last, with no bar.
    function chartRows(entities, type, amount, includeIVA) {
        const rows = cheapRanking(entities, type)
            .map((option) => ({ option, ...calculate(option, amount, includeIVA) }))
            .sort((a, b) => a.option.max - b.option.max || byCost(a.option, b.option));
        if (!rows.length) return [];
        const low = rows[0].option;
        const top = rows[rows.length - 1].option.max;
        const ranked = rows.map((r) => ({
            ...r,
            entityId: r.option.entityId,
            name: r.option.name,
            width: Math.round((r.option.max / top) * 10000) / 100,
            isBest: !r.option.unverified && r.option.min === low.min && r.option.max === low.max,
            isWorst: r.option.max === top && top > low.max
        }));
        const listed = new Set(ranked.map((r) => r.entityId));
        const missing = entities.filter((e) => !listed.has(e.id))
            .map((e) => ({ entityId: e.id, name: displayName(e.name), missing: true }));
        return [...ranked, ...missing];
    }

    // The bar width is an SVG attribute: the CSP and the page tests allow no
    // new style="" attributes.
    function chartBarsHtml(entities, type, amount, includeIVA) {
        const cents = usesCents(amount);
        return chartRows(entities, type, amount, includeIVA).map((r) => {
            const state = r.missing ? ' is-missing' : r.isBest ? ' is-best' : r.isWorst ? ' is-worst' : '';
            const bar = r.missing ? '' : `<rect class="bar" width="${r.width}%" height="100%"/>`;
            const value = r.missing ? '<span class="bar-val">No lo publica</span>' : `<span class="bar-val num">${feeHtml(r, cents)}</span>`;
            return `
                            <li class="bar-row${state}" data-bar="${escapeHtml(r.entityId)}"><span class="bar-name">${escapeHtml(r.name)}</span> <svg class="bar-track" width="100%" height="14" aria-hidden="true" focusable="false">${bar}</svg> ${value}</li>`;
        }).join('');
    }

    function chartCaptionHtml(type, amount, includeIVA) {
        return `${feeLabel(type, includeIVA)} que te descuentan de <span class="num">${saleText(amount)}</span> ${paymentPhrase(type)}`;
    }

    // The gap between the two ends of the chart, as the difference of the
    // amounts shown, so a reader who subtracts them gets the same number. When
    // an end is a range, or the dearest is a published ceiling, the gap is the
    // largest possible one and reads "Hasta".
    function chartSpreadHtml(entities, type, amount, includeIVA) {
        const rows = chartRows(entities, type, amount, includeIVA).filter((r) => !r.missing);
        if (rows.length < 2) return '';
        const cents = usesCents(amount);
        const shown = (value) => (cents || value < 1 ? Math.round(value * 100) / 100 : Math.round(value));
        const low = rows[0];
        const top = rows[rows.length - 1];
        const gap = shown(top.feeMax) - shown(low.feeMin);
        if (gap <= 0) return 'Todos descuentan lo mismo en esta venta.';
        const upTo = low.isRange || top.isRange || top.option.isMaximum ? 'Hasta ' : '';
        return `${upTo}<strong class="num">${money(gap, cents)}</strong> de diferencia entre el más barato y el más caro, en una sola venta.`;
    }

    // ["A", "B", "C"] -> "A, B y C".
    function joinNames(names) {
        const fixed = names.map(namePlain);
        return fixed.length < 2 ? fixed.join('') : `${fixed.slice(0, -1).join(', ')} y ${fixed[fixed.length - 1]}`;
    }

    // One sentence for the screen-reader status: the cheapest exact rate and
    // what the seller keeps. Ties share the rate, so they share the amount.
    // With only ceilings in a tab, it names the lowest one, "como mínimo".
    // With only unverified rows it says nothing.
    // With cuotas the sentence names them: "Crédito en 3 cuotas, menor costo: …".
    function winnerText(entities, type, amount, includeIVA) {
        const text = cheapestText(entities, type, amount, includeIVA);
        const count = cuotasCount(type);
        return count && text ? `Crédito en ${count} cuotas, ${text[0].toLowerCase()}${text.slice(1)}` : text;
    }

    function cheapestText(entities, type, amount, includeIVA) {
        const rows = ranking(entities, type);
        if (!amount || !rows.length) return '';
        const tied = [...taggedRows(rows)];
        if (!tied.length) {
            if (sortOrder() === 'rapido') return '';
            const top = bestExact(rows) || rows.find((o) => !o.unverified);
            if (!top) return '';
            const fallback = top.isMaximum ? [top] : rows.filter((o) => isBest(o, top));
            const names = fallback.map((o) => o.name).filter((name, i, all) => all.indexOf(name) === i);
            const keep = keepText(calculate(top, amount, includeIVA), usesCents(amount));
            const label = keepLabel(fallback.some((o) => o.isMaximum));
            // A cap on top is named like the tag on a cap: "Tope más bajo".
            return `${top.isMaximum ? 'Tope más bajo' : 'Menor costo'}: ${joinNames(names)}, ${label} ${keep}.`;
        }
        const names = [...new Set(tied.map((o) => o.name))];
        const keep = keepText(calculate(tied[0], amount, includeIVA), usesCents(amount));
        const label = keepLabel(tied.some((o) => o.isMaximum));
        return `${tagLabel(tied)}: ${joinNames(names)}, ${label} ${keep}.`;
    }

    function formatAnnounceRate(option, includeIVA) {
        return capitalize(optionRateText(option, includeIVA))
            .replace(/ (%|\+|IVA)/g, '\u00a0$1')
            .replace(/(\d) a (\d)/g, '$1\u00a0a\u00a0$2');
    }

    // Screen-reader status when the visitor changes province (issue 92).
    function mercadoPagoProvinceAnnounce(entities, type, amount, includeIVA, province) {
        const mp = ranking(entities, type).find((o) => o.entityId === 'mercadopago');
        if (!mp || !amount) return '';
        const rate = formatAnnounceRate(mp, includeIVA);
        const keep = money(calculate(mp, amount, includeIVA).keepMax, usesCents(amount));
        return `Mercado Pago, comisiones de ${provinceAnnounceWhere(province)}: ${rate}, te quedan ${keep}.`;
    }

    // Banco Provincia publishes Clave DNI next to its QR, but it is a
    // separate Cuenta DNI method with no QR, so the QR tab explains it under
    // the results instead of ranking it. The FAQ reuses the same sentence.
    const CLAVE_DNI_NOT_QR = 'no es un pago con QR: tu cliente paga desde Cuenta DNI con su DNI y un token.';

    // Shown under the QR results while a processor MODO names on its fee page
    // (Payway, or Fiserv's Clover) is in the ranking.
    const MODO_NO_FEE = 'MODO no cobra comisión propia: pagás la de tu procesadora.';
    const MODO_PROCESSORS = ['bna', 'clover'];

    // Providers the home answer names for one medium: the rows the ranked table tags
    // "Menor costo" when it sorts by cost. Never reads the DOM.
    function answerWinners(entities, type) {
        return [...taggedRows(cheapRanking(entities, type), 'costo')];
    }

    // "Cobro más rápido" on débito without reading the DOM — same pool as taggedRows.
    function rapidoDebitTagged(rows) {
        if (!rows.length) return [];
        const pool = rows.filter((o) => o.days === rows[0].days);
        const top = pool.find(eligible);
        if (!top) return [];
        return pool.filter((o) => eligible(o) && o.min === top.min && o.max === top.max);
    }

    function rapidoDebitCobroMasRapidoWinners(entities) {
        try {
            return rapidoDebitTagged(fastRanking(entities, 'debito'));
        } catch {
            return [];
        }
    }

    function sameEntityIds(a, b) {
        const idsA = [...new Set(a.map((o) => o.entityId))].sort();
        const idsB = [...new Set(b.map((o) => o.entityId))].sort();
        return idsA.length === idsB.length && idsA.every((id, i) => id === idsB[i]);
    }

    function fastestDebitPayoutLabel(entities) {
        let rows;
        try {
            rows = fastRanking(entities, 'debito');
        } catch {
            return '';
        }
        const atMin = rows.filter((o) => o.days === rows[0].days && eligible(o));
        return atMin.length ? answerPayoutHtml(atMin[0].term) : '';
    }

    function joinNamesHtml(options) {
        const names = [...new Set(options.map((o) => nameHtml(o.name)))];
        if (names.length < 2) return names.join('');
        return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
    }

    function answerRateHtml(option) {
        const text = optionRateText(option, true).replace(/^hasta /, '');
        return text.replace(/ (%|\+|IVA)/g, '\u00a0$1').replace(/(\d) a (\d)/g, '$1\u00a0a\u00a0$2');
    }

    function answerPayoutHtml(term) {
        return termHtml(termLabel(term));
    }

    // The sentence under the ranked table (prerender only). meta.datetime is
    // summary.datetime; meta.siteStale when the sources strip shows fuentes sin verificar.
    function homeCheapestAnswer(entities, meta = {}) {
        const { datetime = null, siteStale = false } = meta;
        const debit = answerWinners(entities, 'debito');
        if (!debit.length) return '';
        const credit = answerWinners(entities, 'credito');
        const dateStr = datetime ? formatDate(datetime) : null;
        const prefix = dateStr
            ? (siteStale ? `Según la última lectura (${dateStr}), ` : `Al ${dateStr}, `)
            : '';
        // Each medium names its winners, unless débito and crédito share them.
        const sameWinners = credit.length && sameEntityIds(debit, credit);
        // The names go in parentheses, so "Banco Galicia (Nave)" drops its own.
        const inParens = (options) => `(${joinNamesHtml(options.map((o) => ({ name: displayName(o.name).replace(/ \([^)]*\)$/, '') })))})`;
        let text = `${prefix}${prefix ? 'la' : 'La'} comisión publicada más baja es ${answerRateHtml(debit[0])} en débito`;
        if (credit.length) {
            text += `${sameWinners ? '' : ` ${inParens(debit)}`} y ${answerRateHtml(credit[0])} en crédito ${inParens(credit)}`;
        } else {
            text += ` ${inParens(debit)}`;
        }
        const fastWinners = rapidoDebitCobroMasRapidoWinners(entities);
        if (fastWinners.length && !sameEntityIds(fastWinners, debit)) {
            const payout = fastestDebitPayoutLabel(entities);
            const rate = answerRateHtml(fastWinners[0]);
            text += fastWinners.length > 1
                ? `; para cobrar ${payout}, las más bajas son ${joinNamesHtml(fastWinners)}: ${rate}`
                : `; para cobrar ${payout}, la más baja es ${nameHtml(fastWinners[0].name)}, ${rate}`;
        }
        text += '.';
        return text;
    }

    // Who pays the interest, and which providers the cuotas list leaves out.
    function cuotasAside(entities, count) {
        const parts = ['Tu cliente no paga interés: el costo financiero lo pagás vos. No incluye retenciones impositivas.'];
        const silent = entities.filter((e) => !e.cuotas);
        const without = entities.filter((e) => e.cuotas && !(cuotasOpen(e.cuotas) && e.cuotas.plans.some((p) => p.cuotas === count)));
        if (silent.length) parts.push(`${silent.length > 1 ? 'No publican' : 'No publica'} el costo de cuotas: ${joinNames(silent.map((e) => e.name))}.`);
        if (without.length) parts.push(`Sin costo publicado en ${count} cuotas: ${joinNames(without.map((e) => e.name))}.`);
        return parts.join(' ');
    }

    // Plain text for the note under one tab's results, or ''.
    function asideText(entities, type) {
        const count = cuotasCount(type);
        if (count) return cuotasAside(entities, count);
        if (type !== 'qr') return '';
        const parts = [];
        for (const entity of entities) {
            const fee = entity.fees.find((f) => /Clave DNI/i.test(f.concept));
            if (!fee || !parseRates(fee.rate).length) continue;
            const iva = lacksIVA(fee) ? `, ${NO_IVA_PHRASE}` : '';
            const term = /inmediat/i.test(fee.term) ? 'acreditación inmediata' : `acreditación en ${String(fee.term).toLowerCase()}`;
            parts.push(`${namePlain(entity.name)} también cobra con Clave DNI: ${rateLabel(fee)}${iva}, ${term}. No está en el ranking porque ${CLAVE_DNI_NOT_QR}`);
        }
        if (options(entities, 'qr').some((o) => MODO_PROCESSORS.includes(o.entityId))) parts.push(MODO_NO_FEE);
        return parts.join(' ');
    }

    return {
        IVA,
        DEFAULT_AMOUNT,
        PAYMENT_TYPES,
        CUOTAS,
        setNow,
        DEFAULT_PROVINCE,
        provinces,
        provinceLabel,
        provinceAnnounceWhere,
        provinceSelectHtml,
        mercadoPagoProvinceAnnounce,
        withProvince,
        parseRates,
        paymentType,
        productLabel,
        options,
        ranking,
        calculate,
        money,
        pct,
        rateText,
        optionRateText,
        lacksIVA,
        NO_IVA_PHRASE,
        CLAVE_DNI_NOT_QR,
        rateNote,
        rateLabel,
        validateAmount,
        formatAmountInput,
        hasOnlyGroupingDots,
        amountEditFlags,
        winnerText,
        resultsTitle,
        usesCents,
        MAX_AMOUNT,
        AMOUNT_ERRORS,
        escapeHtml,
        resultsHtml,
        resultsHeading,
        answerHtml,
        chartRows,
        chartBarsHtml,
        chartCaptionHtml,
        chartSpreadHtml,
        asideText,
        homeCheapestAnswer,
        rapidoDebitTagged,
        rapidoDebitCobroMasRapidoWinners,
        payoutDays,
        termLabel,
        termCell,
        displayName,
        nameHtml,
        namePlain
    };


});
