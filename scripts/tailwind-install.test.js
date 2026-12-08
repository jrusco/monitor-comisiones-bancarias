const { test } = require('node:test');
const fs = require('fs');

const forbidden = [
    'tailwindlabs/tailwindcss/releases',
    'tailwindcss-linux-x64',
];

function assertNpmTailwind(label, text) {
    for (const needle of forbidden) {
        if (text.includes(needle)) {
            throw new Error(
                `${label} mentions ${needle}. GitHub Releases for the standalone CLI returned HTML 504 pages and the fee job saved them as the binary. ` +
                'Install tailwindcss and @tailwindcss/cli from npm, as the Build Tailwind CSS step in .github/workflows/update-fees.yml does.'
            );
        }
    }
}

test('the fee workflow builds Tailwind with the npm CLI', () => {
    const path = process.env.WORKFLOW_FILE || '.github/workflows/update-fees.yml';
    const yml = fs.readFileSync(path, 'utf8');
    assertNpmTailwind(path, yml);
    if (!yml.includes('@tailwindcss/cli')) {
        throw new Error(
            'Build Tailwind CSS must run @tailwindcss/cli from npm. ' +
            'Do not curl https://github.com/tailwindlabs/tailwindcss/releases.'
        );
    }
});

test('agent instructions do not tell anyone to download the Tailwind binary', () => {
    for (const path of ['CLAUDE.md', 'README.md']) {
        if (!fs.existsSync(path)) continue;
        assertNpmTailwind(path, fs.readFileSync(path, 'utf8'));
    }
});
