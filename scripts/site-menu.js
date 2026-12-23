// Optional enhancement: close an open header menu on Escape or an outside click.
// The menus are native <details>, so they work without this file.
(function () {
    var menus = document.querySelectorAll('.site-header details');
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        for (var i = 0; i < menus.length; i++) {
            if (menus[i].open) {
                menus[i].querySelector('summary').focus();
                menus[i].removeAttribute('open');
            }
        }
    });
    document.addEventListener('click', function (e) {
        var inside = e.target.closest ? e.target.closest('.site-header details') : null;
        for (var i = 0; i < menus.length; i++) {
            if (menus[i] !== inside) menus[i].removeAttribute('open');
        }
    });
})();
