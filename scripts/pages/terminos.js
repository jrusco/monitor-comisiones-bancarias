'use strict';

const fees = require('../fees/index.js');
const { SITE_NAME, pageUrl } = require('../site-urls');
const { pageBandHtml } = require('../topic-page');

const esc = fees.escapeHtml;

const TITLE = 'Términos y condiciones — cobrocontarjeta.com.ar';
const H1 = 'Términos y condiciones';
const DESCRIPTION = 'Condiciones de uso de cobrocontarjeta.com.ar, la herramienta informativa y gratuita para comparar comisiones por cobrar con tarjeta.';
const SUBTITLE = 'Condiciones de uso de esta herramienta informativa y gratuita para comparar comisiones.';
const UPDATED = '26 de diciembre de 2026';
const UPDATED_ISO = '2026-12-26';
const ISSUES_URL = 'https://github.com/jrusco/monitor-comisiones-bancarias/issues';
const REPO_URL = 'https://github.com/jrusco/monitor-comisiones-bancarias';

function pageMeta() {
    return {
        title: TITLE,
        description: DESCRIPTION,
        ogTitle: TITLE,
        ogDescription: DESCRIPTION,
        breadcrumbNames: ['Términos'],
        ads: 'none',
        robots: 'noindex, follow',
        extraJsonLd: [{
            '@type': 'WebPage',
            name: TITLE,
            url: pageUrl('terminos'),
            inLanguage: 'es-AR',
            isPartOf: {
                '@type': 'WebSite',
                name: SITE_NAME,
                url: pageUrl(''),
            },
        }],
    };
}

function renderBody() {
    return `${pageBandHtml({ breadcrumbLabel: 'Términos', h1: H1, subtitleHtml: esc(SUBTITLE), subtitleClass: 'page-sub' })}
        <section class="wrap section">
            <article class="legal">
                <p class="legal-meta">Última actualización: <time datetime="${UPDATED_ISO}">${esc(UPDATED)}</time>.</p>
                <p>Estos términos describen las condiciones para usar ${esc(SITE_NAME)}. Al navegar el sitio, aceptás estas condiciones. También podés leer la <a href="/privacidad/">Política de privacidad y cookies</a>.</p>

                <h2>Herramienta informativa</h2>
                <p>${esc(SITE_NAME)} es una herramienta gratuita e independiente que muestra comisiones por cobrar con tarjeta publicadas por distintos proveedores. El sitio ofrece información general y no brinda asesoramiento financiero, impositivo, contable ni legal. Las decisiones que tomes son tu responsabilidad.</p>

                <h2>Comisiones y fuentes</h2>
                <p>Las comisiones se obtienen de fuentes públicas oficiales de cada proveedor y se verifican semanalmente. Los proveedores pueden cambiar sus comisiones sin aviso. No garantizamos que la información esté en tiempo real ni que esté libre de errores. Antes de decidir, revisá siempre la fuente oficial del proveedor.</p>

                <h2>Enlaces a terceros</h2>
                <p>El sitio incluye enlaces a sitios de terceros. No controlamos esos sitios y no somos responsables de su contenido ni de sus prácticas. Un enlace no implica respaldo ni recomendación.</p>

                <h2>Propiedad intelectual</h2>
                <p>El código del sitio es abierto y se publica bajo la licencia Apache 2.0. Podés verlo en el <a href="${REPO_URL}" rel="noopener" target="_blank">repositorio en GitHub</a> y en el <a href="${REPO_URL}/blob/main/LICENSE" rel="noopener" target="_blank">archivo de licencia (LICENSE)</a>. Los nombres, logos y marcas de los proveedores pertenecen a sus titulares y se usan de forma nominativa para identificarlos. El sitio es independiente y no tiene afiliación con las entidades mencionadas.</p>

                <h2>Limitación de responsabilidad</h2>
                <p>En la medida permitida por la ley argentina, no somos responsables de daños directos ni indirectos derivados del uso de la información del sitio. No garantizamos disponibilidad ininterrumpida ni ausencia de errores.</p>

                <h2>Ley aplicable y consumidor</h2>
                <p>Estos términos se rigen por las leyes de la República Argentina. Si usás el sitio como consumidor, se aplica la Ley 24.240 de Defensa del Consumidor y las demás leyes argentinas que correspondan. Nada en estos términos limita los derechos que la ley te reconoce y que no se pueden renunciar.</p>

                <h2>Correcciones y contacto</h2>
                <p>Si encontrás un error o querés pedir una corrección o la eliminación de un contenido, escribinos por los <a href="${ISSUES_URL}" rel="noopener" target="_blank">problemas o consultas en GitHub</a>. Los problemas en GitHub son públicos: no incluyas datos personales sensibles.</p>
            </article>
        </section>`;
}

module.exports = {
    pageMeta,
    renderBody,
    TITLE,
    H1,
    DESCRIPTION,
    SUBTITLE,
    UPDATED,
};
