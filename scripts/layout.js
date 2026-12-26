'use strict';

const fees = require('./fees/index.js');
const { ORIGIN, SITE_NAME, pageUrl } = require('./site-urls');
const { pageIdFromSlug } = require('./page-registry');
const { siteNavHtml, footerNavHtml } = require('./site-nav');

const esc = fees.escapeHtml;

const scriptJson = (value, indent) => JSON.stringify(value, null, indent).replace(/</g, '\\u003c');

const ADSENSE_CLIENT = 'ca-pub-9911542239640489';
const GA_ID = 'G-P3TXD7HDBH';
const OG_IMAGE_HOME = `${ORIGIN}/og-image-v5.png`;
const OG_IMAGE_DEFAULT = `${ORIGIN}/og-default.png`;
const OG_DEFAULT_IMAGE_ALT = `${SITE_NAME}: ¿Cuánto te cobran por vender con tarjeta?`;
const DEFAULT_ROBOTS = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

const WORDMARK_MARK = '<svg class="wordmark-mark" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M6,6H26A4,4 0 0 1 30,10A4,4 0 0 1 26,14H6A4,4 0 0 1 2,10A4,4 0 0 1 6,6ZM6,18H14A4,4 0 0 1 18,22A4,4 0 0 1 14,26H6A4,4 0 0 1 2,22A4,4 0 0 1 6,18ZM22,22A4,4 0 1 0 30,22A4,4 0 1 0 22,22Z"/></svg>';

// Shared head, header, footer and ad slots — same tokens as index.html.
function adSlotStyles() {
    return `    <style>
        /* Per-unit sizes (AdSense responsive units with a set size). Without a
           class per unit, the footer unit falls back to 728px wide on phones. */
        .adslot_hero, .adslot_footer { display: block; width: 100%; height: 100px; }
        @media (min-width: 800px) { .adslot_hero, .adslot_footer { width: 728px; height: 90px; } }
    </style>`;
}

function adSenseLoader() {
    return `    <link rel="preconnect" href="https://pagead2.googlesyndication.com">
    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}"
         crossorigin="anonymous" onerror="document.documentElement.classList.add('ads-blocked')"></script>`;
}

function analyticsScripts() {
    return `    <script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
    <script>
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', '${GA_ID}');
    </script>`;
}

// `mono`: the page has figures, the only text set in IBM Plex Mono.
function faviconTags({ mono = true } = {}) {
    return `    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <link rel="manifest" href="/site.webmanifest">
    <meta name="theme-color" content="#064e3b">
    <link rel="preload" href="/assets/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin>${mono ? `
    <link rel="preload" href="/assets/fonts/ibm-plex-mono-600-latin.woff2" as="font" type="font/woff2" crossorigin>` : ''}
    <link rel="stylesheet" href="/tailwind.min.css">`;
}

function breadcrumbJsonLd(items) {
    return {
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: item.name,
            item: item.url,
        })),
    };
}

function headerHtml({ currentId } = {}) {
    const nav = siteNavHtml({ currentId });
    return `    <header class="site-header">
        <div class="wrap site-header-inner">
            <a href="/" class="wordmark" aria-label="${SITE_NAME}, inicio">
                ${WORDMARK_MARK}cobrocontarjeta<span class="wordmark-tld">.com.ar</span>
            </a>
${nav ? `${nav}\n` : ''}        </div>
    </header>`;
}

// `verifiedHtml`: when the rates were last checked, and how many sources are stale.
function footerHtml({ currentId = 'home', verifiedHtml = '' } = {}) {
    const nav = footerNavHtml({ currentId });
    return `    <footer class="site-footer">
        <div class="wrap">
            <p class="wordmark">${WORDMARK_MARK}cobrocontarjeta<span class="wordmark-tld">.com.ar</span></p>
${nav ? `${nav}\n` : ''}${verifiedHtml ? `            <p class="footer-verified">${verifiedHtml}</p>\n` : ''}            <p>Herramienta independiente, sin afiliación con las entidades mencionadas. Verificá siempre las fuentes oficiales.</p>
            <p><a href="https://github.com/jrusco/monitor-comisiones-bancarias" rel="noopener" target="_blank">Código abierto en GitHub</a>, licencia Apache 2.0</p>
            <p class="footer-sources footer-legal">
                <a href="/cambios/">Registro de cambios</a>
                <a href="/privacidad/">Privacidad</a>
                <a href="/terminos/">Términos</a>
                <a href="https://github.com/jrusco/monitor-comisiones-bancarias" rel="noopener" target="_blank">GitHub</a>
            </p>
        </div>
    </footer>`;
}

function adFooterBlock() {
    return `        <aside class="wrap ad-block" aria-label="Publicidad">
            <p class="ad-label">Publicidad</p>
            <div class="ad-slot ad-slot-bottom">
                <ins class="adsbygoogle adslot_footer"
                     style="display:block"
                     data-ad-client="${ADSENSE_CLIENT}"
                     data-ad-slot="7743250186"></ins>
            </div>
        </aside>`;
}

function adPushScript(unitCount) {
    if (!unitCount) return '';
    return `    <script>
        ${Array.from({ length: unitCount }, () => '(adsbygoogle = window.adsbygoogle || []).push({});').join('\n        ')}
    </script>`;
}

// Full HTML document for a secondary page (not the home calculator).
function renderPage({
    slug,
    title,
    description,
    ogTitle,
    ogDescription,
    ogImageAlt,
    breadcrumbNames,
    extraJsonLd = [],
    mainHtml,
    verifiedHtml,
    ads = 'none',
    ogType = 'website',
    scripts = [],
    robots = DEFAULT_ROBOTS,
}) {
    const canonical = pageUrl(slug);
    const socialDescription = ogDescription || description;
    const socialTitle = ogTitle || title;
    const crumbs = [{ name: 'Inicio', url: pageUrl('') }];
    for (const name of breadcrumbNames) {
        crumbs.push({ name, url: canonical });
    }
    const graph = [
        breadcrumbJsonLd(crumbs),
        ...extraJsonLd,
    ];
    const jsonLdBlock = graph.length
        ? `    <script type="application/ld+json">\n${scriptJson({ '@context': 'https://schema.org', '@graph': graph }, 2)}\n    </script>`
        : '';

    const showAds = ads === 'footer' || ads === 'both';
    const adUnits = ads === 'footer' ? 1 : ads === 'both' ? 2 : 0;
    const adMain = showAds ? `\n${adFooterBlock()}` : '';
    const adHead = showAds ? `${adSlotStyles()}\n${adSenseLoader()}\n` : '';
    const currentId = pageIdFromSlug(slug);

    return `<!DOCTYPE html>
<html lang="es-AR">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${esc(canonical)}">
    <meta name="robots" content="${esc(robots)}">
    <link rel="alternate" href="${esc(canonical)}" hreflang="es-AR">
    <link rel="alternate" href="${esc(canonical)}" hreflang="x-default">

    <meta property="og:type" content="${esc(ogType)}">
    <meta property="og:title" content="${esc(socialTitle)}">
    <meta property="og:description" content="${esc(socialDescription)}">
    <meta property="og:url" content="${esc(canonical)}">
    <meta property="og:locale" content="es_AR">
    <meta property="og:site_name" content="${esc(SITE_NAME)}">
    <meta property="og:image" content="${OG_IMAGE_DEFAULT}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="${esc(ogImageAlt || OG_DEFAULT_IMAGE_ALT)}">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(socialTitle)}">
    <meta name="twitter:description" content="${esc(socialDescription)}">
    <meta name="twitter:image" content="${OG_IMAGE_DEFAULT}">
    <meta name="twitter:image:alt" content="${esc(ogImageAlt || OG_DEFAULT_IMAGE_ALT)}">

${faviconTags({ mono: /class="[^"]*\b(?:num|g-keep)\b/.test(mainHtml) })}
${adHead}${analyticsScripts()}
${jsonLdBlock}
</head>

<body>
    <a class="skip-link sr-only" href="#contenido">Saltar al contenido</a>

${headerHtml({ currentId })}

    <main id="contenido" tabindex="-1">
${mainHtml}${adMain}
    </main>

${footerHtml({ currentId, verifiedHtml })}
    <script src="/scripts/site-menu.js" defer></script>
    <script src="/scripts/faq-table-focus.js" defer></script>
${scripts.map((src) => `    <script src="${esc(src)}" defer></script>\n`).join('')}${adPushScript(adUnits)}
</body>

</html>
`;
}

module.exports = {
    renderPage,
    headerHtml,
    footerHtml,
    breadcrumbJsonLd,
    adSlotStyles,
    WORDMARK_MARK,
    OG_IMAGE_HOME,
    OG_IMAGE_DEFAULT,
    OG_DEFAULT_IMAGE_ALT,
    faviconTags,
};