// Makes wide FAQ tables keyboard-scrollable only when they overflow their wrapper.
(function () {
    function apply() {
        document.querySelectorAll('.faq-table-scroll').forEach((el) => {
            if (el.scrollWidth > el.clientWidth + 1) el.tabIndex = 0;
            else el.removeAttribute('tabindex');
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
    else apply();
    window.addEventListener('resize', apply);
})();