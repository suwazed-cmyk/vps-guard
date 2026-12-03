# Sistem desain gk-ui (semua aplikasi Gerbangku)

Acuan tampilan untuk panel Gerbangku, NOC Monitor, VPS Guard, dan ACS-Pro. **ACS TR-069 tidak memakai ini**: tetap tampilan asli GenieACS.

Implementasi rujukan: `static/` di repo VPS Guard (`gk-ui.css`, `theme.js`, `index.html`, `app.js`, `vg.css`).

## Berkas bersama

- `gk-ui.css`: disalin **sama persis** ke setiap aplikasi. Gaya khusus aplikasi ditaruh di berkas lain (mis. `vg.css`), memakai token warna dari gk-ui (`--bg`, `--surface`, `--border`, `--text`, `--muted`, `--primary`, `--ok`, `--warn`, `--bad`, `--nav`, dst.).
- `theme.js`: dimuat di `<head>`. Mengatur tema terang/gelap dan **memperkecil halaman pas selebar layar** bila jendela < 1280 px (`zoom`). Kunci localStorage tema boleh berbeda per aplikasi.
- `<meta name="viewport" content="width=1280">`.

## Aturan (diputuskan pemilik, Desember 2026)

1. **Desktop di semua layar.** Tata letak 1280 px; layar lebih sempit diperkecil otomatis. Tidak boleh ada scroll ke samping. `html{overflow-y:scroll}` agar skala sama di halaman pendek dan panjang.
2. **Navigasi.** Panel Gerbangku dan VPS Guard: **sidebar biru tua, terkunci di kiri** (`position:fixed`), lebar tetap 236 px, menu berkelompok dengan label kapital kecil. **Tanpa angka/lencana di menu.** Nama menu panjang turun ke 2 baris lalu "…"; nama lengkap di `title`. **NOC Monitor dan ACS-Pro memakai navbar atas** (tanpa sidebar) agar data selebar layar, dengan gaya yang sama: biru tua `#0f172a`, menu aktif bertanda biru, kontrol header gaya gk-ui.
3. **Setiap menu sidebar = halaman sendiri** (rute hash `#/nama`), bukan gulir ke bagian. **Dasbor** berisi KPI, "Perlu diperhatikan", dan kartu ringkasan dari setiap halaman (klik → halaman itu).
4. **Header (gaya panel Gerbangku)**: tombol ☰ (sembunyikan sidebar, diingat), kotak cari, tombol muat ulang, tombol tema, tombol pengguna ▾ (Kembali ke panel · Pengaturan · Keluar).
5. **Pencarian sesuai halaman**: menyaring isi halaman aktif (baris tabel/kartu), placeholder berbeda per halaman, plus hasil "buka menu"; pintasan `/`, panah, Enter, Esc. Saringan dikosongkan saat pindah halaman dan tetap berlaku saat data diperbarui.
6. **Baris judul di bawah header**: ikon rumah › **nama menu** (20 px tebal). Kanan: tombol aksi utama **hanya bila relevan** untuk halaman itu. Status "Diperbarui" **hanya di Dasbor**.
7. **Tidak ada judul/penjelasan halaman lagi** di bawah baris judul. Kartu boleh punya judul + subjudul.
8. **Pengaturan adalah halaman**, bukan pop-up. Tombol Simpan di bilah bawah yang menempel (sticky).
9. **Pop-up hanya untuk konfirmasi dan hasil.** Setiap tombol yang mengubah sesuatu: pop-up konfirmasi → pop-up hasil (berhasil / gagal / sedang berjalan). Proses panjang: hanya bilah progres di atas halaman (tanpa log), lalu pop-up hasil akhir saat selesai; log hanya lewat "Lihat detail" bila gagal. Toast hanya untuk info ringan.
10. **Lebar konten sama** di semua halaman.
11. **Komponen gaya ACS-Pro**: label bagian kapital kecil (`.gk-sec`), kartu KPI dengan titik warna + label kapital + angka monospace (`.kpis/.kpi`), kartu (`.panel`, `.panel-head` judul + `p` subjudul), tabel (`.itable`), lencana (`.tag ok|warn|crit|info`), tombol (`.btn primary|ghost|danger|sm`), sakelar (`.gk-switch`).
12. **Header tetap bersih** (latar terang); warna merek dibawa sidebar.
13. **Copyright**: "© 2026 suwazed" di bawah sidebar (dengan versi) dan footer. Wajib tampil (lisensi).
14. Contoh data di kode, demo, dan tangkapan layar memakai data umum (IP dokumentasi 192.0.2.x, 198.51.100.x, 203.0.113.x), **bukan data pengguna**.
15. **Bahasa**: setiap aplikasi punya pilihan bahasa di header, hanya **English** dan **Bahasa Indonesia**, **bawaan English**, diingat di browser. Halaman login: pilihan di pojok kanan atas. **Setup wizard panel**: bahasa tetap menjadi langkah pertama di dalam wizard (bukan pilihan di header).
16. Logika skala ada di `theme.js`: lebar diukur **tanpa zoom** dan dipantau lewat elemen `position:fixed` selebar layar (versi lama membuat halaman terus mengecil di Chrome terbaru).
17. **Dasbor hanya meringkas dan mengarahkan; tidak ada fungsi ganda.** Tidak ada tombol yang mengubah sesuatu di Dasbor; tindakan hanya di halamannya sendiri. VPS Guard: "Perlu diperhatikan" berisi baris yang bisa diklik (tanda ›) → membuka halaman terkait dan menyorot bagian/baris yang dimaksud. NOC Monitor: tidak ada "Perlu diperhatikan" di Dasbor (sudah diwakili KPI "Alert aktif" dan kartu ringkasan Event log); alert aktif di halaman Event log bisa diklik → pop-up rincian dengan satu tombol tindakan. Tabel/daftar lengkap tidak diulang di Dasbor bila sudah ada di halamannya (mis. pemakaian data WAN ada di halaman Trafik).
18. **NOC Monitor tanpa kotak cari di header** (permintaan pemilik); pencarian cukup di tempat yang membutuhkannya (mis. tabel interface router).
19. **Sidebar tanpa bar gulir** (permintaan pemilik). Bila menu tidak muat dalam satu layar, kelompok menu dijadikan sub menu yang bisa dilipat: satu grup terbuka saja (grup halaman yang sedang dibuka), panah › berputar saat terbuka, item sub menu tanpa ikon dengan garis kiri. Grup berisi satu menu ditampilkan sebagai tautan biasa. Contoh: Bilingku 4.8.1.
20. **Satu tombol muat ulang, di header** (permintaan pemilik). Tidak ada tombol muat ulang/refresh di dalam halaman atau kartu; tombol header mengambil data terbaru (bila aplikasi punya cache, tombol header melewatinya).
21. **Pop-up loading untuk tindakan yang ditunggu** (permintaan pemilik). Setelah tombol Ya di konfirmasi, tampil pop-up kecil berisi spinner dan judul ("Menghapus…" untuk hapus, "Memproses…" untuk lainnya) sampai pop-up hasil muncul. Bukan teks loading di halaman.
22. **Menu aktif = blok biru penuh** (permintaan pemilik). Di sidebar, menu halaman yang sedang dibuka berlatar `--primary` dengan teks putih tebal dan sudut membulat (9px); item menu 14px dengan ikon 18px. Hover tetap latar gelap `--nav-2`. Berlaku juga untuk sub menu.
