// Calculator behaviour. The results for $10.000 débito and the fee data
// (#datos) are already in the HTML (scripts/prerender.js); this re-renders the
// results when the inputs change, flags providers whose rates could not be
// verified recently, and sends the GA4 events.
(function () {
    const { resultsHtml, asideText, parseAmount, options, calculate, money, DEFAULT_AMOUNT } = window.fees;
    const { isStale, staleWarning } = window.verificationDate;

    const form = document.getElementById('calculadora');
    const amountInput = document.getElementById('monto');
    const ivaInput = document.getElementById('iva');
    const list = document.getElementById('resultados');
    const aside = document.getElementById('resultados-aparte');
    const announcer = document.getElementById('resultados-anuncio');
    const amountFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

    let entities = null;
    let trackTimer = null;
    let announceTimer = null;

    // The list is not a live region: a screen reader would re-read every row
    // on each keystroke. Once typing stops, announce only the cheapest option.
    const ANNOUNCE_DELAY_MS = 700;

    function winnerText(s) {
        if (!s.amount) return '';
        const rows = options(entities, s.type);
        if (!rows.length) return '';
        const top = rows[0];
        const tied = rows.filter((o) => o.min === top.min && o.max === top.max);
        const names = tied.map((o) => (o.product ? `${o.name} (${o.product})` : o.name));
        const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0];
        const r = calculate(top, s.amount, s.iva);
        const keep = r.isRange ? `entre ${money(r.keepMin)} y ${money(r.keepMax)}` : money(r.keepMax);
        const label = top.isMaximum ? 'te quedan como mínimo' : 'te quedan';
        return `Menor costo: ${who}, ${label} ${keep}.`;
    }

    function announce(s) {
        clearTimeout(announceTimer);
        announceTimer = setTimeout(() => {
            const text = winnerText(s);
            if (announcer && announcer.textContent !== text) announcer.textContent = text;
        }, ANNOUNCE_DELAY_MS);
    }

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
        // aria-live: write only on change, or each keystroke re-announces it.
        const asideNow = asideText(entities, s.type);
        if (aside && aside.textContent !== asideNow) {
            aside.textContent = asideNow;
            aside.hidden = !asideNow;
        }
        announce(s);
        clearTimeout(trackTimer);
        trackTimer = setTimeout(() => {
            // entity = the cheapest provider for these inputs, as the old
            // simulator's entity field was the provider picked.
            const top = options(entities, s.type)[0];
            track('simulator_use', { payment_type: s.type, amount: s.amount, entity: top ? top.entityId : '' });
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
