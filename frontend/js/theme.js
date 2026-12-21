// Applies the saved theme before the page paints.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('bb-theme'); } catch (e) { /* storage blocked */ }
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
})();
