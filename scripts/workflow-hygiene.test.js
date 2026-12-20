'use strict';
// CI hygiene rules from issue #129: dependabot coverage, temp file cleanup,
// one Node version, and tests that run on the regenerated build output.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

function stepIndex(yml, name) {
    const i = yml.indexOf(`- name: ${name}`);
    assert.ok(i >= 0, `step "${name}" missing`);
    return i;
}

// Returns the text of the step with this name, up to the next step.
function stepText(yml, name) {
    const start = stepIndex(yml, name);
    const rest = yml.slice(start + 1);
    const next = rest.indexOf('\n      - ');
    return next < 0 ? rest : rest.slice(0, next);
}

test('dependabot updates npm at the repo root in a weekly minor/patch group', () => {
    const yml = read('.github', 'dependabot.yml');
    const blocks = yml.split(/\n {2}- package-ecosystem: /).slice(1);
    const npm = blocks.find((b) => b.startsWith('npm\n'));
    assert.ok(npm, 'npm ecosystem missing');
    assert.match(npm, /directory: \/\n/);
    assert.match(npm, /interval: weekly/);
    assert.match(npm, /patterns:\n\s+- '\*'/);
    assert.match(npm, /update-types:\n\s+- minor\n\s+- patch\n?/);
    assert.doesNotMatch(npm, /- major/, 'majors stay out of the group');
});

test('dependabot keeps the github-actions and gomod ecosystems', () => {
    const yml = read('.github', 'dependabot.yml');
    for (const eco of ['github-actions', 'gomod', 'npm']) {
        assert.match(yml, new RegExp(`package-ecosystem: ${eco}\\n`), eco);
    }
});

test('ci.yml removes the mktemp copy on exit without hiding the exit code', () => {
    const step = stepText(read('.github', 'workflows', 'ci.yml'), 'Check tailwind.min.css matches a fresh build');
    const mk = step.indexOf('committed="$(mktemp)"');
    const trap = step.indexOf('trap \'rm -f "$committed"\' EXIT');
    assert.ok(mk >= 0, 'mktemp line missing');
    assert.ok(trap > mk, 'trap must follow mktemp');
    assert.ok(trap < step.indexOf('npm run build:css'), 'trap must be set before the build can fail');
    assert.doesNotMatch(step, /trap\s+['"][^'"\n]*\bexit\b/, 'trap handler must not call exit');
    assert.match(step, /\n\s+exit 1\n/, 'stale CSS still fails the step');
});

test('every workflow uses Node 22', () => {
    const dir = path.join(root, '.github', 'workflows');
    assert.match(read('.github', 'workflows', 'pages.yml'), /node-version: '22'/);
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.yml'))) {
        const versions = [...read('.github', 'workflows', file).matchAll(/node-version: '?(\d+)'?/g)].map((m) => m[1]);
        for (const v of versions) assert.equal(v, '22', `${file} node-version`);
    }
});

test('update-fees.yml runs the full suite after the CSS, HTML and guide builds, before the commit', () => {
    const yml = read('.github', 'workflows', 'update-fees.yml');
    const name = 'Test after regenerating CSS, HTML and guide';
    const at = stepIndex(yml, name);
    for (const before of [
        'Build Tailwind CSS',
        'Pre-render content into HTML',
        'Build secondary pages and sitemap',
        'Regenerate the hidden-costs guide from data.json',
    ]) {
        assert.ok(stepIndex(yml, before) < at, `"${before}" must run before the post-build tests`);
    }
    assert.ok(at < stepIndex(yml, 'Commit and push if changed'), 'tests must run before the commit');

    const step = stepText(yml, name);
    assert.match(step, /\n\s+go test \.\/\.\.\.\n/, 'go test ./...');
    assert.match(step, /\n\s+node --test\s*$/, 'node --test');
    assert.match(step, /CHROME: \/usr\/bin\/google-chrome/);
    assert.match(step, /REQUIRE_BROWSER_TESTS: '1'/);
    assert.doesNotMatch(step, /continue-on-error|\|\| true|\n\s+if:/, 'a failing test must stop the job');
});

test('update-fees.yml has one node --test run between the scrapers and the commit', () => {
    const yml = read('.github', 'workflows', 'update-fees.yml');
    const between = yml.slice(stepIndex(yml, 'Run scrapers'), stepIndex(yml, 'Commit and push if changed'));
    assert.equal((between.match(/node --test/g) || []).length, 1);
});

test('update-fees.yml triggers the Cloudflare deploy hook after the commit and before the failure gate', () => {
    const yml = read('.github', 'workflows', 'update-fees.yml');
    const name = 'Trigger Cloudflare deploy hook';
    const at = stepIndex(yml, name);
    assert.ok(stepIndex(yml, 'Commit and push if changed') < at, 'hook must follow the commit step');
    assert.ok(at < stepIndex(yml, 'Fail the job if a scraper failed'), 'hook must precede the failure gate');
    assert.doesNotMatch(stepText(yml, name), /\n\s+if:/, 'hook must run whether or not rates changed or a scraper failed');
});

test('the Cloudflare deploy hook step reads the secret only from env and fails loudly', () => {
    const yml = read('.github', 'workflows', 'update-fees.yml');
    const step = stepText(yml, 'Trigger Cloudflare deploy hook');
    assert.match(step, /\n\s+env:\n\s+CF_DEPLOY_HOOK_URL: \$\{\{ secrets\.CF_DEPLOY_HOOK_URL \}\}\n/);
    const run = step.slice(step.indexOf('run: |'));
    assert.ok(run.includes('run: |'), 'run block missing');
    assert.doesNotMatch(run, /secrets\.CF_DEPLOY_HOOK_URL/, 'run script must not interpolate the secret');
    const refs = yml.match(/secrets\.CF_DEPLOY_HOOK_URL/g) || [];
    assert.equal(refs.length, 1, 'the secret is referenced once, in env');
    assert.match(run, /curl --fail /);
    assert.match(run, /-z "\$\{CF_DEPLOY_HOOK_URL:-\}"/, 'empty URL check');
    assert.match(run, /::error[^\n]*\n\s+exit 1/, 'empty URL fails with an error');
    assert.doesNotMatch(run, /(echo|printf)[^\n]*\$\{?CF_DEPLOY_HOOK_URL/, 'never print the URL value');
});

test('docs/SEO-STRATEGY.md builds CSS from the lockfile, not npx', () => {
    const doc = read('docs', 'SEO-STRATEGY.md');
    assert.doesNotMatch(doc, /npx @tailwindcss\/cli/);
    assert.match(doc, /npm ci --ignore-scripts/);
    assert.match(doc, /npm run build:css/);
    assert.doesNotMatch(doc, /no Node\.js project needed/i);
});
