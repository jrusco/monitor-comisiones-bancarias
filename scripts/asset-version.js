'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');

// _headers caches the CSS and scripts for a day and the HTML not at all, so after a
// deploy a returning visitor could run yesterday's fees.js on today's markup. A hash of
// each file in its URL makes the browser fetch the version this HTML was built with.
// prerender.js (home) and build-pages.js (the other pages) both use it. Run them after
// npm run build:css and after editing a script a page loads.
function versionAssets(html) {
    return html.replace(/((?:href|src)=")(\/?(?:tailwind\.min\.css|scripts\/[\w-]+\.js))(?:\?v=[^"]*)?"/g, (_, attr, url) => {
        const file = fs.readFileSync(path.join(ROOT, url));
        return `${attr}${url}?v=${crypto.createHash('sha256').update(file).digest('hex').slice(0, 10)}"`;
    });
}

module.exports = { versionAssets };
