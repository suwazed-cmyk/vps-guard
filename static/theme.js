// Terapkan tema sebelum halaman dirender (mencegah kedip putih di mode gelap)
(function () {
  var t = null;
  try { t = localStorage.getItem('vg.theme'); } catch (e) {}
  if (!t) t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
