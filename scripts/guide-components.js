'use strict';

// Footnote numbering for /guia/ (#153 stripped layout).
const fees = require('./fees/index.js');
const { inlineMarkdown } = require('./render-guide-markdown');

const md = (text) => inlineMarkdown(text);

function pesos(n, sign = '') {
    const grouped = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${sign}$${grouped}`;
}

const MARKER = /<sup><a href="#fn-([^"]+)" id="ref-[^"]+">[^<]*<\/a><\/sup>/g;
const FOOTNOTES_SLOT = '%%FOOTNOTES%%';
const FOOTNOTE_COUNT_SLOT = '%%FOOTNOTE_COUNT%%';

function numberFootnotes(html, notes) {
    const order = [];
    const seen = new Map();
    const numbered = html.replace(MARKER, (_, id) => {
        if (!order.includes(id)) order.push(id);
        const n = order.indexOf(id) + 1;
        const count = (seen.get(id) || 0) + 1;
        seen.set(id, count);
        const refId = count === 1 ? `ref-${id}` : `ref-${id}-${count}`;
        return `<sup><a href="#fn-${id}" id="${refId}" aria-label="Nota ${n}">${n}</a></sup>`;
    });
    const missing = order.filter((id) => !notes.has(id));
    if (missing.length) throw new Error(`footnote markers without a note: ${missing.join(', ')}`);
    const items = order.map((id, i) => `<li id="fn-${id}"><span class="guide-fn-num">${i + 1}.</span> ${notes.get(id)} <a href="#ref-${id}" class="guide-fn-back">volver al texto</a></li>`).join('');
    const unused = [...notes.keys()].filter((id) => !order.includes(id));
    return {
        html: numbered.replace(FOOTNOTES_SLOT, items).replace(FOOTNOTE_COUNT_SLOT, String(order.length)),
        order,
        unused,
    };
}

module.exports = {
    md,
    pesos,
    numberFootnotes,
    FOOTNOTES_SLOT,
    FOOTNOTE_COUNT_SLOT,
};