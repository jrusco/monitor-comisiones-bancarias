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

/** Visible FAQ field text and FAQPage JSON-LD must match this exactly (ASCII spaces only). */
function faqPlainTextFromHtml(html) {
    return stripTags(html).replace(/\s+/g, ' ').trim();
}

module.exports = { faqPlainTextFromHtml, stripTags };