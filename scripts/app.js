// Calculator behaviour. The results for $10.000 débito and the fee data
// (#datos) are already in the HTML (scripts/prerender.js); this re-renders the
// results when the inputs change, flags providers whose rates could not be
// verified recently, and sends the GA4 events.
(function () {
    const {
        resultsHtml, asideText, validateAmount, formatAmountInput, hasOnlyGroupingDots,
        winnerText, options, DEFAULT_AMOUNT, AMOUNT_ERRORS
    } = window.fees;
    const { isStale, staleWarning } = window.verificationDate;

    const form = document.getElementById('calculadora');
    const amountInput = document.getElementById('monto');
    const ivaInput = document.getElementById('iva');
    const list = document.getElementById('resultados');
    const aside = document.getElementById('resultados-aparte');
    const amountError = document.getElementById('monto-error');
    const status = document.getElementById('resultados-estado');
    const amountFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

    let entities = null;
    let trackTimer = null;
    let announceTimer = null;
    let lastAmountValue = amountInput.value;

    function state() {
        const { amount, error } = validateAmount(amountInput.value);
        return {
            amount,
            error,
            type: form.querySelector('input[name="medio"]:checked').value,
            iva: ivaInput.checked
        };
    }

    function render() {
        if (!entities) return;
        const s = state();
        showAmountError(s.error);
        list.innerHTML = s.error
            ? '<li class="result-empty">Corregí el monto para ver cuánto te queda.</li>'
            : resultsHtml(entities, s.type, s.amount, s.iva);
        announce(s);
        // aria-live: write only on change, or each keystroke re-announces it.
        const asideNow = asideText(entities, s.type);
        if (aside && aside.textContent !== asideNow) {
            aside.textContent = asideNow;
            aside.hidden = !asideNow;
        }
        clearTimeout(trackTimer);
        trackTimer = setTimeout(() => {
            // entity = the cheapest provider for these inputs, as the old
            // simulator's entity field was the provider picked.
            const top = options(entities, s.type)[0];
            track('simulator_use', { payment_type: s.type, amount: s.amount, entity: top ? top.entityId : '' });
        }, 800);
    }

    // The error sits under the field, tied to it by aria-describedby.
    function showAmountError(error) {
        const text = error ? AMOUNT_ERRORS[error] : '';
        if (amountError.textContent === text) return;
        amountError.textContent = text;
        amountError.hidden = !text;
        const describedBy = ['monto-ayuda'].concat(text ? ['monto-error'] : []).join(' ');
        amountInput.setAttribute('aria-describedby', describedBy);
        if (text) amountInput.setAttribute('aria-invalid', 'true');
        else amountInput.removeAttribute('aria-invalid');
    }

    // The results list changes on every keystroke, so it is not a live
    // region. A screen reader hears one sentence, 500 ms after typing stops.
    function announce(s) {
        clearTimeout(announceTimer);
        announceTimer = setTimeout(() => {
            status.textContent = s.error
                ? AMOUNT_ERRORS[s.error]
                : winnerText(entities, s.type, s.amount, s.iva) || 'Ingresá el monto de la venta.';
        }, 500);
    }

    // Groups thousands while typing and keeps the caret next to the same digit.
    function formatWhileTyping(event) {
        const pasted = /^insertFrom|^insertReplacement/.test(event.inputType || '');
        const prevGrouped = !pasted && hasOnlyGroupingDots(lastAmountValue);
        const typedDot = event.inputType === 'insertText' && event.data === '.';
        const caret = amountInput.selectionStart ?? amountInput.value.length;
        const next = formatAmountInput(amountInput.value, caret, prevGrouped, typedDot);
        if (next && next.value !== amountInput.value) {
            amountInput.value = next.value;
            amountInput.setSelectionRange(next.caret, next.caret);
        } else if (next && caret !== next.caret) {
            amountInput.setSelectionRange(next.caret, next.caret);
        }
        lastAmountValue = amountInput.value;
        render();
    }

    // On blur, show a valid amount in its final form ("99.5" -> "99,5").
    // An invalid or too large value stays as typed, next to its error.
    function formatAmountField() {
        const { amount, error } = validateAmount(amountInput.value);
        if (error) return;
        amountInput.value = amount ? amountFmt.format(amount) : '';
        lastAmountValue = amountInput.value;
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

    amountInput.addEventListener('input', formatWhileTyping);
    amountInput.addEventListener('blur', formatAmountField);
    form.addEventListener('change', render);
    amountInput.addEventListener('focus', () => amountInput.select());

    // entity_view used to fire when a visitor opened a provider's detail
    // panel. The panels are now always-visible fee cards, so it fires once
    // per provider when at least half of its card has been on screen.
    function trackEntityViews() {
        if (!('IntersectionObserver' in window)) return;
        const seen = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                track('entity_view', { entity_id: entry.target.dataset.entity });
                seen.unobserve(entry.target);
            }
        }, { threshold: 0.5 });
        document.querySelectorAll('.provider[data-entity]').forEach((card) => seen.observe(card));
    }

    function track(name, params) {
        if (typeof gtag === 'function') gtag('event', name, params);
    }

    document.querySelectorAll('.faq-item').forEach((item) => {
        item.addEventListener('toggle', () => {
            if (!item.open) return;
            const question = item.querySelector('h3');
            track('faq_open', { question: question ? question.textContent.substring(0, 50) : '' });
        });
    });

    document.querySelectorAll('a[target="_blank"]').forEach((link) => {
        link.addEventListener('click', () => {
            const provider = link.closest('[data-entity]');
            track('outbound_click', { url: link.href, entity: provider ? provider.dataset.entity : 'unknown' });
        });
    });

    try {
        entities = JSON.parse(document.getElementById('datos').textContent);
    } catch (error) {
        // Without data the prerendered $10.000 débito list would sit under
        // inputs it does not match, so replace it with a visible error.
        console.error('No se pudieron leer las comisiones:', error);
        list.innerHTML = '<li class="result-empty">No pudimos cargar las comisiones. Recargá la página para calcular.</li>';
        form.querySelectorAll('input').forEach((input) => { input.disabled = true; });
        return;
    }

    flagStaleProviders();
    trackEntityViews();
    // The prerendered list already matches the defaults; redraw only if the
    // browser restored other values (back button, autofill).
    const s = state();
    if (s.error || s.amount !== DEFAULT_AMOUNT || s.type !== 'debito' || !s.iva) render();
})();
