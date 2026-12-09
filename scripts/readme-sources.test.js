const { test } = require('node:test');
const fs = require('fs');

const allowedSite = [
    /^https:\/\/github\.com\/jrusco\/monitor-comisiones-bancarias\b/,
    /^https:\/\/jrusco\.github\.io\/monitor-comisiones-bancarias\b/,
    /^https:\/\/cobrocontarjeta\.com\.ar\b/,
    /^https?:\/\/localhost(?::\d+)?\b/,
    /^https?:\/\/127\.0\.0\.1(?::\d+)?\b/,
];

function dataURLs() {
    const entities = JSON.parse(fs.readFileSync('data.json', 'utf8'));
    const urls = [];
    for (const entity of entities) {
        for (const key of ['feeUrl', 'apiUrl', 'apiDocs']) {
            const value = entity[key];
            if (typeof value === 'string' && value.startsWith('http')) urls.push(value);
        }
    }
    return urls;
}

function assertReadmeSources(readme, urls) {
    const found = readme.match(/https?:\/\/[^\s)>\]]+/g) || [];
    for (const raw of found) {
        const url = raw.replace(/[.,]$/, '');
        if (allowedSite.some((pattern) => pattern.test(url))) continue;
        const known = urls.some((source) => url.startsWith(source) || source.startsWith(url));
        if (!known) {
            throw new Error(
                `README cites ${url}, which is not a feeUrl, apiUrl, or apiDocs in data.json. ` +
                'Fee sources live on the entity feeUrl in data.json. The bna row uses Payway ayuda, not Fiserv or repealed BCRA merchant caps (issue #44).'
            );
        }
    }
}

test('README fee links are the URLs in data.json', () => {
    const readmePath = process.env.README_FILE || 'README.md';
    assertReadmeSources(fs.readFileSync(readmePath, 'utf8'), dataURLs());
});
