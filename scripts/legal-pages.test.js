'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { build } = require('./build-pages');
const { publishedPageDefs, publishedSecondaryPaths } = require('./page-registry');
const { PUBLISHED } = require('./build-site');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const PAGES = {
    privacidad: {
        title: 'Política de privacidad y cookies — cobrocontarjeta.com.ar',
        h1: 'Política de privacidad y cookies',
        breadcrumb: 'Privacidad',
    },
    terminos: {
        title: 'Términos y condiciones — cobrocontarjeta.com.ar',
        h1: 'Términos y condiciones',
        breadcrumb: 'Términos',
    },
};

function jsonLdGraph(html) {
    const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(block, 'JSON-LD block is present');
    return JSON.parse(block[1])['@graph'];
}

test('legal pages exist in the build output and match the committed files', () => {
    const { pages } = build({}, { write: false });
    for (const slug of Object.keys(PAGES)) {
        assert.ok(pages[slug], `build output has ${slug}`);
        assert.equal(read(`${slug}/index.html`), pages[slug], `${slug}/index.html is out of date`);
    }
});

test('legal pages are noindex, self-canonical, and carry only BreadcrumbList and WebPage JSON-LD', () => {
    for (const [slug, expected] of Object.entries(PAGES)) {
        const html = read(`${slug}/index.html`);
        assert.match(html, /<meta name="robots" content="noindex, follow">/, slug);
        assert.match(html, new RegExp(`<link rel="canonical" href="https://cobrocontarjeta\\.com\\.ar/${slug}/">`), slug);
        assert.ok(html.includes(`<title>${expected.title}</title>`), slug);
        assert.ok(html.includes(`<h1>${expected.h1}</h1>`), slug);
        assert.ok(html.includes(`<span aria-current="page">${expected.breadcrumb}</span>`), slug);

        const graph = jsonLdGraph(html);
        const types = graph.map((item) => item['@type']);
        assert.deepEqual(types.sort(), ['BreadcrumbList', 'WebPage'], slug);
        const webPage = graph.find((item) => item['@type'] === 'WebPage');
        assert.equal(webPage.url, `https://cobrocontarjeta.com.ar/${slug}/`, slug);
        assert.equal(webPage.inLanguage, 'es-AR', slug);
        assert.equal(webPage.isPartOf.name, 'cobrocontarjeta.com.ar', slug);
        assert.equal(webPage.isPartOf.url, 'https://cobrocontarjeta.com.ar/', slug);
        assert.equal(webPage.about, undefined, slug);
        assert.equal(webPage.dateModified, undefined, slug);
        assert.doesNotMatch(html, /#datos|Article|FAQPage/, slug);
    }
});

test('legal pages ship without ads and with the required privacy disclosures', () => {
    for (const slug of Object.keys(PAGES)) {
        const html = read(`${slug}/index.html`);
        assert.doesNotMatch(html, /adsbygoogle|pagead2\.googlesyndication/, slug);
    }

    const privacidad = read('privacidad/index.html');
    for (const text of [
        'G-P3TXD7HDBH',
        'ca-pub-9911542239640489',
        'https://policies.google.com/technologies/partner-sites',
        'Cómo utiliza Google los datos cuando usás sitios o apps de sus socios',
        'https://adssettings.google.com/',
        'https://policies.google.com/technologies/cookies',
        'https://tools.google.com/dlpage/gaoptout',
        'https://business.safety.google/adscookies/?hl=es',
        'https://www.cloudflare.com/privacypolicy/',
        'https://policies.google.com/privacy',
        'Ley 25.326',
        'https://www.argentina.gob.ar/aaip',
        'Sitio de la AAIP',
        'contacto@cobrocontarjeta.com.ar',
        'mailto:contacto@cobrocontarjeta.com.ar',
        'Juan (jrusco)',
        'cc:provincia',
        '_ga',
        '_ga_&lt;ID&gt;',
        '__gads',
        '__gpi',
        '__eoi',
        '__cf_bm',
        '_gcl_au',
        'IDE',
        '13 meses',
        '24 meses',
        '2 años',
        '90 días',
        '6 meses',
        '30 minutos',
        'Espacio Económico Europeo (EEE)',
        'RGPD',
        'Transferencia internacional',
        'no usa un banner de consentimiento',
        '26 de diciembre de 2026',
    ]) {
        assert.ok(privacidad.includes(text), `privacidad includes ${text}`);
    }

    const terminos = read('terminos/index.html');
    for (const text of [
        'asesoramiento financiero, impositivo, contable ni legal',
        'fuentes públicas oficiales',
        'semanalmente',
        'no implica respaldo ni recomendación',
        'Apache 2.0',
        'repositorio en GitHub',
        'archivo de licencia (LICENSE)',
        'https://github.com/jrusco/monitor-comisiones-bancarias',
        'contacto@cobrocontarjeta.com.ar',
        'mailto:contacto@cobrocontarjeta.com.ar',
        'no tiene afiliación con las entidades mencionadas',
        'Ley 24.240',
        'República Argentina',
        '/privacidad/',
        '26 de diciembre de 2026',
    ]) {
        assert.ok(terminos.includes(text), `terminos includes ${text}`);
    }
});

test('privacidad has a section index that links every heading', () => {
    const html = read('privacidad/index.html');
    const nav = html.match(/<nav class="legal-toc"[\s\S]*?<\/nav>/)[0];
    const links = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal((html.match(/<h2\b/g) || []).length, ids.length);
    assert.deepEqual(links, ids);
});

test('legal pages avoid forbidden wording and links, and use no middle dots', () => {
    for (const slug of Object.keys(PAGES)) {
        const html = read(`${slug}/index.html`);
        assert.doesNotMatch(html, /tasa|tarifa|arancel/i, slug);
        assert.doesNotMatch(html, /\/posnet\//i, slug);
        assert.doesNotMatch(html, /·|&middot;|&#183;|&#xb7;/i, slug);
    }
});

test('sitemap keeps 9 URLs and excludes the legal pages', () => {
    const xml = read('sitemap.xml');
    assert.equal((xml.match(/<url>/g) || []).length, 9);
    assert.doesNotMatch(xml, /\/privacidad\//);
    assert.doesNotMatch(xml, /\/terminos\//);
});

test('footer links to privacidad and terminos on every page, outside the header and footer nav', () => {
    const pages = ['index.html', '404.html', ...publishedSecondaryPaths()];
    for (const page of pages) {
        const html = read(page);
        const footer = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
        assert.match(footer, /class="footer-sources footer-legal"/, page);
        assert.match(footer, /href="\/privacidad\/"/, page);
        assert.match(footer, /href="\/terminos\/"/, page);
        const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
        assert.doesNotMatch(header, /href="\/(?:privacidad|terminos)\/"/, page);
        const footerNav = footer.match(/<nav class="footer-nav"[\s\S]*?<\/nav>/);
        if (footerNav) assert.doesNotMatch(footerNav[0], /href="\/(?:privacidad|terminos)\/"/, page);
    }
    assert.match(read('input.css'), /\.footer-legal a \{[^}]*min-height: var\(--size-target\)/);
    for (const [slug, label] of [['privacidad', 'Privacidad'], ['terminos', 'Términos']]) {
        const own = read(`${slug}/index.html`).match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
        const other = slug === 'privacidad' ? 'terminos' : 'privacidad';
        assert.match(own, new RegExp(`<a href="/${slug}/" aria-current="page">${label}</a>`));
        assert.doesNotMatch(own, new RegExp(`<a href="/${other}/" aria-current="page">`));
    }
    const notFound = read('404.html');
    assert.match(notFound, /<a class="skip-link sr-only" href="#contenido">/);
    assert.match(notFound, /<main id="contenido" tabindex="-1"/);
    assert.deepEqual(publishedSecondaryPaths().filter((p) => /^(?:privacidad|terminos)\//.test(p)).sort(), [
        'privacidad/index.html',
        'terminos/index.html',
    ]);
    const defs = publishedPageDefs();
    assert.ok(defs.some((p) => p.id === 'privacidad' && p.slug === 'privacidad'));
    assert.ok(defs.some((p) => p.id === 'terminos' && p.slug === 'terminos'));
});

test('build-site publishes both legal pages', () => {
    assert.ok(PUBLISHED.includes('privacidad/index.html'));
    assert.ok(PUBLISHED.includes('terminos/index.html'));
});

test('build-pages --check passes on the committed site', () => {
    const result = spawnSync(process.execPath, [path.join(root, 'scripts/build-pages.js'), '--check'], {
        cwd: root,
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
});
