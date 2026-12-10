// Calculator behaviour. The results for $10.000 débito and the fee data
// (#datos) are already in the HTML (scripts/prerender.js); this re-renders the
// results when the inputs change, flags providers whose rates could not be
// verified recently, and sends the GA4 events.
(function () {
    const { resultsHtml, asideText, readAmount, amountError, formatTyping, options, DEFAULT_AMOUNT } = window.fees;
    const { isStale, staleWarning } = window.verificationDate;

    const form = document.getElementById('calculadora');
    const amountInput = document.getElementById('monto');
    const amountErrorText = document.getElementById('monto-error');
    const ivaInput = document.getElementById('iva');
    const list = document.getElementById('resultados');
    const aside = document.getElementById('resultados-aparte');
    const amountFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

    let entities = null;
    let trackTimer = null;

    function state() {
        const { value, error } = readAmount(amountInput.value);
        return {
            amount: value,
            error,
            type: form.querySelector('input[name="medio"]:checked').value,
            iva: ivaInput.checked
        };
    }

    function render() {
        if (!entities) return;
        const s = state();
        showAmountError(s.error);
        list.innerHTML = resultsHtml(entities, s.type, s.amount, s.iva);
        // aria-live: write only on change, or each keystroke re-announces it.
        const asideNow = asideText(entities, s.type);
        if (aside && aside.textContent !== asideNow) {
            aside.textContent = asideNow;
            aside.hidden = !asideNow;
        }
        clearTimeout(trackTimer);
        if (s.error) return;
        trackTimer = setTimeout(() => {
            // entity = the cheapest provider for these inputs, as the old
            // simulator's entity field was the provider picked.
            const top = options(entities, s.type)[0];
            track('simulator_use', { payment_type: s.type, amount: s.amount, entity: top ? top.entityId : '' });
        }, 800);
    }

    // "-500" or "1e6" used to be read as 500 or 16 (issue 71). Now the
    // field says what is wrong and no result is shown.
    function showAmountError(error) {
        const message = amountError(error);
        if (amountErrorText.textContent !== message) amountErrorText.textContent = message;
        amountErrorText.hidden = !message;
        if (message) amountInput.setAttribute('aria-invalid', 'true');
        else amountInput.removeAttribute('aria-invalid');
    }

    function groupWhileTyping(event) {
        if (event.isComposing) return;
        const strict = (event.inputType || '').startsWith('delete');
        const { text, caret } = formatTyping(amountInput.value, amountInput.selectionStart, strict);
        if (text === amountInput.value) return;
        amountInput.value = text;
        if (document.activeElement === amountInput) amountInput.setSelectionRange(caret, caret);
    }

    // Backspace right after a thousands dot deletes the digit before it;
    // otherwise the dot would come straight back and the key would do nothing.
    function skipThousandsDot(event) {
        const { selectionStart: at, selectionEnd: end, value } = amountInput;
        if (at !== end || !/^\d{1,3}(\.\d{3})+(,\d*)?$/.test(value)) return;
        if (event.inputType === 'deleteContentBackward' && value[at - 1] === '.') {
            amountInput.setSelectionRange(at - 1, at - 1);
        } else if (event.inputType === 'deleteContentForward' && value[at] === '.') {
            amountInput.setSelectionRange(at + 1, at + 1);
        }
    }

    function formatAmountField() {
        const { value, error } = readAmount(amountInput.value);
        if (error) return;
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

    amountInput.addEventListener('beforeinput', skipThousandsDot);
    amountInput.addEventListener('input', (event) => {
        groupWhileTyping(event);
        render();
    });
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
    if (s.amount !== DEFAULT_AMOUNT || s.type !== 'debito' || !s.iva) render();
})();
