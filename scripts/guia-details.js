// Opens the Fuentes drawer before a footnote link jumps into it. Chrome opens it on its own; Firefox and Safari may not.
(function () {
  var notas = document.getElementById('notas');
  if (!notas) return;
  function open(id) { var el = id && document.getElementById(id); if (el && notas.contains(el)) notas.open = true; }
  document.addEventListener('click', function (e) { var a = e.target.closest('a[href^="#fn-"]'); if (a) open(a.hash.slice(1)); });
  try { open(decodeURIComponent(location.hash.slice(1))); } catch {}
})();