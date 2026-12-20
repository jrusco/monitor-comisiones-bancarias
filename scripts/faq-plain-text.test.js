'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { faqPlainTextFromHtml, FAQ_FORBIDDEN_NBSP_IN_HTML_RE } = require('./faq-plain-text');

test('FAQ_FORBIDDEN_NBSP_IN_HTML_RE catches nbsp in raw HTML snippets', () => {
    for (const s of [
        'Mercado\u00a0Pago',
        'Mercado&nbsp;Pago',
        'Mercado&#160;Pago',
        'Mercado&#0160;Pago',
        'Mercado&#xA0;Pago',
        'Mercado&#xa0;Pago'
    ]) {
        assert.match(s, FAQ_FORBIDDEN_NBSP_IN_HTML_RE, JSON.stringify(s));
    }
    assert.doesNotMatch('Mercado Pago', FAQ_FORBIDDEN_NBSP_IN_HTML_RE);
});

test('faqPlainTextFromHtml does not collapse U+00A0 (strict sync would fail JSON-LD)', () => {
    const ascii = faqPlainTextFromHtml('<p>Ualá Bis usa un lector</p>');
    assert.equal(ascii, 'Ualá Bis usa un lector');
    const withNbsp = faqPlainTextFromHtml('<p>Ualá\u00a0Bis usa un lector</p>');
    assert.notEqual(withNbsp, ascii);
    assert.match(withNbsp, /\u00a0/);
});