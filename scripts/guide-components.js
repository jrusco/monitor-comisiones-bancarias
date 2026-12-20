'use strict';

// Reusable pieces for the secondary pages that follow the /guia/ layout (#152, #153):
// drawers, section blocks, the money-flow receipt, the ranked bar list, the case
// switcher, the contents list, tables that fit 320 px and numbered footnotes.
// They return HTML strings and never write `style` attributes, inline scripts or
// handlers: bar widths are the .g-w-1 to .g-w-100 classes from input.css.
const fees = require('./fees/index.js');
const { inlineMarkdown } = require('./render-guide-markdown');

const esc = fees.escapeHtml;

// Copy strings are written in the same markdown as the guide: **bold** and [^note].
const md = (text) => inlineMarkdown(text);

function pesos(n, sign = '') {
    const grouped = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${sign}$${grouped}`;
}

// A bar width as a class, so the page needs no style attribute. Never below 1.
function widthClass(percent) {
    return `g-w-${Math.min(100, Math.max(1, Math.round(percent)))}`;
}

function drawer({ summary, bodyHtml, id, prose = true }) {
    const idAttr = id ? ` id="${esc(id)}"` : '';
    const inner = prose ? `<div class="g-prose">${bodyHtml}</div>` : bodyHtml;
    return `<details class="faq-item g-drawer"${idAttr}><summary>${esc(summary)}</summary>${inner}</details>`;
}

// H2, one takeaway sentence, then the drawer or other body. H2 ids stay stable for links.
function section({ id, title, leadHtml = '', bodyHtml = '', className = '' }) {
    const cls = ['g-section', className].filter(Boolean).join(' ');
    const lead = leadHtml ? `<p class="g-lead">${leadHtml}</p>` : '';
    return `<section class="${cls}" aria-labelledby="${esc(id)}"><h2 class="g-h2" id="${esc(id)}">${esc(title)}</h2>${lead}${bodyHtml}</section>`;
}

// Money-flow receipt. `items` are the amounts taken out of the sale, in bar order.
// Each item: { name (for the bar label), labelHtml, cls (fee | iva | wait), amount }.
// The shown amounts must add up to the sale, so `keep` is derived, not passed in.
function receipt({ titleHtml, sale, items, headingTag = 'h3' }) {
    const taken = items.reduce((sum, item) => sum + item.amount, 0);
    const keep = sale - taken;
    const present = items.filter((item) => item.amount > 0);
    const label = `De ${pesos(sale)}: te quedan ${pesos(keep)}; ${present.map((i) => `${i.name} ${pesos(i.amount)}`).join('; ')}.`;
    const segments = present
        .map((item) => `<span class="seg seg-${item.cls} ${widthClass((item.amount / sale) * 100)}"></span>`)
        .join('');
    const lines = [
        `<div><dt>Venta</dt><dd>${pesos(sale)}</dd></div>`,
        ...items.map((item) => `<div><dt><span class="key key-${item.cls}" aria-hidden="true"></span>${item.labelHtml}</dt><dd>${item.amount > 0 ? pesos(item.amount, '−') : '$0'}</dd></div>`),
    ].join('');
    const html = `<div class="g-receipt"><${headingTag} class="g-receipt-title">${titleHtml}</${headingTag}>`
        + `<p class="g-receipt-keep"><span class="key key-keep" aria-hidden="true"></span>Te quedan <strong>${pesos(keep)}</strong></p>`
        + `<div class="g-bar" role="img" aria-label="${esc(label)}"><span class="seg seg-keep"></span>${segments}</div>`
        + `<dl class="g-lines">${lines}</dl></div>`;
    return { html, keep };
}

// Ranked bar list. Rows arrive already ordered. Each row:
// { name, totalText, widthPercent, subText, noteText?, best? }.
function rankList(rows) {
    const items = rows.map((row) => {
        const best = row.best ? '<span class="g-best">Menor costo</span>' : '';
        const note = row.noteText ? ` ${esc(row.noteText)}` : '';
        return `<li><div class="g-rank-row"><span class="g-rank-name">${esc(row.name)}${best}</span><span class="g-rank-amt">${esc(row.totalText)}</span></div>`
            + `<div class="g-rank-bar" aria-hidden="true"><span class="${widthClass(row.widthPercent)}"></span></div>`
            + `<p class="g-sub">${esc(row.subText)}${note}</p></li>`;
    });
    return `<ol class="g-rank">${items.join('')}</ol>`;
}

// Case switcher: one or two radio groups and one output per combination. Every case
// is in the HTML and the CSS in input.css shows the checked one with no per-page
// rules: it matches the checked radio's position (label:nth-child) to the position of
// the output, so any labels and any group sizes up to MAX_SWITCH_OPTIONS work.
//   Two groups: outputs are nested, one .g-case-set per option of group 1, each holding
//   one .g-case-out per option of group 2. One group: one .g-case-set per option.
// groups: [{ name, legend, options: [{ key, label }] }]
// renderCase(keys) -> { headingHtml, bodyHtml }, called once per combination in page order.
const MAX_SWITCH_OPTIONS = 24;

function caseSwitcher({ groups, renderCase }) {
    if (groups.length < 1 || groups.length > 2) throw new Error('caseSwitcher takes one or two groups');
    for (const group of groups) {
        if (!group.options.length || group.options.length > MAX_SWITCH_OPTIONS) {
            throw new Error(`caseSwitcher group "${group.name}" needs 1 to ${MAX_SWITCH_OPTIONS} options`);
        }
    }
    const fieldsets = groups.map((group, g) => {
        const options = group.options.map((opt, i) => `<label><input type="radio" name="${esc(group.name)}" id="${esc(group.name)}-${esc(opt.key)}" value="${esc(opt.key)}"${i === 0 ? ' checked' : ''}><span>${esc(opt.label)}</span></label>`).join('');
        return `<fieldset class="segmented g-sw-${g + 1}"><legend class="calc-label">${esc(group.legend)}</legend><div class="segmented-options">${options}</div></fieldset>`;
    }).join('');
    const output = (keys) => {
        const c = renderCase(keys);
        return `<div class="g-case-out" data-case="${esc(keys.join('-'))}"><h3 class="g-h3">${c.headingHtml}</h3>${c.bodyHtml}</div>`;
    };
    const [first, second] = groups;
    const sets = first.options.map((a) => `<div class="g-case-set">${second
        ? second.options.map((b) => output([a.key, b.key])).join('')
        : output([a.key])}</div>`).join('');
    return {
        controlsHtml: `<div class="g-case-controls">${fieldsets}</div>`,
        outputsHtml: `<div class="g-case-sets">${sets}</div>`,
    };
}

function toc(items, className = 'g-toc') {
    return `<ul class="${className}">${items.map((i) => `<li><a href="#${esc(i.id)}">${esc(i.title)}</a></li>`).join('')}</ul>`;
}

// ---- tables: at most 3 columns, secondary facts on a 13 px second line (.g-sub)

// A number and its % sign never split across lines, so narrow columns wrap between words.
const keepPercentTogether = (html) => html.replace(/(\d) %/g, '$1\u00a0%');

function dataTable({ caption, head, rows }) {
    const th = head.map((h) => `<th scope="col"${h.num ? ' class="num"' : ''}>${h.html}</th>`).join('');
    const tr = rows.map((cells) => {
        const [first, ...rest] = cells;
        return `<tr><th scope="row">${first.html}</th>${rest.map((c) => `<td${c.num ? ' class="num"' : ''}>${c.num ? keepPercentTogether(c.html) : c.html}</td>`).join('')}</tr>`;
    }).join('');
    return `<table class="g-table"><caption>${caption}</caption><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
}

// Long table grouped by provider: one colgroup header row per group.
// groups: [{ nameHtml, rows: [{ labelHtml, subHtml, valueHtml }] }]
function groupedTable({ captionHtml, head, groups }) {
    const body = groups.map((g) => {
        const rows = g.rows.map((r) => `<tr><th scope="row">${r.labelHtml}${r.subHtml ? `<span class="g-sub">${r.subHtml}</span>` : ''}</th><td>${r.valueHtml}</td></tr>`).join('');
        return `<tbody><tr class="g-group"><th scope="colgroup" colspan="2">${g.nameHtml}</th></tr>${rows}</tbody>`;
    }).join('');
    return `<table class="g-table g-fees"><caption class="g-cap-meta">${captionHtml}</caption><thead><tr><th scope="col">${head[0]}</th><th scope="col">${head[1]}</th></tr></thead>${body}</table>`;
}

// ---- footnotes

const MARKER = /<sup><a href="#fn-([^"]+)" id="ref-[^"]+">[^<]*<\/a><\/sup>/g;
const FOOTNOTES_SLOT = '%%FOOTNOTES%%';
const FOOTNOTE_COUNT_SLOT = '%%FOOTNOTE_COUNT%%';

// Numbers the markers by first appearance in the page, gives repeat citations unique
// ids (ref-x, ref-x-2, ...), and fills the two slots with the list and its length.
// notes: Map of id -> body HTML. Returns { html, order, unused }.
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
    const items = order.map((id, i) => `<li id="fn-${id}"><span class="g-fn-num">${i + 1}.</span> ${notes.get(id)} <a href="#ref-${id}" class="g-fn-back">volver al texto</a></li>`).join('');
    const unused = [...notes.keys()].filter((id) => !order.includes(id));
    return {
        html: numbered.replace(FOOTNOTES_SLOT, `<ol class="g-footnotes">${items}</ol>`).replace(FOOTNOTE_COUNT_SLOT, String(order.length)),
        order,
        unused,
    };
}

module.exports = {
    md,
    pesos,
    widthClass,
    drawer,
    section,
    receipt,
    rankList,
    caseSwitcher,
    MAX_SWITCH_OPTIONS,
    toc,
    dataTable,
    groupedTable,
    numberFootnotes,
    FOOTNOTES_SLOT,
    FOOTNOTE_COUNT_SLOT,
};
