'use strict';

const fees = require('./fees/index.js');
const { faqTableScrollOpen, faqTableScrollClose } = require('./faq-table-scroll');

const esc = fees.escapeHtml;

function slugifyHeading(text) {
    return text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function headingId(line) {
    const numbered = line.match(/^##\s+(\d+)\.\s+(.+)$/);
    if (numbered) return `${numbered[1]}-${slugifyHeading(numbered[2])}`;
    const plain = line.match(/^##\s+(.+)$/);
    if (plain) return slugifyHeading(plain[1]);
    return slugifyHeading(line.replace(/^#+\s+/, ''));
}

function footnoteOrder(markdown) {
    const nums = new Map();
    let n = 0;
    for (const m of markdown.matchAll(/\[\^([^\]]+)\]/g)) {
        if (!nums.has(m[1])) {
            n += 1;
            nums.set(m[1], n);
        }
    }
    return nums;
}

function linkLabelForUrl(url) {
    try {
        return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
        return url;
    }
}

function autolinkHtml(url) {
    const href = esc(url);
    const label = esc(linkLabelForUrl(url));
    return `<a href="${href}" rel="noopener noreferrer" target="_blank">${label}</a>`;
}

function inlineMarkdown(text, fnNums = new Map()) {
    const urlSlots = [];
    let raw = text.replace(/<((?:https?:\/\/)[^>]+)>/g, (_, url) => {
        const slot = urlSlots.length;
        urlSlots.push(url);
        return `\x00LINK${slot}\x00`;
    });
    let out = esc(raw);
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/`([^`]+)`/g, (_, code) => (code === 'data.json' ? 'data.json' : `<code>${code}</code>`));
    out = out.replace(/\[\^([^\]]+)\]/g, (_, id) => {
        const num = fnNums.get(id) ?? id;
        return `<sup><a href="#fn-${id}" id="ref-${id}">${num}</a></sup>`;
    });
    out = out.replace(/\x00LINK(\d+)\x00/g, (_, n) => autolinkHtml(urlSlots[Number(n)]));
    return out;
}

function isTableRow(line) {
    return /^\|/.test(line.trim());
}

function parseTable(lines, start, fnNums, ctx) {
    const rows = [];
    let i = start;
    while (i < lines.length && isTableRow(lines[i])) {
        const cells = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
        rows.push(cells);
        i += 1;
    }
    if (rows.length < 2) return { html: `<p>${inlineMarkdown(lines[start], fnNums)}</p>`, next: start + 1 };
    const custom = ctx.opts.tableHtml;
    if (custom) {
        const index = ctx.compactTableIndex;
        ctx.compactTableIndex += 1;
        const html = custom({
            index,
            head: rows[0],
            rows: rows.slice(2),
            inline: (text) => inlineMarkdown(text, fnNums),
        });
        if (html != null) return { html, next: i };
    }
    const body = rows.slice(2).map((row) => `<tr>${row.map((cell, idx) => (idx === 0
        ? `<th scope="row">${inlineMarkdown(cell, fnNums)}</th>`
        : `<td>${inlineMarkdown(cell, fnNums)}</td>`)).join('')}</tr>`).join('');
    const head = `<tr>${rows[0].map((cell) => `<th scope="col">${inlineMarkdown(cell, fnNums)}</th>`).join('')}</tr>`;
    ctx.tableIndex += 1;
    const label = tableAriaLabel(ctx.sectionLabel, ctx.subsectionLabel, ctx.tableHint, ctx.tableIndex);
    ctx.tableHint = '';
    const html = `${faqTableScrollOpen(label)}
            <table class="faq-table">
                <thead>${head}</thead>
                <tbody>${body}</tbody>
            </table>
        ${faqTableScrollClose}`;
    return { html, next: i };
}

function sectionLabelFromHeading(line) {
    const title = line.replace(/^##\s+/, '').trim();
    return title.replace(/^\d+\.\s+/, '');
}

function subsectionLabelFromHeading(line) {
    const title = line.replace(/^###\s+/, '').trim();
    return title.replace(/^\d+(?:\.\d+)+\s+/, '');
}

function tableAriaLabel(sectionLabel, subsectionLabel, tableHint, tableIndex) {
    const parts = [];
    if (sectionLabel) parts.push(sectionLabel);
    if (subsectionLabel) parts.push(subsectionLabel);
    if (tableHint) parts.push(tableHint);
    let base = parts.length ? parts.join(' — ') : 'contenido';
    if (tableIndex > 1 && !tableHint) base += ` — tabla ${tableIndex}`;
    return `Tabla: ${base}`;
}

function parseBlock(lines, start, fnNums, ctx) {
    const line = lines[start];
    if (!line.trim()) return { html: '', next: start + 1 };
    if (line.startsWith('<!--')) {
        let i = start + 1;
        while (i < lines.length && !lines[i].includes('-->')) i += 1;
        return { html: '', next: i + 1 };
    }
    if (line.startsWith('# ')) {
        return { html: '', next: start + 1 };
    }
    if (line.startsWith('## ')) {
        const id = headingId(line);
        const title = line.replace(/^##\s+/, '');
        return {
            html: `<h2 class="section-title" id="${esc(id)}">${inlineMarkdown(title, fnNums)}</h2>`,
            next: start + 1,
            sectionLabel: sectionLabelFromHeading(line),
        };
    }
    if (line.startsWith('### ')) {
        const title = line.replace(/^###\s+/, '');
        ctx.subsectionLabel = subsectionLabelFromHeading(line);
        ctx.tableIndex = 0;
        ctx.tableHint = '';
        if (ctx.opts.compact) {
            return { html: `<h3 class="g-h3">${inlineMarkdown(ctx.subsectionLabel, fnNums)}</h3>`, next: start + 1 };
        }
        return { html: `<h3 class="guide-h3">${inlineMarkdown(title, fnNums)}</h3>`, next: start + 1 };
    }
    if (isTableRow(line)) return parseTable(lines, start, fnNums, ctx);
    if (line.startsWith('> ')) {
        const parts = [line.slice(2)];
        let i = start + 1;
        while (i < lines.length && lines[i].startsWith('> ')) {
            parts.push(lines[i].slice(2));
            i += 1;
        }
        if (ctx.opts.compact) return { html: `<p class="g-formula">${inlineMarkdown(parts.join(' '), fnNums)}</p>`, next: i };
        return { html: `<blockquote class="guide-quote"><p>${inlineMarkdown(parts.join(' '), fnNums)}</p></blockquote>`, next: i };
    }
    if (/^-\s+/.test(line)) {
        const items = [];
        let i = start;
        while (i < lines.length && /^-\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^-\s+/, ''));
            i += 1;
        }
        return {
            html: `<ul${ctx.opts.compact ? '' : ' class="guide-list"'}>${items.map((item) => `<li>${inlineMarkdown(item, fnNums)}</li>`).join('')}</ul>`,
            next: i,
        };
    }
    if (/^\d+\.\s+\[/.test(line)) {
        const items = [];
        let i = start;
        while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
            const item = lines[i].replace(/^\d+\.\s+/, '');
            const link = item.match(/\[([^\]]+)\]\((#[^)]+)\)/);
            if (link) {
                items.push(`<li><a href="${esc(link[2])}">${esc(link[1])}</a></li>`);
            } else {
                items.push(`<li>${inlineMarkdown(item, fnNums)}</li>`);
            }
            i += 1;
        }
        return { html: `<ol class="guide-index">${items.join('')}</ol>`, next: i };
    }
  if (/^\[\^/.test(line)) {
        const notes = [];
        let i = start;
        while (i < lines.length && /^\[\^/.test(lines[i])) {
            const m = lines[i].match(/^\[\^([^\]]+)\]:\s*(.*)$/);
            if (m) notes.push({ id: m[1], body: m[2] });
            i += 1;
        }
        const items = notes.map((n, idx) => `<li id="fn-${esc(n.id)}"><span class="guide-fn-num">${idx + 1}.</span> ${inlineMarkdown(n.body, fnNums)} <a href="#ref-${esc(n.id)}" class="guide-fn-back">↑</a></li>`).join('');
        return { html: `<ol class="guide-footnotes">${items}</ol>`, next: i };
    }
    const para = [line];
    let i = start + 1;
    while (i < lines.length && lines[i].trim() && !/^#{1,6}\s/.test(lines[i]) && !isTableRow(lines[i]) && !/^> /.test(lines[i]) && !/^-\s+/.test(lines[i]) && !/^\d+\.\s+/.test(lines[i]) && !/^\[\^/.test(lines[i])) {
        para.push(lines[i]);
        i += 1;
    }
    const joined = para.join(' ');
    const strongOnly = joined.match(/^\*\*([^*]+)\*\*$/);
    if (strongOnly) ctx.tableHint = strongOnly[1];
    return { html: `<p>${inlineMarkdown(joined, fnNums)}</p>`, next: i };
}

// opts.compact: section bodies for the drawer layout (plain lists, g-h3 headings,
// formulas as a plain block). opts.tableHtml({ index, head, rows, inline }) may
// return the HTML for a table, or null to keep the default markup.
function renderGuideMarkdown(markdown, opts = {}) {
    const stripped = markdown.replace(/^<!--[\s\S]*?-->\s*/, '');
    const fnNums = footnoteOrder(stripped);
    const lines = stripped.split('\n');
    let h1 = '';
    let i = 0;
    if (lines[0] && lines[0].startsWith('# ')) {
        h1 = lines[0].slice(2).trim();
        i = 1;
    }
    const chunks = [];
    const ctx = { sectionLabel: '', subsectionLabel: '', tableHint: '', tableIndex: 0, compactTableIndex: 0, opts };
    while (i < lines.length) {
        const block = parseBlock(lines, i, fnNums, ctx);
        if (block.html) chunks.push(block.html);
        if (block.sectionLabel) {
            ctx.sectionLabel = block.sectionLabel;
            ctx.subsectionLabel = '';
            ctx.tableIndex = 0;
            ctx.tableHint = '';
        }
        i = block.next;
    }
    return { h1, bodyHtml: chunks.join('\n            ') };
}

module.exports = { renderGuideMarkdown, inlineMarkdown, headingId, linkLabelForUrl, autolinkHtml };