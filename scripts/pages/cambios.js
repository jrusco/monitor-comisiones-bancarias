'use strict';

const fees = require('../fees/index.js');
const { formatDate, verificationSummary } = require('../verification-date');
const { ORIGIN, SITE_NAME, pageUrl } = require('../site-urls');
const { siblingTopicLinks } = require('../site-nav');
const { displayConcept } = require('../render-provider-html');
const { drawerHtml } = require('../topic-page');
const { faqTableScrollOpen, faqTableScrollClose } = require('../faq-table-scroll');

const esc = fees.escapeHtml;

const TITLE = 'Registro de cambios en las comisiones por cobrar con tarjeta';
const DESCRIPTION = 'Mirá qué comisiones por cobrar con tarjeta cambiaron y cuándo lo detectamos. Revisamos las páginas oficiales de cada proveedor todos los domingos.';
const INTRO = 'Cada domingo revisamos las páginas oficiales de cada proveedor. Acá queda cada cambio que encontramos, con la fecha en que lo detectamos.';
const EMPTY = 'Todavía no registramos cambios.';

// Rates in changelog.json use a dot decimal; the page uses Argentine spacing
// and the same payout wording as the rest of the site.
function normalizePayout(text) {
    return String(text)
        .replace(/\b24\s*hs\s+hábiles\b/gi, '24 horas hábiles')
        .replace(/\b48\s*hs\b/gi, '48 horas')
        .replace(/\b24\s*hs\b/gi, '24 horas')
        .replace(/\b8-10\s+días\s+hábiles\b/gi, '8 a 10 días hábiles')
        .replace(/\bInmediat[oa]\b/gi, 'en el momento');
}

function displayRate(value) {
    if (value == null || value === '') return null;
    return normalizePayout(String(value)
        .replace(/(\d)\.(\d)/g, '$1,$2')
        .replace(/(\d(?:,\d+)?)\s*%/g, '$1 %'));
}

function changeLine(change) {
    const { field, from, to, concept, province, entityName } = change;
    const where = province ? ` (${province})` : '';
    const head = `${displayConcept(concept)}${where}`;
    const provider = entityName ? fees.displayName(entityName) : '';
    const a = from == null ? null : (displayRate(from) ?? String(from));
    const b = to == null ? null : (displayRate(to) ?? String(to));

    if (field === 'entity' && to) {
        return { head: '', text: `Sumamos ${b}` };
    }
    if (field === 'fee') {
        if (from == null && b != null) return { head, text: `Nueva fila: ${b}` };
        if (to == null && a != null) return { head, text: `Se quitó: ${a}` };
    }
    if (field === 'rate') {
        if (a === b) return null;
        if (a == null && b != null) return { head, text: `Nueva comisión: ${b}` };
        if (b == null && a != null) return { head, text: `Se quitó: ${a}` };
        return { head, text: `de ${a} a ${b}` };
    }
    if (field === 'cuotas') {
        if (from == null && b != null) return { head, text: `Empezamos a mostrar las comisiones de cuotas sin interés${provider ? ` de ${provider}` : ''}` };
        if (to == null && a != null) return { head, text: `Dejamos de mostrar las comisiones de cuotas sin interés${provider ? ` de ${provider}` : ''}` };
        if (a === b) return null;
        return { head, text: `Cambiamos las comisiones de cuotas sin interés: de ${a} a ${b}` };
    }
    if (field === 'ratesByProvince') {
        if (from == null && b != null) return { head, text: `Agregamos comisiones por provincia (${b})` };
        if (to == null && a != null) return { head, text: 'Quitamos las comisiones por provincia' };
        if (a === b) return null;
        return { head, text: `Cambiamos las comisiones por provincia: de ${a} a ${b}` };
    }
    if (field === 'province') {
        if (from == null && b != null) return { head: `Provincia: ${b}`, text: `Agregamos las comisiones de ${b}` };
        if (to == null && a != null) return { head: `Provincia: ${a}`, text: `Quitamos las comisiones de ${a}` };
    }
    if (field === 'financing' || field === 'arancel') {
        if (from == null && b != null) return { head, text: `Empezamos a mostrar ${displayConcept(concept)}: ${b}` };
        if (to == null && a != null) return { head, text: `Dejamos de mostrar ${displayConcept(concept)}: ${a}` };
        if (a === b) return null;
        return { head, text: `de ${a} a ${b}` };
    }
    if (a != null && b != null && a === b) return null;
    if (a == null && b != null) return { head, text: `Empezamos a mostrar ${b}` };
    if (b == null && a != null) return { head, text: `Dejamos de mostrar ${a}` };
    return { head, text: `de ${a} a ${b}` };
}

function flattenChangelog(changelog, entities = []) {
    const byId = new Map(entities.map((entity) => [entity.id, entity]));
    const rows = [];
    for (const entry of changelog || []) {
        const current = byId.get(entry.entity);
        const entityName = fees.displayName(current ? current.name : entry.entityName);
        for (const c of entry.changes || []) {
            rows.push({
                date: entry.date,
                entity: entry.entity,
                entityName,
                ...c,
            });
        }
    }
    rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return rows;
}

function newestDetectionIso(changelog) {
    const stamps = (changelog || []).map((entry) => entry.date).filter(Boolean);
    if (!stamps.length) return null;
    const max = Math.max(...stamps.map((iso) => new Date(iso).getTime()).filter((t) => !Number.isNaN(t)));
    return Number.isNaN(max) ? null : new Date(max).toISOString();
}

function pageMeta({ entities, changelog }) {
    const dateModified = newestDetectionIso(changelog) || verificationSummary(entities).datetime;
    const canonical = pageUrl('cambios');
    return {
        title: TITLE,
        description: DESCRIPTION,
        ogTitle: TITLE,
        ogDescription: DESCRIPTION,
        breadcrumbNames: ['Registro de cambios'],
        ads: 'none',
        extraJsonLd: [{
            '@type': 'WebPage',
            name: TITLE,
            url: canonical,
            inLanguage: 'es-AR',
            dateModified,
            isPartOf: {
                '@type': 'WebSite',
                name: SITE_NAME,
                url: `${ORIGIN}/`,
            },
        }],
    };
}

function verificationTable(entities) {
    const rows = entities.map((entity) => {
        const when = entity.lastUpdated ? formatDate(entity.lastUpdated) : 'Sin fecha';
        return `<tr><th scope="row">${esc(fees.displayName(entity.name))}</th><td>Verificado el ${esc(when)}</td></tr>`;
    }).join('\n                        ');
    return `${faqTableScrollOpen('Fecha de verificación por proveedor')}
                    <table class="faq-table changelog-verify">
                        <caption class="sr-only">Última verificación de cada proveedor</caption>
                        <thead><tr><th scope="col">Proveedor</th><th scope="col">Última verificación</th></tr></thead>
                        <tbody>
                        ${rows}
                        </tbody>
                    </table>
                ${faqTableScrollClose}`;
}

const TIME_ZONE = 'America/Argentina/Buenos_Aires';
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const SALE = 100000;
const IVA = 1.21;

// "2026-12-15T20:33:51-03:00" -> { y, m, d } as seen in Buenos Aires.
function localDay(iso) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date(iso));
    const get = (type) => Number(parts.find((p) => p.type === type).value);
    return { y: get('year'), m: get('month'), d: get('day') };
}

// Monday of the week that holds the day, as a UTC-midnight timestamp.
function weekStart({ y, m, d }) {
    const t = Date.UTC(y, m - 1, d);
    const sinceMonday = (new Date(t).getUTCDay() + 6) % 7;
    return t - sinceMonday * 86400000;
}

function dayParts(t) {
    const date = new Date(t);
    return { y: date.getUTCFullYear(), m: date.getUTCMonth(), d: date.getUTCDate() };
}

function weekLabel(startT, count) {
    const a = dayParts(startT);
    const b = dayParts(startT + 6 * 86400000);
    let range;
    if (a.y !== b.y) range = `${a.d} de ${MONTHS[a.m]} de ${a.y} al ${b.d} de ${MONTHS[b.m]} de ${b.y}`;
    else if (a.m !== b.m) range = `${a.d} de ${MONTHS[a.m]} al ${b.d} de ${MONTHS[b.m]} de ${b.y}`;
    else range = `${a.d} al ${b.d} de ${MONTHS[b.m]} de ${b.y}`;
    return `Semana del ${range} (${count} ${count === 1 ? 'cambio' : 'cambios'})`;
}

function exactDay(iso) {
    const { m, d } = localDay(iso);
    return `${d} de ${MONTHS[m - 1]}`;
}

// One percentage, optionally "+ IVA": pesos on a $100.000 sale. Ranges and
// text without a single percentage return null.
function pesoTotal(rate) {
    const found = String(rate == null ? '' : rate).match(/\d+(?:,\d+)?\s*%/g);
    if (!found || found.length !== 1) return null;
    if (/%\s*-\s*\d/.test(rate)) return null;
    const pct = Number(found[0].replace('%', '').replace(',', '.'));
    if (!Number.isFinite(pct)) return null;
    // "(Regulado)" is the capped rate, which also carries IVA: same total as "+ IVA".
    const includesIva = /\+\s*IVA|\(Regulado\)/i.test(rate);
    return { pesos: Math.round(SALE * pct / 100 * (includesIva ? IVA : 1)), includesIva };
}

function formatPesos(n) {
    return `$${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

function pesoImpact(change) {
    if (change.field !== 'rate') return null;
    const before = pesoTotal(displayRate(change.from));
    const after = pesoTotal(displayRate(change.to));
    if (!before || !after || before.pesos === after.pesos) return null;
    const iva = before.includesIva || after.includesIva ? ' (IVA incluido)' : '';
    return `Sobre ${formatPesos(SALE)}: de ${formatPesos(before.pesos)} a ${formatPesos(after.pesos)}${iva}.`;
}

function visibleEntries(changelog, entities) {
    return flattenChangelog(changelog, entities)
        .map((row) => ({ row, line: changeLine(row) }))
        .filter(({ line }) => line);
}

// Monday-to-Sunday groups in Buenos Aires time, newest first.
function groupByWeek(entries) {
    const weeks = new Map();
    for (const entry of entries) {
        const start = weekStart(localDay(entry.row.date));
        if (!weeks.has(start)) weeks.set(start, []);
        weeks.get(start).push(entry);
    }
    return [...weeks.entries()].sort((x, y) => y[0] - x[0])
        .map(([start, items]) => ({ start, items }));
}

function leadSentence(weeks) {
    if (!weeks.length) return EMPTY;
    const newest = weeks[0].items;
    const when = formatDate(newest[0].row.date);
    if (newest.length === 1) {
        const { row, line } = newest[0];
        return `Último cambio detectado el ${when}: ${row.entityName} (${line.text}).`;
    }
    return `Última actualización del registro: ${when} (${newest.length} cambios en la última semana).`;
}

function verificationBlock(entities) {
    const days = new Set(entities.map((entity) => (entity.lastUpdated ? formatDate(entity.lastUpdated) : null)));
    if (entities.length && days.size === 1 && !days.has(null)) {
        return `<p class="changelog-verified">Todos los proveedores se verificaron el ${esc([...days][0])}.</p>`;
    }
    return drawerHtml({
        summary: `Ver la última verificación de cada proveedor (${entities.length})`,
        bodyHtml: verificationTable(entities),
    });
}

function entryHtml({ row, line }, showDay) {
    const head = [row.entityName, line.head].filter(Boolean).join(' · ');
    const detail = showDay ? `${exactDay(row.date)}: ${line.text}` : line.text;
    const impact = pesoImpact(row);
    return `<li class="changelog-entry"><span class="changelog-head">${esc(head)}</span><span class="changelog-change">${esc(detail)}</span>${impact ? `<span class="changelog-impact">${esc(impact)}</span>` : ''}</li>`;
}

function weekList(week) {
    const days = new Set(week.items.map(({ row }) => {
        const { y, m, d } = localDay(row.date);
        return `${y}-${m}-${d}`;
    }));
    const showDay = days.size > 1;
    return `<ol class="changelog-list">
${week.items.map((entry) => `                ${entryHtml(entry, showDay)}`).join('\n')}
            </ol>`;
}

function changeList(weeks) {
    if (!weeks.length) return `<p class="changelog-empty">${esc(EMPTY)}</p>`;
    const [newest, ...older] = weeks;
    const label = (week) => weekLabel(week.start, week.items.length);
    const open = `<h3 class="changelog-week">${esc(label(newest))}</h3>
            ${weekList(newest)}`;
    const closed = older.map((week) => drawerHtml({ summary: label(week), bodyHtml: weekList(week) }));
    return [open, ...closed].join('\n            ');
}

function siblingLinks() {
    return siblingTopicLinks('cambios')
        .map((link) => `<li><a href="${esc(link.href)}">${esc(link.label)}</a></li>`)
        .join('\n                    ');
}

function renderBody({ entities, changelog }) {
    const weeks = groupByWeek(visibleEntries(changelog, entities));
    return `        <section class="wrap section">
            <div class="page-column">
            <nav class="breadcrumb" aria-label="Ruta">
                <a href="/">Calculadora</a><span class="breadcrumb-sep" aria-hidden="true"> / </span><span aria-current="page">Registro de cambios</span>
            </nav>
            <h1>${esc(TITLE)}</h1>
            <p class="changelog-lead">${esc(leadSentence(weeks))}</p>
            <p class="page-intro">${esc(INTRO)}</p>
            ${verificationBlock(entities)}
            <h2 class="section-title changelog-title">Cambios detectados</h2>
            ${changeList(weeks)}
            <p class="topic-cta"><a href="/#calculadora">Calculá cuánto te queda de una venta</a></p>
            <h2 class="section-title topic-siblings-title">Otras comisiones por tema</h2>
            <ul class="topic-links">
                    ${siblingLinks()}
            </ul>
            </div>
        </section>`;
}

module.exports = {
    pageMeta,
    renderBody,
    flattenChangelog,
    changeLine,
    displayRate,
    pesoImpact,
    weekLabel,
    groupByWeek,
    visibleEntries,
    leadSentence,
    verificationBlock,
    TITLE,
    DESCRIPTION,
    INTRO,
    EMPTY,
};