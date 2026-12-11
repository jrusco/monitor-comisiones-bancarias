const { test } = require('node:test');
const fs = require('fs');
const path = require('path');

const WORKFLOWS_DIR = process.env.WORKFLOWS_DIR || '.github/workflows';
const SHA_RE = /^[0-9a-f]{40}$/;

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
