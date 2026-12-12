'use strict';

// Home-page <title> and meta description (SEO sign-off Dec 2026). Month label comes
// from verificationSummary + formatMonth so the title stays aligned with on-page dates.
const META_DESCRIPTION =
    'Calculá cuánto te cobran de comisión por vender con débito, crédito o QR en Mercado Pago, Ualá, Getnet, Naranja X, Payway, Nave y Banco Provincia. Datos oficiales, verificados cada semana.';

const TITLE_SUFFIX = 'Mercado Pago, Ualá, Getnet y más';

function pageTitle(monthLabel) {
    return `Comisiones por cobrar con tarjeta (${monthLabel}): ${TITLE_SUFFIX}`;
}

module.exports = { META_DESCRIPTION, TITLE_SUFFIX, pageTitle };