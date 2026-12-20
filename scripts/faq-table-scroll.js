'use strict';

const fees = require('./fees/index.js');

const esc = fees.escapeHtml;

/** Horizontal scroll wrapper for wide tables. No tabindex: only touch/trackpad scroll is needed. */
function faqTableScrollOpen(ariaLabel) {
    return `<div class="faq-table-scroll" role="region" aria-label="${esc(ariaLabel)}">`;
}

const faqTableScrollClose = '</div>';

module.exports = { faqTableScrollOpen, faqTableScrollClose };