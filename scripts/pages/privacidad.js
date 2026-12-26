'use strict';

const fees = require('../fees/index.js');
const { SITE_NAME, pageUrl } = require('../site-urls');
const { pageBandHtml } = require('../topic-page');

const esc = fees.escapeHtml;

const TITLE = 'Política de privacidad y cookies — cobrocontarjeta.com.ar';
const H1 = 'Política de privacidad y cookies';
const DESCRIPTION = 'Qué datos usa cobrocontarjeta.com.ar, cómo funcionan la analítica y la publicidad, y cómo controlar las cookies.';
const SUBTITLE = 'Qué datos usa el sitio, para qué sirven y cómo podés controlar las cookies.';
const UPDATED = '26 de diciembre de 2026';
const UPDATED_ISO = '2026-12-26';
const CONTACT_EMAIL = 'contacto@cobrocontarjeta.com.ar';

const SECTIONS = [
    { id: 'responsable', label: 'Responsable y contacto' },
    { id: 'calculadora', label: 'Calculadora' },
    { id: 'analitica', label: 'Analítica' },
    { id: 'registros', label: 'Registros del servidor' },
    { id: 'publicidad', label: 'Publicidad' },
    { id: 'cookies', label: 'Cookies' },
    { id: 'control', label: 'Cómo controlar las cookies y la publicidad' },
    { id: 'transferencia', label: 'Transferencia internacional' },
    { id: 'ley-25-326', label: 'Datos personales y Ley 25.326' },
    { id: 'menores', label: 'Menores' },
    { id: 'cambios', label: 'Cambios en esta política' },
];

function pageMeta() {
    return {
        title: TITLE,
        description: DESCRIPTION,
        ogTitle: TITLE,
        ogDescription: DESCRIPTION,
        breadcrumbNames: ['Privacidad'],
        ads: 'none',
        robots: 'noindex, follow',
        extraJsonLd: [{
            '@type': 'WebPage',
            name: TITLE,
            url: pageUrl('privacidad'),
            inLanguage: 'es-AR',
            isPartOf: {
                '@type': 'WebSite',
                name: SITE_NAME,
                url: pageUrl(''),
            },
        }],
    };
}

function tocHtml() {
    const links = SECTIONS.map(({ id, label }) => `                    <li><a href="#${id}">${esc(label)}</a></li>`).join('\n');
    return `<nav class="legal-toc" aria-labelledby="legal-toc-title">
                <p class="legal-toc-title" id="legal-toc-title">En esta página</p>
                <ul>
${links}
                </ul>
            </nav>`;
}

function renderBody() {
    const email = `<a href="mailto:${CONTACT_EMAIL}">${esc(CONTACT_EMAIL)}</a>`;
    return `${pageBandHtml({ breadcrumbLabel: 'Privacidad', h1: H1, subtitleHtml: esc(SUBTITLE), subtitleClass: 'page-sub' })}
        <section class="wrap section">
            <article class="legal">
                <p class="legal-meta">Última actualización: <time datetime="${UPDATED_ISO}">${esc(UPDATED)}</time>.</p>
                <p>${esc(SITE_NAME)} es una herramienta gratuita e independiente para comparar comisiones por cobrar con tarjeta. El sitio no tiene cuentas de usuario, formularios de contacto, boletines ni pagos. Esta política explica qué datos se procesan cuando lo usás. También podés leer los <a href="/terminos/">Términos y condiciones</a>.</p>
                ${tocHtml()}

                <h2 id="responsable">Responsable y contacto</h2>
                <p>El sitio lo mantiene Juan (jrusco), autor del repositorio en GitHub, de forma independiente.</p>
                <p>Para consultas sobre privacidad o para ejercer tus derechos, escribinos a ${email}.</p>

                <h2 id="calculadora">Calculadora</h2>
                <p>Los datos que ingresás en la calculadora (monto, provincia y medio de pago) se procesan únicamente en tu navegador. No se envían a ningún servidor nuestro. Para recordar la provincia que elegiste, el sitio guarda la clave <code>cc:provincia</code> en el almacenamiento local del navegador. Podés borrarla desde la configuración del navegador.</p>

                <h2 id="analitica">Analítica</h2>
                <p>Usamos Google Analytics 4 con el ID de medición <code>G-P3TXD7HDBH</code> para medir vistas de página y eventos genéricos de uso, como el uso del simulador, la vista de una entidad y los clics a sitios externos (con la URL de destino y el proveedor). Google Analytics registra datos técnicos como el dispositivo, el navegador, la ubicación aproximada, la URL de la página y el referente, y usa cookies como <code>_ga</code> y <code>_ga_&lt;ID&gt;</code>. Los datos que ingresás en la calculadora no se envían a Google Analytics.</p>

                <h2 id="registros">Registros del servidor</h2>
                <p>El sitio se distribuye con Cloudflare. Cloudflare puede registrar la dirección IP, la fecha y hora, y el identificador del navegador (user agent) de cada solicitud para la seguridad y la operación del servicio.</p>

                <h2 id="publicidad">Publicidad</h2>
                <p>Usamos Google AdSense con el identificador de editor <code>ca-pub-9911542239640489</code>. Google y sus socios usan cookies para mostrar y personalizar anuncios. Podés leer <a href="https://policies.google.com/technologies/partner-sites" rel="noopener" target="_blank">Cómo utiliza Google los datos cuando usás sitios o apps de sus socios</a>. Para gestionar la personalización de anuncios, entrá a la <a href="https://adssettings.google.com/" rel="noopener" target="_blank">Configuración de anuncios de Google</a>. Más información en la <a href="https://policies.google.com/technologies/cookies" rel="noopener" target="_blank">Política de cookies de Google</a>.</p>

                <h2 id="cookies">Cookies</h2>
                <p>Estas son algunas de las cookies que pueden usar Google Analytics, Google AdSense y Cloudflare en el sitio:</p>
                <dl class="legal-cookies">
                    <div><dt><code>_ga</code></dt><dd>Distingue usuarios en Google Analytics 4. Duración: 2 años.</dd></div>
                    <div><dt><code>_ga_&lt;ID&gt;</code></dt><dd>Mantiene el estado de la sesión de Google Analytics 4. Duración: 2 años.</dd></div>
                    <div><dt><code>__gads</code></dt><dd>Mide y personaliza anuncios de Google. Duración: 13 meses.</dd></div>
                    <div><dt><code>__gpi</code></dt><dd>Publicidad y seguridad de Google AdSense. Duración: 13 meses.</dd></div>
                    <div><dt><code>__eoi</code></dt><dd>Seguridad de Google AdSense. Duración: 6 meses.</dd></div>
                    <div><dt><code>_gcl_au</code></dt><dd>Mide conversiones de Google Ads. Duración: 90 días.</dd></div>
                    <div><dt><code>IDE</code> o <code>id</code></dt><dd>Muestra y personaliza anuncios de Google. Duración: 13 meses en el Espacio Económico Europeo (EEE) y Reino Unido; 24 meses en el resto.</dd></div>
                    <div><dt><code>__cf_bm</code></dt><dd>Seguridad técnica de Cloudflare. Duración: 30 minutos.</dd></div>
                </dl>
                <p>Google puede usar otras cookies. Podés consultar su lista completa en la <a href="https://policies.google.com/technologies/cookies" rel="noopener" target="_blank">Política de cookies de Google</a> y en las <a href="https://business.safety.google/adscookies/?hl=es" rel="noopener" target="_blank">cookies publicitarias y de medición de Google</a>. Cloudflare puede usar cookies técnicas de seguridad según su <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener" target="_blank">política de privacidad</a>.</p>

                <h2 id="control">Cómo controlar las cookies y la publicidad</h2>
                <ul>
                    <li>Desde la configuración de tu navegador podés bloquear o eliminar cookies.</li>
                    <li>En la <a href="https://adssettings.google.com/" rel="noopener" target="_blank">Configuración de anuncios de Google</a> podés desactivar la personalización de anuncios.</li>
                    <li>Podés instalar el <a href="https://tools.google.com/dlpage/gaoptout" rel="noopener" target="_blank">complemento de inhabilitación de Google Analytics</a> para tu navegador.</li>
                </ul>
                <p>El sitio no usa un banner de consentimiento ni el Modo de consentimiento de Google. Si estás en el Espacio Económico Europeo (EEE) o en el Reino Unido, tenés derechos de acceso, rectificación, supresión, oposición y portabilidad según el RGPD. Podés ejercerlos desde los controles de Google y tu navegador, o escribirnos a ${email}.</p>

                <h2 id="transferencia">Transferencia internacional</h2>
                <p>Google y Cloudflare son proveedores internacionales y pueden procesar los datos técnicos descritos fuera de la Argentina, incluidos los Estados Unidos y países de la Unión Europea. Podés consultar la <a href="https://policies.google.com/privacy" rel="noopener" target="_blank">Política de privacidad de Google</a> y la <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener" target="_blank">Política de privacidad de Cloudflare</a>.</p>

                <h2 id="ley-25-326">Datos personales y Ley 25.326</h2>
                <p>En Argentina, la Ley 25.326 de Protección de Datos Personales protege tus datos personales. Como el sitio no tiene cuentas, los datos personales que pueden existir son principalmente cookies de analítica y publicidad administradas por Google y registros del servidor de Cloudflare. Podés ejercer los derechos de acceso, rectificación, actualización y supresión escribiendo a ${email}. También podés consultar a la Agencia de Acceso a la Información Pública (AAIP): <a href="https://www.argentina.gob.ar/aaip" rel="noopener" target="_blank">Sitio de la AAIP</a>.</p>

                <h2 id="menores">Menores</h2>
                <p>El sitio es una herramienta informativa para público general y no está dirigido a niños ni niñas. No recopilamos datos de menores de forma intencional.</p>

                <h2 id="cambios">Cambios en esta política</h2>
                <p>Podemos actualizar esta política para reflejar cambios en el sitio o en la normativa. La fecha de la última actualización figura al comienzo de la página.</p>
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
    CONTACT_EMAIL,
};
