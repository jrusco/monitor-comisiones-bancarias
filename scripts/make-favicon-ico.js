#!/usr/bin/env node
'use strict';
// Wrap favicon-32x32.png in a minimal PNG-in-ICO container (22-byte header + raw PNG bytes).
const fs = require('fs');
const path = require('path');

function pngInIco(pngBuf) {
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(1, 4);

    const entry = Buffer.alloc(16);
    entry.writeUInt8(32, 0);
    entry.writeUInt8(32, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(pngBuf.length, 8);
    entry.writeUInt32LE(22, 12);

    return Buffer.concat([header, entry, pngBuf]);
}

function extractPngFromIco(icoBuf) {
    const count = icoBuf.readUInt16LE(4);
    assertCount(count, icoBuf);
    const offset = icoBuf.readUInt32LE(18);
    const size = icoBuf.readUInt32LE(14);
    return icoBuf.subarray(offset, offset + size);
}

function assertCount(count, icoBuf) {
    if (count !== 1) throw new Error(`expected one ICO image, got ${count}`);
    const offset = icoBuf.readUInt32LE(18);
    const size = icoBuf.readUInt32LE(14);
    if (offset !== 22) throw new Error(`unexpected image offset ${offset}`);
    if (size !== icoBuf.length - offset) throw new Error('ICO size field does not match payload');
}

const root = path.join(__dirname, '..');
const pngPath = path.join(root, 'favicon-32x32.png');
const icoPath = path.join(root, 'favicon.ico');

if (require.main === module) {
    const png = fs.readFileSync(pngPath);
    fs.writeFileSync(icoPath, pngInIco(png));
    console.log(`✓ ${icoPath} (${png.length} byte PNG payload)`);
}

module.exports = { pngInIco, extractPngFromIco };