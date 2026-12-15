const { test } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

const WORKFLOWS_DIR = process.env.WORKFLOWS_DIR || '.github/workflows';
const SHA_RE = /^[0-9a-f]{40}$/;
// The comment names the exact release, not a moving major tag such as v4.
const EXACT_TAG_RE = /^v\d+\.\d+\.\d+$/;

function assertWorkflowActionsPinned(dir) {
    const errors = [];
    for (const file of fs.readdirSync(dir).sort()) {
        if (!file.endsWith('.yml') && !file.endsWith('.yaml')) continue;
        const filePath = path.join(dir, file);
        const lines = fs.readFileSync(filePath, 'utf8').split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const usesMatch = line.match(/^\s*(?:-\s+)?uses:\s+(.+?)\s*$/);
            if (!usesMatch) continue;
            let ref = usesMatch[1].trim();
            let comment = '';
            const hashIdx = ref.indexOf(' #');
            if (hashIdx >= 0) {
                comment = ref.slice(hashIdx + 2).trim();
                ref = ref.slice(0, hashIdx).trim();
            }
            const lineNo = i + 1;
            if (ref.startsWith('./')) continue;
            const at = ref.lastIndexOf('@');
            if (at < 0) {
                errors.push(`${filePath}:${lineNo}: ${ref} has no @ref`);
                continue;
            }
            const action = ref.slice(0, at);
            const sha = ref.slice(at + 1);
            if (!SHA_RE.test(sha)) {
                errors.push(
                    `${filePath}:${lineNo}: ${action}@${sha} is not pinned to a 40-character commit SHA (use owner/action@<sha> # <tag>)`
                );
                continue;
            }
            if (!comment) {
                errors.push(`${filePath}:${lineNo}: ${action}@${sha} is missing a # <tag> version comment`);
            } else if (!EXACT_TAG_RE.test(comment)) {
                errors.push(
                    `${filePath}:${lineNo}: ${action}@${sha} comment "# ${comment}" must name the exact tag, such as # v4.2.2`
                );
            }
        }
    }
    if (errors.length) {
        throw new Error(errors.join('\n'));
    }
}

test('workflow actions are pinned to full commit SHAs', () => {
    assertWorkflowActionsPinned(WORKFLOWS_DIR);
});

test('a major-only tag comment is rejected', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-pin-'));
    fs.writeFileSync(
        path.join(dir, 'x.yml'),
        '      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4\n'
    );
    assert.throws(() => assertWorkflowActionsPinned(dir), /must name the exact tag/);
    fs.writeFileSync(
        path.join(dir, 'x.yml'),
        '      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0\n'
    );
    assert.doesNotThrow(() => assertWorkflowActionsPinned(dir));
});
