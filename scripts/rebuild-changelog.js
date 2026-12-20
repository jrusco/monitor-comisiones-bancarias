#!/usr/bin/env node
'use strict';

// Rebuilds changelog.json from the git history of data.json (#96). Each commit
// that changes fee data becomes one or more detection batches dated with the
// commit time, using the same matching rules as scripts/detect-changes.js.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { detectChanges } = require('./detect-changes');

const ROOT = path.join(__dirname, '..');
const DATA_PATH = 'data.json';
const CHANGELOG_PATH = path.join(ROOT, 'changelog.json');

function gitCommitsForData() {
    const out = execSync(`git log --reverse --format=%H -- ${DATA_PATH}`, {
        encoding: 'utf8',
        cwd: ROOT,
    }).trim();
    return out ? out.split('\n') : [];
}

function readDataAt(commit) {
    const raw = execSync(`git show ${commit}:${DATA_PATH}`, { encoding: 'utf8', cwd: ROOT });
    return JSON.parse(raw);
}

function commitTimestamp(commit) {
    return execSync(`git log -1 --format=%cI ${commit}`, { encoding: 'utf8', cwd: ROOT }).trim();
}

function rebuildChangelog() {
    const commits = gitCommitsForData();
    const changelog = [];
    for (let i = 1; i < commits.length; i++) {
        const oldData = readDataAt(commits[i - 1]);
        const newData = readDataAt(commits[i]);
        const detectedAt = commitTimestamp(commits[i]);
        const batches = detectChanges(oldData, newData);
        for (const batch of batches) {
            changelog.push({ ...batch, date: detectedAt });
        }
    }
    return changelog;
}

function writeChangelog(changelog, changelogPath = CHANGELOG_PATH) {
    fs.writeFileSync(changelogPath, `${JSON.stringify(changelog, null, 2)}\n`, 'utf8');
}

module.exports = { rebuildChangelog, writeChangelog, gitCommitsForData };

if (require.main === module) {
    const before = fs.existsSync(CHANGELOG_PATH)
        ? JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf8')).length
        : 0;
    const rebuilt = rebuildChangelog();
    writeChangelog(rebuilt);
    console.log(`✓ changelog.json: ${before} → ${rebuilt.length} entries`);
}