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
    if (!yml.includes('npm run build:css') && !yml.includes('@tailwindcss/cli')) {
        throw new Error(
            'Build Tailwind CSS must run the Tailwind CLI from npm (npm run build:css). ' +
            'Do not curl https://github.com/tailwindlabs/tailwindcss/releases.'
        );
    }
    if (!yml.includes('npm ci --ignore-scripts')) {
        throw new Error('Update Fees must install npm packages with npm ci --ignore-scripts from package-lock.json.');
    }
});

test('agent instructions do not tell anyone to download the Tailwind binary', () => {
    for (const path of ['CLAUDE.md', 'README.md']) {
        if (!fs.existsSync(path)) continue;
        assertNpmTailwind(path, fs.readFileSync(path, 'utf8'));
    }
});
