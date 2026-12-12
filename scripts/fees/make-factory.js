'use strict';
const fs = require('fs');
const path = require('path');
const bak = fs.readFileSync(path.join(__dirname, '..', 'fees.js.bak'), 'utf8');
const inner = bak.replace(/^[\s\S]*?function \(\) \{/, '').replace(/\}\);\s*$/, '');
const out = `'use strict';

module.exports = (function () {
${inner}
})();
`;
fs.writeFileSync(path.join(__dirname, 'factory.js'), out);