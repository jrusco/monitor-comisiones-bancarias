'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getnetTerminalLine, paywayTerminalLine, FISERV_TERMINAL } = require('./terminal-lines');

const ENTITIES = [{ id: 'x', lastUpdated: '2026-12-20T08:00:00.000Z' }];
const BEFORE = Date.parse('2026-12-22T12:00:00Z');
const AFTER = Date.parse('2027-01-02T12:00:00Z');
const GOOD = { valor: 'x', n: 51500, vigente: 'altas hasta 2026-12-31', verificado: '2026-12-10' };

function sourcesWith(entry) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terminal-lines-'));
    const file = path.join(dir, 'fuentes.json');
    fs.writeFileSync(file, JSON.stringify({ getnet_terminal: entry }));
    return file;
}

test('getnet line: price, 12 free months until the cut-off, and its own verification date', () => {
    const line = getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith(GOOD), now: BEFORE });
    assert.equal(line, 'La terminal de Getnet cuesta $51.500 + IVA por mes. Los primeros 12 meses son gratis si te das de alta hasta el 31 de dic de 2026. Verificado el 10 de dic de 2026.');
});

test('getnet line: after the cut-off it says the promo was for earlier sign-ups', () => {
    const line = getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith(GOOD), now: AFTER });
    assert.match(line, /La bonificación de 12 meses era para altas hasta el 31 de dic de 2026\./);
    assert.doesNotMatch(line, /son gratis/);
});

test('getnet line: the last day of the promo still counts as before the cut-off', () => {
    const line = getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith(GOOD), now: Date.parse('2026-12-31T20:00:00-03:00') });
    assert.match(line, /son gratis/);
});

test('getnet line: a missing key, price, verification date or cut-off fails the build', () => {
    assert.throws(() => getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith(undefined), now: BEFORE }), /no usable "getnet_terminal"/);
    assert.throws(() => getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith({ ...GOOD, n: undefined }), now: BEFORE }), /no usable/);
    assert.throws(() => getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith({ ...GOOD, verificado: '' }), now: BEFORE }), /no usable/);
    assert.throws(() => getnetTerminalLine(ENTITIES, { sourcesPath: sourcesWith({ ...GOOD, vigente: 'sin fecha' }), now: BEFORE }), /no cut-off date/);
});

test('payway line links to the guide section and prints no price; the fiserv line is the supported sentence', () => {
    assert.match(paywayTerminalLine(), /<a href="\/guia\/#4-costos-fijos-y-letra-chica">Ver costos fijos<\/a>/);
    assert.doesNotMatch(paywayTerminalLine(), /\$/);
    assert.equal(FISERV_TERMINAL, 'Fiserv no publica la comisión de la terminal.');
});
