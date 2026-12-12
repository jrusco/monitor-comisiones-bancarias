'use strict';

module.exports = {
    IVA: 0.21,
    DEFAULT_AMOUNT: 10000,
    PAYMENT_TYPES: [
        { id: 'debito', label: 'Débito' },
        { id: 'credito', label: 'Crédito' },
        { id: 'qr', label: 'QR' }
    ],
    NO_IVA_PHRASE: 'sin IVA adicional publicado',
    CLAVE_DNI_NOT_QR: 'no es un pago con QR: tu cliente paga desde Cuenta DNI con su DNI y un token.',
    MAX_AMOUNT: 100000000
};