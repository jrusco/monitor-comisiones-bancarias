'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commitArtifacts } = require('./build-pages');

const root = path.join(__dirname, '..');

test('update-fees.yml regenerates pages, then commits every generated artifact', () => {
    const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'update-fees.yml'), 'utf8');
    assert.match(yml, /node scripts\/build-pages\.js/);
    const prerender = yml.indexOf('node scripts/prerender.js');
    const buildPages = yml.indexOf('node scripts/build-pages.js');
    const commit = yml.indexOf('git add ');
    assert.ok(prerender >= 0 && buildPages > prerender, 'build-pages runs after prerender');
    assert.ok(buildPages < commit, 'build-pages runs before commit');

    const addLine = yml.match(/git add ([^\n]+)/)?.[1] ?? '';
    for (const artifact of commitArtifacts()) {
        assert.ok(addLine.includes(artifact), `git add must include ${artifact}`);
    }
});