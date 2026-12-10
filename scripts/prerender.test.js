const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { build } = require('./prerender');

const root = path.join(__dirname, '..');
const readData = () => JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const readHtml = () => fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('index.html matches what prerender builds from data.json', () => {
    const html = readHtml();
    assert.ok(
        build(readData(), html).html === html,
        'index.html is out of date with data.json. Run: node scripts/prerender.js'
    );
});

test('scraped rate text is escaped in the FAQ and cannot close the JSON-LD script', () => {
    const data = readData();
    const mp = data.find((e) => e.id === 'mercadopago');
    const fee = mp.fees.find((f) => /Point/.test(f.concept) && /Débito/.test(f.concept));
    fee.rate = '</script><img src=x onerror=alert(1)>%';

    const { html } = build(data, readHtml());
    assert.doesNotMatch(html, /<img src=x/);
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ld, 'JSON-LD block is intact');
    const faq = JSON.parse(ld[1])['@graph'].find((n) => n['@type'] === 'FAQPage');
    assert.match(faq.mainEntity[0].acceptedAnswer.text, /<\/script><img src=x/);
});

test('a FAQ fee that no longer matches fails the build instead of dropping the answer', () => {
    const data = readData();
    const uala = data.find((e) => e.id === 'uala');
    uala.fees = uala.fees.filter((f) => !/Crédito/.test(f.concept));
    assert.throws(() => build(data, readHtml()), /no crédito fee for "uala"/);
});

test('the FAQ reads settlement terms from data.json', () => {
    const data = readData();
    data.find((e) => e.id === 'uala').fees.find((f) => /Débito/.test(f.concept)).term = '24 hs';
    const { html } = build(data, readHtml());
    assert.match(html, /Ualá acredita 24 hs y Mercado Pago en el momento/);
});

test('the Payway card says its rates are maximums, shows its conditions and no Banco Nación logo (issue 66)', () => {
    const root = path.join(__dirname, '..');
    const entities = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
    const payway = entities.find((e) => e.id === 'bna');
    assert.equal(payway.ratesAreMaximum, true, 'data.json bna must keep ratesAreMaximum');
    assert.doesNotMatch(payway.logoUrl || '', /bna/i);

    const { html } = build(entities, fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
    const card = html.match(/<article class="provider" id="entidad-bna"[\s\S]*?<\/article>/)[0];
    assert.match(card, /Arancel máximo \+ IVA/);
    assert.match(card, /arancel máximo publicado/);
    assert.match(card, /American Express: hasta 2,8 %/);
    assert.match(card, /Monotributistas: 0 % en débito/);
    assert.doesNotMatch(html, /logos\/bna\.svg/);
});
