'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { rebuildChangelog, writeChangelog } = require('./rebuild-changelog');
const { detectChanges } = require('./detect-changes');

const root = path.join(__dirname, '..');

test('rebuildChangelog entries match detectChanges on consecutive data.json commits', (t) => {
    const commits = execSync('git log --reverse --format=%H -- data.json', { encoding: 'utf8', cwd: root })
        .trim().split('\n').filter(Boolean);
    if (commits.length <= 2) {
        t.skip('shallow clone or short history: need more than two data.json commits to diff');
    }
    const readAt = (c) => JSON.parse(execSync(`git show ${c}:data.json`, { encoding: 'utf8', cwd: root }));
    const expected = [];
    for (let i = 1; i < commits.length; i++) {
        expected.push(...detectChanges(readAt(commits[i - 1]), readAt(commits[i])));
    }
    const rebuilt = rebuildChangelog();
    assert.equal(rebuilt.length, expected.length);
    for (let i = 0; i < expected.length; i++) {
        assert.deepEqual(
            { entity: rebuilt[i].entity, changes: rebuilt[i].changes },
            { entity: expected[i].entity, changes: expected[i].changes },
        );
    }
});

test('writeChangelog persists JSON the page builder can read', () => {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'changelog-write-'));
    const file = path.join(dir, 'changelog.json');
    writeChangelog([{ date: '2026-01-01T00:00:00.000Z', entity: 'x', entityName: 'X', changes: [] }], file);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8'))[0].entity, 'x');
});