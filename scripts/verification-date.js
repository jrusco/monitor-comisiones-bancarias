(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.verificationDate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

    // Pinned to Argentina so the prerender gives the same date in CI (UTC)
    // and on a local machine, and the browser matches both.
    const TIME_ZONE = 'America/Argentina/Buenos_Aires';

    function formatDate(isoString) {
        if (!isoString || Number.isNaN(new Date(isoString).getTime())) return null;
        return new Date(isoString).toLocaleDateString('es-AR', {
            day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE
        });
    }

    // "2026-12-06T…" -> "diciembre 2026", in the same time zone as formatDate.
    function formatMonth(isoString) {
        return new Date(isoString).toLocaleDateString('es-AR', {
            month: 'long', year: 'numeric', timeZone: TIME_ZONE
        }).replace(' de ', ' ');
    }

    function formatBadgeDate(isoString) {
        const date = new Date(isoString);
        if (!isoString || Number.isNaN(date.getTime())) return null;
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = String(date.getFullYear() % 100).padStart(2, '0');
        return `${day}/${month}/${year}`;
    }

    function isStale(isoString, now = Date.now()) {
        if (!isoString) return true;
        const verifiedAt = new Date(isoString).getTime();
        if (Number.isNaN(verifiedAt)) return true;
        return now - verifiedAt > STALE_AFTER_MS;
    }

    function staleWarning(isoString) {
        const when = formatDate(isoString);
        if (!when) return 'No pudimos verificar estas comisiones. Confirmalas en la fuente oficial.';
        return `No pudimos verificar estas comisiones desde el ${when}. Confirmalas en la fuente oficial.`;
    }

    // The marker on a calculator row whose rates are past the check.
    function unverifiedLabel(isoString) {
        const when = formatDate(isoString);
        return when ? `Sin verificar desde el ${when}` : 'Sin verificar';
    }

    // Copies of entities, with unverified set on each one past the 14-day
    // check. fees.js reads it: the row shows the marker and cannot be
    // "Menor costo". The browser passes the visit's time; the prerender
    // passes buildTime(entities) so index.html depends only on data.json.
    function markStale(entities, now = Date.now()) {
        return entities.map((entity) => (isStale(entity.lastUpdated, now)
            ? { ...entity, unverified: unverifiedLabel(entity.lastUpdated) }
            : entity));
    }

    // The newest verification in the data: when the weekly job last checked
    // a source. A provider 14 days behind it failed its checks since then.
    function buildTime(entities) {
        const times = entities
            .map((entity) => new Date(entity.lastUpdated).getTime())
            .filter((time) => !Number.isNaN(time));
        return times.length ? Math.max(...times) : 0;
    }

    // The date in the home page's sources strip and in the other pages' footer,
    // which goes on from "Comisiones publicadas por cada proveedor, ". The builds
    // and the browser (scripts/app.js) all use it, so they cannot drift apart.
    function verifiedStripHtml(isoString, staleCount = 0) {
        const when = formatDate(isoString);
        if (!when) return 'sin fecha de verificación';
        const stale = staleCount
            ? `<span class="site-stale"> · ${staleCount} ${staleCount === 1 ? 'fuente sin verificar' : 'fuentes sin verificar'}</span>`
            : '';
        return `verificadas el <span class="updated-date">${when}</span>${stale}`;
    }

    function verificationSummary(entities, now = Date.now()) {
        const dated = entities.filter((entity) => entity.lastUpdated && !Number.isNaN(new Date(entity.lastUpdated).getTime()));
        if (!dated.length) {
            return { text: 'Sin fecha de verificación', datetime: null, fresh: false };
        }

        const oldestISO = new Date(Math.min(...dated.map((entity) => new Date(entity.lastUpdated).getTime()))).toISOString();
        const badgeDate = formatBadgeDate(oldestISO);
        const fresh = entities.every((entity) => entity.lastUpdated && !isStale(entity.lastUpdated, now));
        const text = badgeDate ? `Verificado el: ${badgeDate}` : 'Sin fecha de verificación';

        return { text, datetime: oldestISO, fresh };
    }

    return { STALE_AFTER_MS, TIME_ZONE, formatDate, formatMonth, isStale, staleWarning, unverifiedLabel, markStale, buildTime, verifiedStripHtml, verificationSummary };
});
