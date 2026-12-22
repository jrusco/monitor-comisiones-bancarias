'use strict';

// One-line facts about the terminal that sit under a provider table. Each one is read from
// docs/guia-costos/fuentes.json, so its number and its verification date are the guide's.
const fs = require('fs');
const path = require('path');
const { pesos } = require('./guide-components');
const { formatDate, buildTime } = require('./verification-date');

const SOURCES_PATH = path.join(__dirname, '..', 'docs', 'guia-costos', 'fuentes.json');
const GUIDE_TERMINAL_HREF = '/guia/#4-costos-fijos-y-letra-chica';
const END_OF_DAY_AR = 'T23:59:59-03:00';

function sourceEntry(key, sourcesPath) {
    const src = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'))[key];
    if (!src || typeof src.n !== 'number' || !src.verificado) {
        throw new Error(`terminal-lines: fuentes.json has no usable "${key}" (needs n and verificado)`);
    }
    return src;
}

// "Getnet cobra la terminal desde el mes 13." The promo cut-off comes from `vigente`
// ("altas hasta 2026-12-31"); a source without that date fails the build.
function getnetTerminalLine(entities, { sourcesPath = SOURCES_PATH, now = buildTime(entities) } = {}) {
    const src = sourceEntry('getnet_terminal', sourcesPath);
    const cutoff = String(src.vigente || '').match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if (!cutoff) throw new Error('terminal-lines: "getnet_terminal" has no cut-off date in "vigente"');
    const cutoffText = formatDate(`${cutoff}T12:00:00Z`);
    const verified = formatDate(`${src.verificado}T12:00:00Z`);
    const price = `${pesos(src.n)} + IVA por mes`;
    const promo = now > new Date(`${cutoff}${END_OF_DAY_AR}`).getTime()
        ? `La bonificación de 12 meses era para altas hasta el ${cutoffText}.`
        : `Los primeros 12 meses son gratis si te das de alta hasta el ${cutoffText}.`;
    return `La terminal de Getnet cuesta ${price}. ${promo} Verificado el ${verified}.`;
}

// Payway publishes a monthly terminal fee; the guide has it, the page only points there.
function paywayTerminalLine() {
    return `La terminal tiene un costo mensual aparte. <a href="${GUIDE_TERMINAL_HREF}">Ver costos fijos</a>.`;
}

const FISERV_TERMINAL = 'Fiserv no publica la comisión de la terminal.';

module.exports = { getnetTerminalLine, paywayTerminalLine, FISERV_TERMINAL, GUIDE_TERMINAL_HREF };
