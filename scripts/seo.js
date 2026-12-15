'use strict';

// Home-page <title> and meta description (SEO sign-off Dec 2026). The title's
// {mes} {año} uses formatMonth(verificationSummary(entities).datetime) — the same
// oldest-verification instant as the header "Verificado el …" date (formatDate on
// summary.datetime in scripts/prerender.js).
const META_DESCRIPTION =
    'Calculá cuánto te cobran de comisión por vender con débito, crédito o QR en Mercado Pago, Ualá, Getnet, Naranja X, Clover, Payway, Nave y Banco Provincia. Datos oficiales, verificados cada semana.';

const TITLE_SUFFIX = 'Mercado Pago, Ualá, Getnet y más';

function pageTitle(monthLabel) {
    return `Comisiones por cobrar con tarjeta (${monthLabel}): ${TITLE_SUFFIX}`;
}

module.exports = { META_DESCRIPTION, TITLE_SUFFIX, pageTitle };