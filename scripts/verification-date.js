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
            return { text: 'Sin fecha de verificación', datetime: null, fresh: false, recent: 0, total: entities.length };
        }

        const times = dated.map((entity) => new Date(entity.lastUpdated).getTime());
        const oldest = new Date(Math.min(...times));
        const latest = new Date(Math.max(...times));
        const recent = dated.filter((entity) => !isStale(entity.lastUpdated, now)).length;
        const oldestISO = oldest.toISOString();
        const anyStale = recent < entities.length;
        const text = oldest.getTime() === latest.getTime()
            ? `Verificado: ${formatDate(oldestISO)}`
            : `Verificado desde: ${formatDate(oldestISO)} (${recent} de ${entities.length} al día)`;

        return { text, datetime: oldestISO, fresh: !anyStale, recent, total: entities.length };
    }

    return { STALE_AFTER_MS, formatDate, isStale, staleWarning, verificationSummary };
});
