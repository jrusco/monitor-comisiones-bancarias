'use strict';

function stripTags(s) {
    return s
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<\/(p|li|tr|td|th|div|ul|table|h[1-6])>/gi, '$& ')
        .replace(/<[^>]+>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

/** Raw Home FAQ HTML must not use nbsp (char, named, or decimal/hex entities). */
const FAQ_FORBIDDEN_NBSP_IN_HTML_RE = /\u00a0|&nbsp;|&#0*160;|&#x0*a0;/i;

/** Visible FAQ field text and FAQPage JSON-LD must match this exactly (ASCII spaces only). */
function faqPlainTextFromHtml(html) {
    return stripTags(html).replace(/[ \t\r\n]+/g, ' ').trim();
}

module.exports = { faqPlainTextFromHtml, stripTags, FAQ_FORBIDDEN_NBSP_IN_HTML_RE };