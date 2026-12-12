#!/usr/bin/env node
// One-off helper to split fees.js into UMD parts (issue #90 part a). Run from scripts/fees/.
'use strict';
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'fees.js.bak'), 'utf8');
const m = src.match(/function \(\) \{([\s\S]*)\n    return \{/);
if (!m) throw new Error('could not parse fees.js.bak');
const body = m[1];

function part(name, inner, deps = '') {
  return `(function (root, factory) {
    const piece = factory(root.fees || (root.fees = {}));
    Object.assign(root.fees, piece);
    if (typeof module === 'object' && module.exports) {
        module.exports = root.fees;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (fees) {
${deps}${inner}
    return {};
});
`;
}

// Simpler: single index that mirrors original - written manually in fees/index.js
console.log('Use manual fees/index.js');