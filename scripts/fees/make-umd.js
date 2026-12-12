'use strict';
const fs = require('fs');
const path = require('path');
const factory = fs.readFileSync(path.join(__dirname, 'factory.js'), 'utf8');
const body = factory.replace(/^'use strict';\s*module\.exports = \(function \(\) \{/, '').replace(/\}\)\(\);\s*$/, '');
const umd = `// Shared fee logic for the calculator. Runs in the browser (window.fees)
// and in Node (require), so the prerendered HTML and the live calculator
// always rank and format the same way.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.fees = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
${body}
});
`;
fs.writeFileSync(path.join(__dirname, '..', 'fees.js'), umd);