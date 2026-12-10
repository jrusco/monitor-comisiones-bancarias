#!/usr/bin/env node
// Render scripts/og-image.html to the social preview PNG at 1200x630.
//
//   node scripts/render-og-image.js
//
// Uses a local Chrome or Chromium in headless mode. Set CHROME to its path
// if it is not in a standard location. If you rename the output file, update
// og:image and twitter:image in index.html.
'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WIDTH = 1200;
const HEIGHT = 630;
const root = path.resolve(__dirname, '..');
const source = path.join(__dirname, 'og-image.html');
const output = path.join(root, 'og-image-v2.png');

const candidates = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
].filter(Boolean);

const chrome = candidates.find((p) => fs.existsSync(p));
if (!chrome) {
    console.error('No Chrome or Chromium found. Set CHROME to its path.');
    process.exit(1);
}

execFileSync(chrome, [
    '--headless',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--allow-file-access-from-files',
    '--virtual-time-budget=3000',
    `--window-size=${WIDTH},${HEIGHT}`,
    `--screenshot=${output}`,
    pathToFileURL(source).href,
], { stdio: 'inherit' });

// PNG IHDR: width and height are big-endian at bytes 16 and 20.
const png = fs.readFileSync(output);
const w = png.readUInt32BE(16);
const h = png.readUInt32BE(20);
if (w !== WIDTH || h !== HEIGHT) {
    console.error(`Expected ${WIDTH}x${HEIGHT}, got ${w}x${h}.`);
    process.exit(1);
}
console.log(`Wrote ${path.relative(root, output)} (${w}x${h}, ${Math.round(png.length / 1024)} KB)`);
