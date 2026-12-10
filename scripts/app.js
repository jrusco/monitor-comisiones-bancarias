// Calculator behaviour. The results for $10.000 débito are already in the
// HTML (scripts/prerender.js); this only re-renders them when the inputs change
// and flags providers whose rates could not be verified recently.
(function () {
    const { resultsHtml, parseAmount, DEFAULT_AMOUNT } = window.fees;
    const { isStale, staleWarning } = window.verificationDate;

    const form = document.getElementById('calculadora');
    const amountInput = document.getElementById('monto');
    const ivaInput = document.getElementById('iva');
    const list = document.getElementById('resultados');
    const amountFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

    let entities = null;
    let trackTimer = null;

    function state() {
        return {
            amount: parseAmount(amountInput.value),
            type: form.querySelector('input[name="medio"]:checked').value,
            iva: ivaInput.checked
        };
    }

    function render() {
        if (!entities) return;
        const s = state();
        list.innerHTML = resultsHtml(entities, s.type, s.amount, s.iva);
        clearTimeout(trackTimer);
        trackTimer = setTimeout(() => {
            if (typeof gtag === 'function') {
                gtag('event', 'simulator_use', { payment_type: s.type, amount: s.amount });
            }
        }, 800);
    }

    function formatAmountField() {
        const value = parseAmount(amountInput.value);
        amountInput.value = value ? amountFmt.format(value) : '';
    }

    function flagStaleProviders() {
        for (const entity of entities) {
            if (!isStale(entity.lastUpdated)) continue;
            const card = document.getElementById(`entidad-${entity.id}`);
            const verified = card && card.querySelector('.provider-verified');
            if (!verified || card.querySelector('.provider-stale')) continue;
            const warning = document.createElement('p');
            warning.className = 'provider-stale';
            warning.textContent = staleWarning(entity.lastUpdated);
            card.appendChild(warning);
        }
    }

    amountInput.addEventListener('input', render);
    amountInput.addEventListener('blur', formatAmountField);
    form.addEventListener('change', render);
    amountInput.addEventListener('focus', () => amountInput.select());

    fetch('data.json')
        .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        })
        .then((data) => {
            entities = data;
            flagStaleProviders();
            // The prerendered list already matches the defaults; only redraw if
            // the visitor changed something before data.json arrived.
            const s = state();
            if (s.amount !== DEFAULT_AMOUNT || s.type !== 'debito' || !s.iva) render();
        })
        .catch((error) => {
            console.error('No se pudieron cargar las comisiones:', error);
        });
})();
