// Calculator behaviour. The results for $100.000 débito and the fee data
// (#datos) are already in the HTML (scripts/prerender.js); this re-renders the
// results when the inputs change, flags providers whose rates could not be
// verified recently (on their result row and their table row), and sends the
// GA4 events.
(function () {
    const {
        resultsHtml, asideText, validateAmount, formatAmountInput, amountEditFlags,
        winnerText, mercadoPagoProvinceAnnounce, resultsTitle, resultsHeading, answerHtml,
        chartBarsHtml, chartCaptionHtml, chartSpreadHtml, provinceLabel, withProvince, DEFAULT_AMOUNT, DEFAULT_PROVINCE, AMOUNT_ERRORS
    } = window.fees;
    const { isStale, staleWarning, markStale, verificationSummary, verifiedStripHtml, formatDate } = window.verificationDate;

    const form = document.getElementById('calculadora');
    const amountInput = document.getElementById('monto');
    const ivaInput = document.getElementById('iva');
    const list = document.getElementById('resultados');
    const aside = document.getElementById('resultados-aparte');
    const amountError = document.getElementById('monto-error');
    const status = document.getElementById('resultados-estado');
    const title = document.getElementById('resultados-titulo');
    const heading = document.getElementById('comparacion-titulo');
    const resultsPanel = list.closest('.results');
    // The hero: the best case in the calculator card and the bar chart.
    const answer = document.getElementById('respuesta');
    const chart = document.getElementById('grafico');
    const chartCaption = document.getElementById('grafico-titulo');
    const chartBars = document.getElementById('grafico-barras');
    const chartSpread = document.getElementById('grafico-diferencia');
    const currentProvince = document.getElementById('provincia-actual');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Same values as --ease-* and --duration-* in input.css (motion.test.js):
    // element.animate() does not read var() in its options.
    const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
    const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
    const DURATION_STATE = 150;
    const DURATION_MOVE = 250;
    const DURATION_ANSWER = 180;
    const DURATION_ROWS = 240;
    const amountFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
    const centsFmt = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // entities with unverified set for providers past the 14-day check on
    // the day of this visit (verificationDate.markStale).
    let entities = null;
    let trackTimer = null;
    let announceTimer = null;
    // Mercado Pago's rates depend on the seller's province. The picker is a
    // select inside the Mercado Pago result row, so every redraw rebuilds it;
    // the choice lives here. The prerendered select is disabled (it does
    // nothing without JavaScript) and is enabled once the data is read.
    let province = DEFAULT_PROVINCE;
    let provinceTable = null;
    let lastAnnouncedProvince = DEFAULT_PROVINCE;
    let lastDrawnProvince = DEFAULT_PROVINCE;
    let lastDrawnType = 'debito';
    let lastDrawnOrder = 'costo';
    let lastAmountValue = amountInput.value;
    // The last amount that stayed in the field for a moment. A dimmed list
    // shows this one, not a keystroke on the way to an error ("1.000.000.00").
    let settledAmount = DEFAULT_AMOUNT;

    function state() {
        const { amount, error } = validateAmount(amountInput.value);
        const medio = form.querySelector('input[name="medio"]:checked').value;
        const cuotas = form.querySelector('input[name="cuotas"]:checked').value;
        return {
            amount,
            error,
            type: medio === 'credito' && cuotas !== '1' ? `credito-${cuotas}` : medio,
            iva: ivaInput.checked,
            province
        };
    }

    function provinceSelect() {
        return list.querySelector('#tu-provincia');
    }

    // The comparison table's Mercado Pago row follows the province picker:
    // same cell markup and caveat as the prerendered default row.
    function syncProvinceTable(value) {
        if (!provinceTable) return;
        const entry = provinceTable.provinces && provinceTable.provinces[value];
        if (!entry) return;
        const row = document.querySelector('#todas tr[data-entity="mercadopago"]');
        if (!row) return;
        const cells = row.querySelectorAll('td[role="cell"]');
        if (cells.length !== entry.cells.length) return;
        entry.cells.forEach((html, i) => { cells[i].innerHTML = html; });
        const note = row.querySelector('.u-sub-province');
        if (note) note.innerHTML = entry.caveat;
    }

    // entities as ranked for the chosen province.
    function view(s) {
        return withProvince(entities, s.province);
    }

    // cue: true for a payment type, cuotas or IVA change, which happens a few
    // times per visit. Typing re-renders on every keystroke, so it never animates.
    function render(cue) {
        if (!entities) return;
        const s = state();
        draw(s, cue);
        announce(s);
        clearTimeout(trackTimer);
        trackTimer = setTimeout(() => {
            track('simulator_use');
        }, 800);
    }

    // The visible part of render: field error, results, title, aside.
    function draw(s, cue) {
        const shown = view(s);
        showAmountError(s.error);
        const orden = form.querySelector('input[name="orden"]:checked');
        const order = orden ? orden.value : 'costo';
        const reordered = s.type !== lastDrawnType || order !== lastDrawnOrder;
        const move = cue === true && !reduceMotion.matches && !s.error && Boolean(s.amount);
        // Measured before the redraw: what is on screen now, mid-animation or not.
        const leaving = dropGhosts();
        const barsBefore = move ? measureBars() : null;
        const answerBefore = move ? measureAnswer() : null;
        const rowsBefore = move ? measureRows() : null;
        drawHero(s, shown);
        if (heading) heading.textContent = resultsHeading(shown, s.type);
        // An empty or invalid amount dims the last results instead of
        // collapsing the list, so one Backspace does not move the page.
        const waiting = Boolean(s.error || !s.amount);
        // Redrawing the list rebuilds the province select: if the keyboard
        // was on it (arrow keys change a closed select one option at a time),
        // put the focus back on the new one.
        const keepFocus = Boolean(document.activeElement && document.activeElement.id === 'tu-provincia');
        if (waiting && list.querySelector('.result-row')) {
            list.innerHTML = resultsHtml(shown, s.type, settledAmount, s.iva, null);
            list.dataset.stale = '';
            list.setAttribute('aria-hidden', 'true');
            list.setAttribute('inert', '');
            title.textContent = s.error
                ? 'Corregí el monto para ver cuánto te queda'
                : 'Ingresá el monto para ver cuánto te queda';
        } else {
            delete list.dataset.stale;
            list.removeAttribute('aria-hidden');
            list.removeAttribute('inert');
            list.innerHTML = resultsHtml(shown, s.type, s.amount, s.iva, s.error);
            title.textContent = resultsTitle(s.type, s.amount, s.iva);
            if (resultsPanel) resultsPanel.dataset.order = order;
            // Rows still travelling carry on from where they are, whatever
            // changed: a redraw would otherwise snap them into place.
            // Phones fade the whole list instead: rows crossing each other are hard to read there.
            const flip = move && !window.matchMedia('(max-width: 640px)').matches
                && (reordered || [...rowsBefore.values()].some((row) => row.moving));
            if (flip) moveRows(rowsBefore, leaving);
            else if (cue === true && !reduceMotion.matches) cueChange();
            if (cue === true && s.province !== lastDrawnProvince) flashMercadoPagoRow();
        }
        if (move) {
            moveBars(barsBefore);
            moveAnswer(answerBefore);
        }
        lastDrawnProvince = s.province;
        lastDrawnType = s.type;
        lastDrawnOrder = order;
        if (keepFocus) {
            const select = provinceSelect();
            if (select) select.focus({ preventScroll: true });
        }
        // aria-live: write only on change, or each keystroke re-announces it.
        const asideNow = asideText(shown, s.type);
        if (aside && aside.textContent !== asideNow) {
            aside.textContent = asideNow;
            aside.hidden = !asideNow;
        }
    }

    // The best case and the bars. An empty or invalid amount dims the last
    // ones, as the list does.
    function drawHero(s, shown) {
        const waiting = Boolean(s.error || !s.amount);
        const amount = waiting ? settledAmount : s.amount;
        if (answer) answer.innerHTML = answerHtml(shown, s.type, amount, s.iva);
        if (chartCaption) chartCaption.innerHTML = chartCaptionHtml(s.type, amount, s.iva);
        if (chartBars) chartBars.innerHTML = chartBarsHtml(shown, s.type, amount, s.iva);
        if (chartSpread) chartSpread.innerHTML = chartSpreadHtml(shown, s.type, amount, s.iva);
        if (currentProvince) currentProvince.textContent = provinceLabel(s.province);
        for (const el of [answer, chart]) {
            if (!el) continue;
            if (waiting) {
                el.dataset.stale = '';
                el.setAttribute('aria-hidden', 'true');
            } else {
                delete el.dataset.stale;
                el.removeAttribute('aria-hidden');
            }
        }
    }

    // The province changes one row, so that row blinks once: the number that
    // moved is the one the eye goes to. The tint is an overlay behind the table,
    // so only opacity animates.
    function flashMercadoPagoRow() {
        const row = list.querySelector('.result-row[data-entity="mercadopago"]');
        if (!row || !resultsPanel || reduceMotion.matches || typeof resultsPanel.animate !== 'function') return;
        const panel = resultsPanel.getBoundingClientRect();
        const box = row.getBoundingClientRect();
        resultsPanel.querySelectorAll('.rank-flash').forEach((el) => el.remove());
        const flash = document.createElement('div');
        flash.className = 'rank-flash';
        flash.setAttribute('aria-hidden', 'true');
        flash.style.top = `${box.top - panel.top}px`;
        flash.style.left = `${box.left - panel.left}px`;
        flash.style.width = `${box.width}px`;
        flash.style.height = `${box.height}px`;
        resultsPanel.appendChild(flash);
        const animation = flash.animate(
            [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }],
            { duration: 300, easing: EASE_OUT }
        );
        animation.onfinish = animation.oncancel = () => flash.remove();
    }

    function cueChange() {
        if (!list.animate) return;
        const shown = shownOpacity(list);
        list.animate([{ opacity: shown < 1 ? shown : 0.5 }, { opacity: 1 }], { duration: DURATION_STATE, easing: EASE_OUT });
    }

    // ---------- Motion (issue 194) ----------
    // Every redraw replaces the markup, so each effect measures the old
    // element and animates the new one from there.

    // Elements under root matching selector, keyed by a data attribute. top
    // and left are relative to root, so a page that shifts is not a move.
    function measure(root, selector, key) {
        const found = new Map();
        const elements = root ? root.querySelectorAll(selector) : [];
        if (!elements.length) return found;
        const origin = root.getBoundingClientRect();
        for (const el of elements) {
            const box = el.getBoundingClientRect();
            found.set(el.dataset[key], { el, top: box.top - origin.top, left: box.left - origin.left, width: box.width });
        }
        return found;
    }

    // The opacity on screen: below 1 only while a fade is running.
    function shownOpacity(el) {
        return el.getAnimations && el.getAnimations().length ? Number(window.getComputedStyle(el).opacity) : 1;
    }

    function slide(el, dy, duration) {
        if (Math.abs(dy) < 0.5) return null;
        return el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration, easing: EASE_IN_OUT });
    }

    // Names a row's slide or fade, to tell it from the hover tint and the
    // province highlight.
    function tagRowMotion(animation) {
        if (animation) animation.id = 'row-motion';
    }

    // Classes that hold only while the animation runs (see input.css).
    function classWhile(el, animation, ...names) {
        el.classList.add(...names);
        animation.onfinish = animation.oncancel = () => el.classList.remove(...names);
    }

    function fade(el, from, to) {
        return el.animate([{ opacity: from }, { opacity: to }], { duration: DURATION_STATE, easing: EASE_OUT });
    }

    function barWidth(row) {
        const bar = row.querySelector('.bar');
        return bar ? bar.getBoundingClientRect().width : 0;
    }

    function measureBars() {
        const rows = measure(chartBars, '[data-bar]', 'bar');
        for (const row of rows.values()) row.bar = barWidth(row.el);
        return rows;
    }

    // Only the bar scales (from its left edge, see input.css): the labels do not.
    function moveBars(before) {
        for (const [id, row] of measure(chartBars, '[data-bar]', 'bar')) {
            const old = before.get(id);
            if (!old) continue;
            slide(row.el, old.top - row.top, DURATION_MOVE);
            const width = barWidth(row.el);
            if (!width || Math.abs(width - old.bar) < 0.5) continue;
            row.el.querySelector('.bar').animate(
                [{ transform: `scaleX(${old.bar / width})` }, { transform: 'scaleX(1)' }],
                { duration: DURATION_MOVE, easing: EASE_OUT }
            );
        }
    }

    // The amount and the provider line of the best case.
    function answerParts() {
        const figure = answer && answer.querySelector('.answer-figure');
        return figure ? [figure, answer.querySelector('.answer-who')] : null;
    }

    function figureValue(figure) {
        return Number(figure.textContent.replace(/[^\d,]/g, '').replace(',', '.'));
    }

    function measureAnswer() {
        const parts = answerParts();
        if (!parts) return null;
        const [figure, who] = parts;
        const running = figure.getAnimations && figure.getAnimations().length;
        const style = running ? window.getComputedStyle(figure) : null;
        return {
            text: figure.textContent + who.textContent,
            value: figureValue(figure),
            from: style ? { opacity: style.opacity, transform: style.transform } : null
        };
    }

    // The new figure is already written. It rises into place when the amount
    // goes up and drops when it goes down.
    function moveAnswer(before) {
        const parts = answerParts();
        if (!before || !parts) return;
        const [figure, who] = parts;
        if (!before.from && before.text === figure.textContent + who.textContent) return;
        const offset = figureValue(figure) < before.value ? -4 : 4;
        const from = before.from || { opacity: 0.6, transform: `translateY(${offset}px)` };
        for (const el of parts) {
            el.animate([from, { opacity: 1, transform: 'translateY(0)' }], { duration: DURATION_ANSWER, easing: EASE_OUT });
        }
    }

    function measureRows() {
        const rows = measure(list, '.result-row', 'entity');
        for (const row of rows.values()) {
            row.opacity = shownOpacity(row.el);
            row.moving = Boolean(row.el.getAnimations) && row.el.getAnimations().some((a) => a.id === 'row-motion');
            row.cells = Array.from(row.el.children, (cell) => cell.getBoundingClientRect().width);
        }
        return rows;
    }

    // Sort or payment type: rows travel to their new place, and a provider
    // that appears or drops out fades.
    function moveRows(before, leaving) {
        // Coming from the empty state there is nothing to move from.
        if (!before.size) return;
        const after = measure(list, '.result-row', 'entity');
        for (const [id, row] of after) {
            const old = before.get(id);
            const dy = old ? old.top - row.top : 0;
            const sliding = slide(row.el, dy, DURATION_ROWS);
            if (sliding) {
                tagRowMotion(sliding);
                // dy > 0: the row starts below its place and travels up, over the others.
                classWhile(row.el, sliding, ...(dy > 0 ? ['is-moving', 'is-rising'] : ['is-moving']));
            }
            const opacity = old ? old.opacity : (leaving.get(id) || 0);
            if (opacity < 1) {
                const fading = fade(row.el, opacity, 1);
                tagRowMotion(fading);
                // A row fading in is see-through, so sliding rows pass over it.
                if (!sliding) classWhile(row.el, fading, 'is-entering');
            }
        }
        for (const [id, old] of before) {
            if (!after.has(id)) fadeOutRow(old);
        }
    }

    // The redraw removed the row, so a copy fades where it was. It sits in a
    // table of its own, outside #resultados, hidden from screen readers.
    function fadeOutRow(old) {
        if (!resultsPanel) return;
        const ghost = document.createElement('div');
        ghost.className = 'rank-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        ghost.dataset.entity = old.el.dataset.entity;
        const table = document.createElement('table');
        table.className = 'rank';
        const body = document.createElement('tbody');
        const row = old.el.cloneNode(true);
        row.classList.remove('is-moving', 'is-rising', 'is-entering');
        row.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
        Array.from(row.children).forEach((cell, i) => cell.style.setProperty('width', `${old.cells[i]}px`));
        body.appendChild(row);
        table.appendChild(body);
        ghost.appendChild(table);
        const panel = resultsPanel.getBoundingClientRect();
        const origin = list.getBoundingClientRect();
        ghost.style.setProperty('top', `${origin.top - panel.top + old.top}px`);
        ghost.style.setProperty('left', `${origin.left - panel.left + old.left}px`);
        ghost.style.setProperty('width', `${old.width}px`);
        resultsPanel.appendChild(ghost);
        fade(ghost, old.opacity, 0).onfinish = () => ghost.remove();
    }

    // Removes rows still fading out and returns how visible each one was.
    function dropGhosts() {
        const opacity = new Map();
        const ghosts = resultsPanel && resultsPanel.querySelectorAll ? resultsPanel.querySelectorAll('.rank-ghost') : [];
        for (const ghost of ghosts) {
            opacity.set(ghost.dataset.entity, shownOpacity(ghost));
            ghost.remove();
        }
        return opacity;
    }

    // On phones the best case sits under the amount, behind the keyboard.
    // Enter ("Listo") closes the keyboard and brings it into view.
    function showResults() {
        if (!answer || window.matchMedia('(min-width: 768px)').matches) return;
        amountInput.blur();
        answer.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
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
            if (!s.error && s.amount) settledAmount = s.amount;
            if (s.error) {
                status.textContent = AMOUNT_ERRORS[s.error];
                return;
            }
            let msg = winnerText(view(s), s.type, s.amount, s.iva) || 'Ingresá el monto de la venta.';
            if (s.province !== lastAnnouncedProvince) {
                const mpMsg = mercadoPagoProvinceAnnounce(view(s), s.type, s.amount, s.iva, s.province);
                if (mpMsg) msg = `${msg} ${mpMsg}`;
                lastAnnouncedProvince = s.province;
            }
            status.textContent = msg;
        }, 500);
    }

    function focusProvinceSelect() {
        const select = provinceSelect();
        if (!select || select.disabled) return;
        select.focus({ preventScroll: false });
    }

    function onProvinceHash() {
        if (window.location.hash === '#tu-provincia') focusProvinceSelect();
    }

    // Groups thousands while typing and keeps the caret next to the same digit.
    // A typed dot is a thousands dot; only a comma starts the centavos.
    function formatWhileTyping(event) {
        const flags = amountEditFlags(event.inputType, event.data, lastAmountValue);
        const caret = amountInput.selectionStart ?? amountInput.value.length;
        const next = formatAmountInput(amountInput.value, caret, flags);
        if (next && next.value !== amountInput.value) {
            amountInput.value = next.value;
            amountInput.setSelectionRange(next.caret, next.caret);
        } else if (next && caret !== next.caret) {
            amountInput.setSelectionRange(next.caret, next.caret);
        }
        lastAmountValue = amountInput.value;
        render();
    }

    // On blur, show a valid amount in its final form: "1.000.0" -> "10.000",
    // "1.500,5" -> "1.500,50" (centavos always with two digits).
    // An invalid or too large value stays as typed, next to its error.
    function formatAmountField() {
        const { amount, error } = validateAmount(amountInput.value);
        if (error) return;
        if (amount) settledAmount = amount;
        amountInput.value = !amount ? '' : (Number.isInteger(amount) ? amountFmt : centsFmt).format(amount);
        lastAmountValue = amountInput.value;
    }

    // The prerender marks providers stale as of the newest verification in
    // data.json. A visit days later can find more of them past the check:
    // add the card warning and, if a result row disagrees, redraw the list
    // (draw only, so a page view is not counted as a calculator use).
    // Date in the sources strip: oldest lastUpdated, plus the stale count
    // (spec §2). Same markup as the prerender.
    function syncVerifiedStrip() {
        const timeEl = document.getElementById('globalLastUpdated');
        if (!timeEl || !entities) return;
        syncVerifiedDates();
        const { datetime } = verificationSummary(entities);
        const staleCount = entities.filter((e) => isStale(e.lastUpdated)).length;
        if (datetime) timeEl.setAttribute('datetime', datetime);
        else timeEl.removeAttribute('datetime');
        timeEl.innerHTML = verifiedStripHtml(datetime, staleCount);
    }

    // The dates under the table and in the footer follow the strip's.
    function syncVerifiedDates() {
        const summary = verificationSummary(entities);
        const when = summary.datetime ? formatDate(summary.datetime) : null;
        if (!when) return;
        document.querySelectorAll('time.verified-date').forEach((el) => {
            el.setAttribute('datetime', summary.datetime);
            el.textContent = when;
        });
    }

    function flagStaleProviders() {
        const rowsDisagree = [...list.querySelectorAll('.result-row[data-entity]')].some((row) => {
            const entity = entities.find((e) => e.id === row.dataset.entity);
            return entity && Boolean(entity.unverified) !== row.classList.contains('is-unverified');
        });
        if (rowsDisagree) draw(state());
        syncVerifiedStrip();
        for (const entity of entities) {
            if (!isStale(entity.lastUpdated)) continue;
            const row = document.querySelector(`#todas tr[data-entity="${entity.id}"]`);
            const head = row && row.querySelector('th');
            if (!head || head.querySelector('.provider-stale')) continue;
            const warning = document.createElement('span');
            warning.className = 'u-sub provider-stale';
            warning.textContent = staleWarning(entity.lastUpdated);
            head.appendChild(warning);
        }
    }

    amountInput.addEventListener('input', formatWhileTyping);
    amountInput.addEventListener('blur', formatAmountField);
    // Runs before the form's own listener below, so render() reads the new province.
    list.addEventListener('change', (event) => {
        if (event.target && event.target.id === 'tu-provincia') {
            province = event.target.value;
            syncProvinceTable(province);
            if (window.provinceMemory) window.provinceMemory.set(province);
        }
    });
    form.addEventListener('change', (event) => render(event.target !== amountInput));
    amountInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') showResults();
    });
    amountInput.addEventListener('focus', () => amountInput.select());

    // entity_view fires once per provider when at least half of its row in
    // the comparison table has been on screen.
    function trackEntityViews() {
        if (!('IntersectionObserver' in window)) return;
        const seen = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                track('entity_view', { entity_id: entry.target.dataset.entity });
                seen.unobserve(entry.target);
            }
        }, { threshold: 0.5 });
        document.querySelectorAll('#todas tr[data-entity]').forEach((row) => seen.observe(row));
    }

    function track(name, params) {
        if (typeof gtag !== 'function') return;
        if (params === undefined) gtag('event', name);
        else gtag('event', name, params);
    }

    document.querySelectorAll('a[target="_blank"]').forEach((link) => {
        link.addEventListener('click', () => {
            const provider = link.closest('[data-entity]');
            track('outbound_click', { url: link.href, entity: provider ? provider.dataset.entity : 'unknown' });
        });
    });

    try {
        entities = markStale(JSON.parse(document.getElementById('datos').textContent));
    } catch (error) {
        // Without data the prerendered $100.000 débito numbers would sit by
        // inputs they do not match, so replace them with a visible error.
        console.error('No se pudieron leer las comisiones:', error);
        list.innerHTML = '<tr role="row"><td role="cell" class="result-empty" colspan="6">No pudimos cargar las comisiones. Recargá la página para calcular.</td></tr>';
        if (answer) answer.innerHTML = '<p class="answer-label">No pudimos cargar las comisiones. Recargá la página para calcular.</p>';
        if (chart) chart.hidden = true;
        title.textContent = 'No pudimos cargar las comisiones';
        form.querySelectorAll('input').forEach((input) => { input.disabled = true; });
        return;
    }
    const tableDataEl = document.getElementById('provincias-tabla');
    if (tableDataEl) {
        try {
            provinceTable = JSON.parse(tableDataEl.textContent);
        } catch (error) {
            // Without the data the comparison table keeps its Buenos Aires rates.
            console.error('No se pudieron leer las comisiones por provincia de la tabla:', error);
        }
    }
    const firstSelect = provinceSelect();
    if (firstSelect) {
        firstSelect.disabled = false;
        // The browser may have restored a province (back button, autofill).
        // A province the browser restored wins; otherwise use the one remembered from
        // an earlier visit or from /mercado-pago/.
        const saved = window.provinceMemory && window.provinceMemory.get();
        if ((!firstSelect.value || firstSelect.value === DEFAULT_PROVINCE) && saved
            && Array.from(firstSelect.options || []).some((o) => o.value === saved)) {
            firstSelect.value = saved;
        }
        province = firstSelect.value || DEFAULT_PROVINCE;
        lastAnnouncedProvince = province;
        lastDrawnProvince = province;
        syncProvinceTable(province);
        window.addEventListener('hashchange', onProvinceHash);
        onProvinceHash();
    }

    flagStaleProviders();
    trackEntityViews();
    // The prerendered list already matches the defaults; redraw only if the
    // browser restored other values (back button, autofill).
    const s = state();
    if (s.error || s.amount !== DEFAULT_AMOUNT || s.type !== 'debito' || !s.iva || s.province !== DEFAULT_PROVINCE) render();
    else if (resultsPanel) resultsPanel.dataset.order = 'costo';
})();
