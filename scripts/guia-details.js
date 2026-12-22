// Opens every closed ancestor <details> of a hash target, so footnote, section and deep links
// land inside drawers. Chrome opens some drawers on its own; Firefox and Safari may not.
(function () {
  function openAncestors(el) {
    while (el) {
      if (el.tagName === 'DETAILS' && !el.open) el.open = true;
      el = el.parentElement;
    }
  }
  function openForId(id) {
    if (!id) return;
    var el = document.getElementById(id);
    if (el) openAncestors(el);
  }
  function openForHash(hash) {
    var raw = hash && hash.charAt(0) === '#' ? hash.slice(1) : hash;
    if (!raw) return;
    var id = raw;
    try { id = decodeURIComponent(raw); } catch {}
    openForId(id);
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    openForHash(a.hash || a.getAttribute('href'));
  });
  window.addEventListener('hashchange', function () { openForHash(location.hash); });
  openForHash(location.hash);
})();
