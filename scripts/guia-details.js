// Opens the closed <details> that holds a footnote or section target, for browsers that do not reveal it on their own.
(function () {
  function reveal() {
    var id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* malformed escape: use the raw hash */ }
    var el = id && document.getElementById(id);
    if (!el) return;
    var opened = false;
    for (var d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
      if (!d.open) { d.open = true; opened = true; }
    }
    if (opened) el.scrollIntoView();
  }
  window.addEventListener('hashchange', reveal);
  reveal();
})();
