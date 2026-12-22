// /mercado-pago/: pick a province, see its amounts. The page is prerendered for the
// province of Buenos Aires (what a visitor without JavaScript reads). The numbers for
// every province sit in #provincias-mp (scripts/pages/mercado-pago.js builds them with
// the same renderers as the page), so this script only swaps text and never computes a fee.
(function () {
    const select = document.getElementById('tu-provincia');
    const dataEl = document.getElementById('provincias-mp');
    if (!select || !dataEl) return;

    let data;
    try {
        data = JSON.parse(dataEl.textContent);
    } catch (error) {
        // Without the data the select stays disabled and the page keeps its Buenos Aires amounts.
        console.error('No se pudieron leer las comisiones por provincia:', error);
        return;
    }

    const lead = document.querySelector('.topic-lead');
    const table = document.querySelector('.topic-table .fee-table');
    const status = document.getElementById('provincia-estado');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const keepEls = lead ? lead.querySelectorAll('.g-keep strong') : [];
    const waitEls = lead ? lead.querySelectorAll('.topic-lead-wait') : [];
    const cellEls = table ? table.querySelectorAll('tbody td.num') : [];

    function flash(node) {
        if (!node || !node.animate || reduceMotion.matches) return;
        node.animate(
            [{ backgroundColor: 'var(--color-keep-tint)' }, { backgroundColor: 'transparent' }],
            { duration: 1600, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
        );
    }

    function show(province, announce) {
        const entry = data.provinces[province];
        if (!entry || entry.keep.length !== keepEls.length || entry.cells.length !== cellEls.length
            || (entry.wait && entry.wait.length !== waitEls.length)) return;
        entry.keep.forEach((text, i) => { keepEls[i].textContent = text; });
        if (entry.wait) entry.wait.forEach((text, i) => { waitEls[i].textContent = text; });
        // The cells are the page's own markup for a commission, built in Node.
        entry.cells.forEach((html, i) => { cellEls[i].innerHTML = html; });
        document.querySelectorAll('.topic-drawer tr[data-province]').forEach((row) => {
            if (row.dataset.province === province) row.setAttribute('aria-current', 'true');
            else row.removeAttribute('aria-current');
        });
        if (!announce) return;
        flash(lead && lead.querySelector('.g-keep'));
        flash(table);
        if (status) {
            status.textContent = `Comisiones de Mercado Pago para ${entry.label}. Si vendés con crédito y cobrás en el momento, te quedan ${entry.keep[0]}; a los 10 días, ${entry.keep[1]}.`;
        }
    }

    const memory = window.provinceMemory;
    select.disabled = false;
    select.addEventListener('change', () => {
        show(select.value, true);
        if (memory) memory.set(select.value);
    });
    // The browser may restore the select (back button): that wins. Otherwise use the
    // province the reader picked on the home page or on an earlier visit.
    const saved = memory && memory.get();
    if (select.value === data.default && saved && data.provinces[saved]) select.value = saved;
    show(select.value, false);
})();
