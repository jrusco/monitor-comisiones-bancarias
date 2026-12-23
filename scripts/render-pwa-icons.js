#!/usr/bin/env node
// Render the PWA manifest icons (icon-192.png, icon-512.png) from the
// Variant 3A "Te queda" mark: white mark on the #0a7d55 fill, the same
// lockup as apple-touch-icon.png. The mark fills 54 % of the width, so it
// stays inside the 80 % maskable safe zone.
//
//   node scripts/render-pwa-icons.js
//
// Uses a local Chrome or Chromium in headless mode. Set CHROME to its path
// if it is not in a standard location.
'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const SIZES = [192, 512];
const KEEP = '#0a7d55';
const PAPER = '#ffffff';
const MARK_PATH = 'M6,6H26A4,4 0 0 1 30,10A4,4 0 0 1 26,14H6A4,4 0 0 1 2,10A4,4 0 0 1 6,6ZM6,18H14A4,4 0 0 1 18,22A4,4 0 0 1 14,26H6A4,4 0 0 1 2,22A4,4 0 0 1 6,18ZM22,22A4,4 0 1 0 30,22A4,4 0 1 0 22,22Z';
// The mark is 28 units wide (x 2-30). Scale it to 54 % of the icon, centred.
const MARK_UNITS = 28;
const MARK_SHARE = 0.544;
const VIEW = MARK_UNITS / MARK_SHARE;
const VIEW_MIN = 16 - VIEW / 2;

function iconHtml(size) {
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>*{margin:0;padding:0}html,body{width:${size}px;height:${size}px;overflow:hidden;background:${KEEP}}svg{display:block}</style></head><body>` +
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${VIEW_MIN} ${VIEW_MIN} ${VIEW} ${VIEW}">` +
        `<rect x="${VIEW_MIN}" y="${VIEW_MIN}" width="${VIEW}" height="${VIEW}" fill="${KEEP}"/>` +
        `<path fill="${PAPER}" fill-rule="evenodd" d="${MARK_PATH}"/></svg></body></html>`;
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

for (const size of SIZES) {
    const tmpHtml = path.join(__dirname, `.icon-${size}-render.html`);
    const output = path.join(root, `icon-${size}.png`);
    fs.writeFileSync(tmpHtml, iconHtml(size), 'utf8');
    fs.rmSync(output, { force: true });
    execFileSync(chrome, [
        '--headless',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${size},${size}`,
        `--screenshot=${output}`,
        pathToFileURL(tmpHtml).href,
    ], { stdio: 'inherit' });
    fs.rmSync(tmpHtml, { force: true });

    if (!fs.existsSync(output)) {
        console.error(`Chrome did not write ${path.relative(root, output)}.`);
        process.exit(1);
    }
    const png = fs.readFileSync(output);
    const w = png.readUInt32BE(16);
    const h = png.readUInt32BE(20);
    if (w !== size || h !== size) {
        console.error(`Expected ${size}x${size}, got ${w}x${h}.`);
        process.exit(1);
    }
    console.log(`Wrote ${path.relative(root, output)} (${w}x${h}, ${png.length} bytes)`);
}
