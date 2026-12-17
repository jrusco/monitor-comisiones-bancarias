// Lists the CSP hash of every inline <script>/<style> block, on* handler and
// style attribute in a page. Shared by scripts/headers.test.js.
const crypto = require('crypto');

const sha256 = (text) => 'sha256-' + crypto.createHash('sha256').update(text, 'utf8').digest('base64');

function inlineHashes(html) {
    const found = [];
    for (const m of html.matchAll(/<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
        const [, tag, attrs, body] = m;
        if (/\bsrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue;
        found.push({ kind: tag, text: body, hash: sha256(body) });
    }
    for (const m of html.matchAll(/\s(on[a-z]+)="([^"]*)"/g)) {
        found.push({ kind: m[1], text: m[2], hash: sha256(m[2]) });
    }
    for (const m of html.matchAll(/\sstyle="([^"]*)"/g)) {
        found.push({ kind: 'style-attr', text: m[1], hash: sha256(m[1]) });
    }
    return found;
}

module.exports = { sha256, inlineHashes };

if (require.main === module) {
    for (const page of process.argv.slice(2)) {
        console.log('==', page);
        for (const h of inlineHashes(require('fs').readFileSync(page, 'utf8'))) {
            console.log(h.kind.padEnd(10), h.hash, JSON.stringify(h.text.slice(0, 60)));
        }
    }
}
