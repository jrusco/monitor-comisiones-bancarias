'use strict';

// Canonical URLs for cobrocontarjeta.com.ar. Cloudflare Workers static assets use
// html_handling force-trailing-slash (wrangler.jsonc): secondary pages are
// slug/index.html on disk and https://cobrocontarjeta.com.ar/slug/ in links.
const ORIGIN = 'https://cobrocontarjeta.com.ar';
const SITE_NAME = 'cobrocontarjeta.com.ar';

function pageUrl(slug) {
    if (!slug) return `${ORIGIN}/`;
    return `${ORIGIN}/${slug}/`;
}

module.exports = { ORIGIN, SITE_NAME, pageUrl };