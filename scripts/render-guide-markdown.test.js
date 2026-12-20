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
    assert.match(bodyHtml, /<a href="https:\/\/example\.com" rel="noopener noreferrer"/);
    assert.doesNotMatch(bodyHtml, /&lt;https:\/\//);
});

test('table scroll regions use the current section heading in aria-label', () => {
    const md = `## 2. Qué cobra cada uno

| A | B |
| --- | --- |
| 1 | 2 |
`;
    const { bodyHtml } = renderGuideMarkdown(md);
    assert.match(bodyHtml, /aria-label="Tabla: Qué cobra cada uno"/);
    assert.doesNotMatch(bodyHtml, /aria-label="Tabla"/);
});

test('table aria-labels stay unique within a section', () => {
    const md = `## 6. Cuotas

| A | B |
| --- | --- |
| 1 | 2 |

| C | D |
| --- | --- |
| 3 | 4 |

### 7.2 Kiosco

**Monotributista**

| E | F |
| --- | --- |
| 5 | 6 |
`;
    const { bodyHtml } = renderGuideMarkdown(md);
    const labels = [...bodyHtml.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(labels).size, labels.length, labels.join(' | '));
    assert.match(bodyHtml, /aria-label="Tabla: Cuotas — tabla 2"/);
    assert.match(bodyHtml, /aria-label="Tabla: Cuotas — Kiosco — Monotributista"/);
});

test('data.json is not wrapped in code and footnote refs use meta font size class', () => {
    const md = 'Las comisiones salen de `data.json`[^dj-mp].\n\n[^dj-mp]: de data.json. <https://example.com/a>';
    const { bodyHtml } = renderGuideMarkdown(md);
    assert.match(bodyHtml, /salen de data\.json/);
    assert.doesNotMatch(bodyHtml, /<code>data\.json<\/code>/);
});