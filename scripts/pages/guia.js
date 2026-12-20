'use strict';

const fs = require('fs');
const path = require('path');
const { renderGuideMarkdown } = require('../render-guide-markdown');
const { formatDate } = require('../verification-date');
const { render: renderGuide } = require('../build-guide');
const fees = require('../fees/index.js');
const { pageUrl } = require('../site-urls');

const esc = fees.escapeHtml;

const SEO_TITLE = 'Costos ocultos al cobrar con tarjeta: IVA, retenciones y cuotas (2026)';
const META_DESCRIPTION =
    'Conocé qué se suma a la comisión al cobrar con tarjeta y QR: IVA, impuesto al cheque, Ingresos Brutos, costo de la terminal y cuotas. Con fuentes oficiales.';
const H1 = 'Cuánto te cuesta de verdad cobrar con tarjeta y QR';
const DATE_PUBLISHED = '2026-12-20';

function guideMarkdown(root = path.join(__dirname, '..', '..')) {
    return fs.readFileSync(path.join(root, 'docs', 'guia-costos-reales-comercios.md'), 'utf8');
}

function guideMeta() {
    const { ctx } = renderGuide();
    const iso = new Date(ctx.referenceTime).toISOString();
    const visible = formatDate(iso);
    return { dateModifiedIso: iso.slice(0, 10), dateModifiedVisible: visible, referenceIso: iso };
}

function pageMeta() {
    const meta = guideMeta();
    return {
        title: SEO_TITLE,
        description: META_DESCRIPTION,
        ogTitle: SEO_TITLE,
        ogDescription: META_DESCRIPTION,
        breadcrumbNames: ['Guía de costos ocultos'],
        ads: 'none',
        ogType: 'article',
        extraJsonLd: [{
            '@type': 'Article',
            headline: H1,
            dateModified: meta.dateModifiedIso,
            datePublished: DATE_PUBLISHED,
            author: { '@type': 'Person', name: 'jrusco', url: 'https://github.com/jrusco' },
            inLanguage: 'es-AR',
            mainEntityOfPage: pageUrl('guia'),
        }],
        guideMeta: meta,
    };
}

function renderBody(context, root = path.join(__dirname, '..', '..')) {
    const meta = context.guideMeta || guideMeta();
    const { bodyHtml } = renderGuideMarkdown(guideMarkdown(root));
    return `        <div class="wrap">
            <article class="guide-page">
            <nav class="breadcrumb" aria-label="Ruta">
                <a href="/">Calculadora</a>
                <span aria-hidden="true"> / </span>
                <span aria-current="page">Guía de costos</span>
            </nav>
            <h1>${esc(H1)}</h1>
            <p class="guide-disclaimer">Esta guía no es asesoramiento impositivo. Para tu caso concreto, consultá con tu contador.</p>
            <p class="guide-meta">Datos al <time datetime="${esc(meta.dateModifiedIso)}">${esc(meta.dateModifiedVisible)}</time>.</p>
            <div class="guide-body">
            ${bodyHtml}
            </div>
            <p class="topic-cta"><a href="/#calculadora">Calculá cuánto te queda de una venta</a></p>
            <section class="topic-siblings" aria-labelledby="guia-siblings">
                <h2 class="section-title" id="guia-siblings">Otras comisiones por tema</h2>
                <ul class="topic-links">
                    <li><a href="/">Calculadora</a></li>
                </ul>
            </section>
            </article>
        </div>`;
}

module.exports = { pageMeta, renderBody, SEO_TITLE, META_DESCRIPTION, H1, guideMeta, guideMarkdown };