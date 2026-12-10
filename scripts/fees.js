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
    const IVA = 0.21;
    const DEFAULT_AMOUNT = 10000;

    const PAYMENT_TYPES = [
        { id: 'debito', label: 'Débito' },
        { id: 'credito', label: 'Crédito' },
        { id: 'qr', label: 'QR' }
    ];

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

    function options(entities, type) {
        const rows = [];
        for (const entity of entities) {
            for (const fee of entity.fees) {
                if (paymentType(fee.concept) !== type) continue;
                const rates = parseRates(fee.rate);
                if (rates.length === 0) continue;
                rows.push({
                    entityId: entity.id,
                    name: entity.name,
                    logoUrl: entity.logoUrl || '',
                    color: entity.color,
                    isMaximum: Boolean(entity.ratesAreMaximum),
                    product: productLabel(fee.concept),
                    term: fee.term,
                    note: rateNote(fee.rate),
                    min: Math.min(...rates),
                    max: Math.max(...rates)
                });
            }
        }
        rows.sort((a, b) => a.min - b.min || a.max - b.max || a.name.localeCompare(b.name, 'es'));
        return rows;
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
    const pctFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

    function money(value) {
        return '$' + moneyFmt.format(Math.round(value));
    }

    function pct(value) {
        return pctFmt.format(value) + ' %';
    }

    // Rate of a ranked option with IVA, for any text that states it.
    // Published ceilings (Payway) must not read as the exact fee.
    function optionRateText(option) {
        return `${option.isMaximum ? 'arancel máximo ' : ''}${rateText(option)} + IVA`;
    }

    function capitalize(text) {
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function rateText(option) {
        return option.max !== option.min
            ? `${pctFmt.format(option.min)} a ${pct(option.max)}`
            : pct(option.min);
    }

    // Largest sale the calculator accepts: $100 millones. Above that a typo
    // (an extra zero, a pasted account number) is far likelier than a sale.
    const MAX_AMOUNT = 100000000;

    const AMOUNT_ERRORS = {
        invalid: 'Escribí el monto solo con números, por ejemplo 10.000.',
        max: `El monto máximo es ${money(MAX_AMOUNT)}.`
    };

    // "123.456", "$ 25.000" or "10000,50" -> { value, error: '' }.
    // Empty or zero -> value 0, no error. Anything with other characters
    // ("-500", "1e6", "abc") -> error 'invalid'; above MAX_AMOUNT -> 'max'.
    // With no comma, a single dot followed by 1 or 2 digits is a decimal
    // point ("99.5", "1234.56"), as typed on a phone set to another locale.
    function readAmount(text) {
        let clean = String(text).replace(/[\s$]/g, '');
        if (!clean) return { value: 0, error: '' };
        if (!/^[\d.,]+$/.test(clean) || !/\d/.test(clean) || clean.split(',').length > 2) {
            return { value: 0, error: 'invalid' };
        }
        if (!clean.includes(',') && /^\d+\.\d{1,2}$/.test(clean)) {
            clean = clean.replace('.', ',');
        }
        const value = Number(clean.replace(/\./g, '').replace(',', '.'));
        if (!Number.isFinite(value)) return { value: 0, error: 'invalid' };
        if (value > MAX_AMOUNT) return { value: 0, error: 'max' };
        return { value: value > 0 ? value : 0, error: '' };
    }

    function parseAmount(text) {
        return readAmount(text).value;
    }

    function amountError(error) {
        return AMOUNT_ERRORS[error] || '';
    }

    // Regroups thousands as the amount is typed: "12345" -> "12.345", keeping
    // the caret after the same digit. Dots are thousands separators and the
    // comma is the decimal one. Input with other characters is left as typed
    // so the visitor sees what is wrong. Unless strict, "99." and "99.5" are
    // left alone: the dot may be a decimal point (readAmount) or the start of
    // a thousands group still being typed. Pass strict after a deletion, when
    // every dot was put there as a thousands separator.
    function formatTyping(text, caret, strict) {
        const typed = String(text);
        if (!/^[\d.,\s$]*$/.test(typed) || typed.split(',').length > 2) return { text: typed, caret };
        if (!strict && !typed.includes(',') && /^\d+\.\d{0,2}$/.test(typed)) return { text: typed, caret };
        const kept = (part) => part.replace(/[^\d,]/g, '').length;
        const before = kept(typed.slice(0, caret));
        const [whole, decimals] = typed.split(',');
        const grouped = whole.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        const out = decimals === undefined ? grouped : `${grouped},${decimals.replace(/\D/g, '')}`;
        let pos = 0;
        for (let seen = 0; pos < out.length && seen < before; pos++) {
            if (/[\d,]/.test(out[pos])) seen++;
        }
        return { text: out, caret: pos };
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // One <li> per option. Same markup in the prerender and the browser.
    function resultsHtml(entities, type, amount, includeIVA) {
        const rows = options(entities, type);
        if (!amount) {
            return '<li class="result-empty">Ingresá el monto de la venta para ver cuánto te queda.</li>';
        }
        const top = rows[0];
        return rows.map((option) => {
            const r = calculate(option, amount, includeIVA);
            // Ties share the tag: two providers at 0,8 % are both the cheapest.
            const best = option.min === top.min && option.max === top.max;
            const keep = r.isRange ? `${money(r.keepMin)} a ${money(r.keepMax)}` : money(r.keepMax);
            const fee = r.isRange ? `−${money(r.feeMin)} a ${money(r.feeMax)}` : `−${money(r.feeMin)}`;
            const product = option.product ? ` <span class="result-product">${escapeHtml(option.product)}</span>` : '';
            const note = option.note ? ` · ${escapeHtml(option.note)}` : '';
            const keepLabel = option.isMaximum ? 'Te quedan como mínimo ' : 'Te quedan ';
            const logo = option.logoUrl
                ? `<img src="${escapeHtml(option.logoUrl)}" alt="" width="36" height="36" class="result-logo ${escapeHtml(option.color)}">`
                : `<span class="result-logo ${escapeHtml(option.color)}" aria-hidden="true"></span>`;
            return `<li class="result-row${best ? ' is-best' : ''}">
                ${logo}
                <div class="result-who">
                    ${best ? '<span class="result-tag">Menor costo</span>' : ''}
                    <p class="result-name">${escapeHtml(option.name)}${product}</p>
                    <p class="result-meta">${capitalize(optionRateText(option))} · ${escapeHtml(option.term)}${note}</p>
                </div>
                <div class="result-money">
                    <p class="result-keep"><span class="sr-only">${keepLabel}</span>${keep}</p>
                    <p class="result-fee"><span class="sr-only">Comisión: </span>${fee}</p>
                </div>
            </li>`;
        }).join('');
    }

    // Banco Provincia publishes Clave DNI next to its QR, but it is a
    // separate Cuenta DNI method with no QR, so the QR tab explains it under
    // the results instead of ranking it. The FAQ reuses the same sentence.
    const CLAVE_DNI_NOT_QR = 'no es un pago con QR: tu cliente paga desde Cuenta DNI con su DNI y un token.';

    // Plain text for the note under one tab's results, or ''.
    function asideText(entities, type) {
        if (type !== 'qr') return '';
        const parts = [];
        for (const entity of entities) {
            const fee = entity.fees.find((f) => /Clave DNI/i.test(f.concept));
            if (!fee || !parseRates(fee.rate).length) continue;
            const iva = lacksIVA(fee) ? `, ${NO_IVA_PHRASE}` : '';
            const term = /inmediat/i.test(fee.term) ? 'acreditación inmediata' : `acreditación en ${String(fee.term).toLowerCase()}`;
            parts.push(`${entity.name} también cobra con Clave DNI: ${rateLabel(fee)}${iva}, ${term}. No está en el ranking porque ${CLAVE_DNI_NOT_QR}`);
        }
        return parts.join(' ');
    }

    return {
        IVA,
        DEFAULT_AMOUNT,
        PAYMENT_TYPES,
        parseRates,
        paymentType,
        productLabel,
        options,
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
        parseAmount,
        readAmount,
        amountError,
        formatTyping,
        MAX_AMOUNT,
        escapeHtml,
        resultsHtml,
        asideText
    };
});
