// Halaman login: pilihan bahasa English / Bahasa Indonesia (bawaan English).
// Kunci localStorage sama dengan dasbor (vg.lang), jadi pilihan terbawa setelah login.
// Dimuat di <head> agar bahasa sudah benar sebelum halaman tampil (CSP: tanpa skrip inline).
(function () {
  var KEY = 'vg.lang';
  var TITLE = { en: 'Sign in — VPS Guard', id: 'Masuk — VPS Guard' };
  var lang = 'en';
  try { if (localStorage.getItem(KEY) === 'id') lang = 'id'; } catch (e) { /* abaikan */ }

  function apply(l) {
    lang = l === 'id' ? 'id' : 'en';
    document.documentElement.lang = lang;
    document.title = TITLE[lang];
    var sel = document.getElementById('langSel');
    if (sel) sel.value = lang;
  }
  apply(lang);

  document.addEventListener('DOMContentLoaded', function () {
    var sel = document.getElementById('langSel');
    apply(lang);
    sel.addEventListener('change', function () {
      apply(sel.value);
      try { localStorage.setItem(KEY, lang); } catch (e) { /* abaikan */ }
    });
  });
})();
