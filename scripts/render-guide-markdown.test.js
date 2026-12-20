'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renderGuideMarkdown } = require('./render-guide-markdown');

test('renders tables, index links and footnote references', () => {
    const md = `# Título

Párrafo con nota[^uno].

## 1. Sección

| Col | Valor |
| --- | ---: |
| A | 1 % |

## Índice

1. [Sección](#1-seccion)

## Fuentes

[^uno]: Fuente. Vigente: 2026-01-01. Verificado: 2026-01-02. <https://example.com>
`;
    const { h1, bodyHtml } = renderGuideMarkdown(md);
    assert.equal(h1, 'Título');
    assert.match(bodyHtml, /faq-table/);
    assert.match(bodyHtml, /href="#1-seccion"/);
    assert.match(bodyHtml, /href="#fn-uno"/);
    assert.match(bodyHtml, /id="fn-uno"/);
});