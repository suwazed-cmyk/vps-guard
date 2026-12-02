// Dijalankan di <head> sebelum halaman dirender (bagian sistem desain gk-ui):
// 1) tema terang/gelap tanpa kedip putih
// 2) tampilan desktop 1280 px di layar apa pun: bila jendela lebih sempit, seluruh halaman
//    diperkecil pas selebar layar (tanpa scroll ke samping). HP memakai meta viewport width=1280.
(function () {
  var t = null;
  try { t = localStorage.getItem('vg.theme'); } catch (e) {}
  if (!t) t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);

  var W = 1280;
  function fit() {
    var w = document.documentElement.clientWidth || window.innerWidth;
    var z = w < W ? w / W : 1;
    document.documentElement.style.zoom = z === 1 ? '' : String(z);
    document.documentElement.style.setProperty('--gk-zoom', String(z));
  }
  fit();
  window.addEventListener('resize', fit);
  // hitung ulang setelah isi tampil (scrollbar vertikal mengurangi lebar yang tersedia)
  document.addEventListener('DOMContentLoaded', fit);
  window.addEventListener('load', fit);
  if (window.ResizeObserver) {
    var last = 0;
    new ResizeObserver(function () {
      var w = document.documentElement.clientWidth;
      if (w !== last) { last = w; fit(); }
    }).observe(document.documentElement);
  }
})();
