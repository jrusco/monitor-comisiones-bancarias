(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    root.verificationDate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

    function formatDate(isoString) {
        if (!isoString) return null;
        return new Date(isoString).toLocaleDateString('es-AR', {
            day: 'numeric', month: 'short', year: 'numeric'
        });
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
        if (!when) return 'No pudimos verificar estas tasas. Confirmalas en la fuente oficial.';
        return `No pudimos verificar estas tasas desde el ${when}. Confirmalas en la fuente oficial.`;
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

    return { STALE_AFTER_MS, formatDate, isStale, staleWarning, verificationSummary };
});
