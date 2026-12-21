'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
    waitingCost, termCalendarDays, inflationSource, isStale, BUSINESS_TO_CALENDAR, STALE_DAYS,
} = require('./waiting-cost');
const guide = require('./build-guide');

test('build-guide uses the shared waiting-cost pieces, not its own copy', () => {
    assert.equal(guide.waitingCost, waitingCost);
    assert.equal(guide.BUSINESS_TO_CALENDAR, BUSINESS_TO_CALENDAR);
    assert.equal(guide.STALE_DAYS, STALE_DAYS);
});

test('waitingCost: no wait costs nothing, 10 days at 2,2 % a month costs $723 of $100.000', () => {
    assert.equal(waitingCost(100000, 0, 0.022), 0);
    assert.equal(Math.round(waitingCost(100000, 10, 0.022)), 723);
});

test('termCalendarDays: instant terms are 0 days', () => {
    for (const term of ['En el momento', 'Inmediato', 'Inmediata', 'Inmediata (cuenta Santander)']) {
        assert.equal(termCalendarDays(term), 0, term);
    }
});

test('termCalendarDays: business days convert at 7/5, calendar days stay as they are', () => {
    assert.equal(termCalendarDays('1 día hábil'), 1 * BUSINESS_TO_CALENDAR);
    assert.equal(termCalendarDays('8 días hábiles'), 8 * BUSINESS_TO_CALENDAR);
    assert.equal(termCalendarDays('8 días hábiles (persona física o pequeña empresa)'), 8 * BUSINESS_TO_CALENDAR);
    assert.equal(termCalendarDays('24 hs hábiles'), 1 * BUSINESS_TO_CALENDAR);
    assert.equal(termCalendarDays('10 días'), 10);
    assert.equal(termCalendarDays('1 día'), 1);
});

test('termCalendarDays: a range or a ceiling counts its longest figure', () => {
    assert.equal(termCalendarDays('8-10 días hábiles'), 10 * BUSINESS_TO_CALENDAR);
    assert.equal(termCalendarDays('Hasta 18 días hábiles'), 18 * BUSINESS_TO_CALENDAR);
});

test('termCalendarDays: a term it does not know throws instead of guessing', () => {
    assert.throws(() => termCalendarDays('Cuando acredite'), /known format/);
    assert.throws(() => termCalendarDays('—'), /known format/);
});

test('every term in data.json parses', () => {
    const data = require('../data.json');
    for (const entity of data) {
        for (const fee of entity.fees) assert.doesNotThrow(() => termCalendarDays(fee.term), `${entity.id} / ${fee.term}`);
        for (const fees of Object.values(entity.ratesByProvince || {})) {
            for (const fee of fees) assert.doesNotThrow(() => termCalendarDays(fee.term), `${entity.id} / ${fee.term}`);
        }
    }
});

test('inflationSource reads indec_ipc from fuentes.json', () => {
    const src = inflationSource();
    assert.equal(typeof src.monthly, 'number');
    assert.match(src.verified, /^\d{4}-\d{2}-\d{2}$/);
});

test('isStale: older than 90 days or undated is stale', () => {
    const now = new Date('2026-12-21T12:00:00Z').getTime();
    assert.equal(isStale('2026-12-10', now), false);
    assert.equal(isStale('2026-09-25', now), false);
    assert.equal(isStale('2026-09-10', now), true);
    assert.equal(isStale('nope', now), true);
});
