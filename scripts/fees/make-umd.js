'use strict';
const fs = require('fs');
const path = require('path');

function buildUmdFromFactory(factorySource) {
    const body = factorySource
        .replace(/^'use strict';\s*/, '')
        .replace(/const \{ formatNumericDate \} = require\('\.\.\/verification-date'\);\s*/, '')
        .replace(/^module\.exports = \(function \(\) \{\s*/, '')
        .replace(/\}\)\(\);\s*$/, '');
    const formatNumericDateBinding = `const formatNumericDate = (typeof require === 'function'
        ? require('./verification-date').formatNumericDate
        : (typeof globalThis !== 'undefined' ? globalThis : this).verificationDate.formatNumericDate);
`;
    return `// Shared fee logic for the calculator. Runs in the browser (window.fees)
// and in Node (require), so the prerendered HTML and the live calculator
// always rank and format the same way.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.fees = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';
${formatNumericDateBinding}
${body}
});
`;
}

function buildUmd() {
    const factoryPath = path.join(__dirname, 'factory.js');
    return buildUmdFromFactory(fs.readFileSync(factoryPath, 'utf8'));
}

if (require.main === module) {
    fs.writeFileSync(path.join(__dirname, '..', 'fees.js'), buildUmd());
}

module.exports = { buildUmd, buildUmdFromFactory };