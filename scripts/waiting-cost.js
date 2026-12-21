'use strict';

// The cost of waiting for the money, shared by /guia/ and the provider topic pages.
// Every page that shows "Te quedan $X" after waiting reads these pieces from here.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCES_PATH = path.join(ROOT, 'docs', 'guia-costos', 'fuentes.json');
const STALE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const BUSINESS_TO_CALENDAR = 7 / 5;

// What a peso received `calendarDays` later is worth less than a peso today, at a monthly inflation.
function waitingCost(amount, calendarDays, monthlyInflation) {
    return amount * (1 - 1 / Math.pow(1 + monthlyInflation, calendarDays / 30));
}

// Calendar days between the sale and the money in the account, from a data.json term.
// "En el momento" and "Inmediata" are 0. "1 día hábil" is 1 business day. "10 días" is 10 calendar days.
// A range or a ceiling ("8-10 días hábiles", "Hasta 18 días hábiles") counts its longest figure.
// A term in any other shape throws, so a new wording fails the build instead of showing a wrong amount.
function termCalendarDays(term) {
    const text = String(term).trim();
    if (/^(en el momento|inmediat[oa])/i.test(text)) return 0;
    const plain = text.replace(/\([^)]*\)/g, '');
    const hours = plain.match(/^(\d+)\s*(?:hs|horas)\s+hábiles/i);
    if (hours) return Math.ceil(Number(hours[1]) / 24) * BUSINESS_TO_CALENDAR;
    const days = [...plain.matchAll(/\d+/g)].map((m) => Number(m[0]));
    if (days.length && /d[ií]as?/i.test(plain)) {
        const longest = Math.max(...days);
        return /hábil/i.test(plain) ? longest * BUSINESS_TO_CALENDAR : longest;
    }
    throw new Error(`waiting-cost: payout term without a known format: "${text}"`);
}

// Monthly inflation and its verification date: fuentes.json key `indec_ipc`.
function inflationSource(sourcesPath = SOURCES_PATH) {
    const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
    const src = sources.indec_ipc;
    if (!src || typeof src.n !== 'number' || !src.verificado) {
        throw new Error('waiting-cost: fuentes.json has no usable "indec_ipc" (needs n and verificado)');
    }
    return { monthly: src.n, verified: src.verificado, url: src.url };
}

function isStale(dateString, referenceTime) {
    const t = new Date(dateString).getTime();
    return Number.isNaN(t) || referenceTime - t > STALE_DAYS * DAY_MS;
}

module.exports = {
    STALE_DAYS,
    DAY_MS,
    BUSINESS_TO_CALENDAR,
    waitingCost,
    termCalendarDays,
    inflationSource,
    isStale,
};
