#!/usr/bin/env node
// Render scripts/og-image.html to the social preview PNG at 1200x630.
//
//   node scripts/render-og-image.js
//
// Uses a local Chrome or Chromium in headless mode. Set CHROME to its path
// if it is not in a standard location. If you rename the output file, update
// og:image and twitter:image in index.html. scripts/prerender.test.js
// checks that they match this file.
'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fees = require('./fees');

const WIDTH = 1200;
const HEIGHT = 630;
const root = path.resolve(__dirname, '..');
const source = path.join(__dirname, 'og-image.html');
const output = path.join(root, 'og-image-v4.png');

function ogNamesLine(entities) {
    const parts = entities.map((e) => fees.namePlain(e.name));
    if (parts.length < 2) return parts[0] || '';
    return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

function htmlForRender() {
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const namesLine = ogNamesLine(entities);
    const html = fs.readFileSync(source, 'utf8');
    return html.replace(
        /<p class="names">[\s\S]*?<\/p>/,
        `<p class="names">${namesLine}</p>`,
    );
}

const defaults = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
];

if (process.env.CHROME && !fs.existsSync(process.env.CHROME)) {
    console.error(`CHROME is set to ${process.env.CHROME}, which does not exist.`);
    process.exit(1);
}
const chrome = process.env.CHROME || defaults.find((p) => fs.existsSync(p));
if (!chrome) {
    console.error('No Chrome or Chromium found. Set CHROME to its path.');
    process.exit(1);
}

const tmpHtml = path.join(__dirname, '.og-image-render.html');
fs.writeFileSync(tmpHtml, htmlForRender(), 'utf8');

fs.rmSync(output, { force: true });
execFileSync(chrome, [
    '--headless',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--allow-file-access-from-files',
    '--virtual-time-budget=3000',
    `--window-size=${WIDTH},${HEIGHT}`,
    `--screenshot=${output}`,
    pathToFileURL(tmpHtml).href,
], { stdio: 'inherit' });

fs.rmSync(tmpHtml, { force: true });

// PNG IHDR: width and height are big-endian at bytes 16 and 20.
if (!fs.existsSync(output)) {
    console.error(`Chrome did not write ${path.relative(root, output)}.`);
    process.exit(1);
}
const png = fs.readFileSync(output);
const w = png.readUInt32BE(16);
const h = png.readUInt32BE(20);
if (w !== WIDTH || h !== HEIGHT) {
    console.error(`Expected ${WIDTH}x${HEIGHT}, got ${w}x${h}.`);
    process.exit(1);
}
console.log(`Wrote ${path.relative(root, output)} (${w}x${h}, ${Math.round(png.length / 1024)} KB)`);