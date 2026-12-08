const { test } = require('node:test');
const fs = require('fs');

function assertScraperFailureFailsTheJob(yml) {
    const start = yml.indexOf('- name: Run scrapers');
    if (start < 0) {
        throw new Error('update-fees.yml has no "Run scrapers" step.');
    }
    const rest = yml.slice(start + 1);
    const next = rest.indexOf('\n      - name:');
    const step = next < 0 ? rest : rest.slice(0, next);
    if (/^\s*exit 0\s*$/m.test(step)) {
        throw new Error(
            'The Run scrapers step exits 0 after a scraper failure, so the job stays green. ' +
            'Keep successful updates, record steps.scrapers.outputs.failed, and fail in the step "Fail the job if a scraper failed".'
        );
    }
    if (!yml.includes("steps.scrapers.outputs.failed == '1'")) {
        throw new Error(
            'update-fees.yml must fail the job when steps.scrapers.outputs.failed == \'1\'. ' +
            'A broken source used to be a warning and the commit still shipped. Add the step "Fail the job if a scraper failed".'
        );
    }
}

test('a failed scraper fails the Update Fees job', () => {
    const path = process.env.WORKFLOW_FILE || '.github/workflows/update-fees.yml';
    assertScraperFailureFailsTheJob(fs.readFileSync(path, 'utf8'));
});
