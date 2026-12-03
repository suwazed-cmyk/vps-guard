# Catatan perubahan

## 0.5.6

- Menu samping: menu yang sedang dibuka kini berupa blok biru penuh dengan teks putih tebal, item menu sedikit lebih besar dan lega.

## 0.5.5

- Halaman masuk ditata sama dengan aplikasi lain: logo dan nama di dalam kartu, tanpa judul, kolom isian dan tombol lebih besar. Ikon mata untuk melihat sandi kini ada di dalam kolom Password.

## 0.5.4

- Dasbor hanya meringkas: baris "Perlu diperhatikan" tidak lagi menjalankan tindakan. Klik baris → halaman terkait terbuka (Port, SSH, Layanan & sistem) dan bagian/baris yang dimaksud disorot; tindakannya dilakukan di sana.

## 0.5.3

- "Perlu diperhatikan" lebih sederhana: tidak ada lagi tombol di setiap baris. Baris yang punya tindakan cukup diklik (ada tanda ›); pop-up menampilkan masalahnya, penjelasan tindakan, dan satu tombol untuk menjalankannya.

## 0.5.2

- Proses latar belakang (pasang fail2ban, pembaruan keamanan) kini hanya menampilkan bilah progres selama berjalan, tanpa log di halaman.
- Saat selesai muncul pop-up singkat "Selesai"; bila gagal, pop-up "Gagal" dengan tombol "Lihat detail" untuk melihat potongan log.
- Statistik pemblokiran baru (Dasbor dan halaman IP diblokir): jumlah IP yang sedang diblokir (manual dan fail2ban), total blokir fail2ban, dan grafik blokir baru per hari selama 7 hari (dari log fail2ban dan riwayat tindakan).
- Dasbor: "Perlu diperhatikan" dipindah ke paling bawah.

## 0.5.1

- Perbaikan: di Chrome terbaru, jendela sempit bisa membuat halaman terus mengecil; skala kini dihitung tanpa zoom dan dipantau dengan benar saat scrollbar muncul.

## 0.5.0

- Dua bahasa: English dan Bahasa Indonesia. Pilihan bahasa ada di header (dan di pojok kanan atas halaman login); bawaannya English dan pilihan diingat di peramban.
- Semua teks ikut berganti tanpa memuat ulang halaman: menu, pop-up konfirmasi dan hasil, Pengaturan, daftar "Perlu diperhatikan", saran port, pesan berhasil/gagal, judul proses latar belakang.
- Angka dan tanggal mengikuti bahasa terpilih; Riwayat tindakan kini menyimpan teks dalam kedua bahasa.

## 0.4.0

- Tampilan baru (sistem desain bersama gk-ui, gaya ACS-Pro): sidebar biru tua, header dengan pencarian, baris judul halaman; terkunci desktop 1280 px dan diperkecil otomatis pas layar, tanpa scroll ke samping.
- Setiap menu punya halaman sendiri; Dasbor berisi ringkasan dari semua halaman.
- Pencarian menyaring isi halaman yang sedang dibuka (pintasan /).
- Sakelar aktifkan/nonaktifkan fail2ban; Pengaturan menjadi halaman, bukan pop-up.
- Semua tindakan memakai pop-up konfirmasi dan pop-up hasil (berhasil/gagal).

## 0.3.2

- Proses latar belakang (pembaruan keamanan, pasang fail2ban) tetap terlihat dan tidak bisa dijalankan dobel walaupun VPS Guard di-restart atau diperbarui.
- Sebelum memulai, VPS Guard memeriksa apakah apt/dpkg sedang dipakai proses lain.
- Status selesai/gagal diambil dari kode keluar proses (sebelumnya "Lock file is already taken" tetap tertulis selesai).
- Log tiap proses disimpan terpisah, tidak saling menimpa.

## 0.3.1

- IP penyerang tampil penuh (tidak terpotong).
- IP yang diblokir langsung punya tombol Buka di daftar IP terbanyak; judul panel serangan memuat tautan ke daftar IP diblokir.
- Daftar IP diblokir kini memuat blokir manual dan blokir otomatis fail2ban, masing-masing dengan tombol Buka blokir.

## 0.3.0

- Halaman Pengaturan (ikon roda gigi): aturan fail2ban (batas salah sandi, rentang, lama blokir, kenaikan, maksimum), IP/jaringan tepercaya, port yang selalu wajib terbuka, lama pengamatan dan batas lalu lintas nyata untuk saran port, ambang peringatan (serangan SSH, disk, RAM), interval pengumpulan dan cek apt.
- IP/jaringan tepercaya tidak pernah diblokir (fail2ban maupun manual), dihitung sebagai VPN/internal, dan tetap bisa melewati port yang ditutup.
- Mengubah aturan fail2ban langsung diterapkan bila fail2ban sudah aktif; bila ditolak fail2ban, dikembalikan seperti semula.
- Setiap perubahan pengaturan dicatat di Riwayat tindakan.

## 0.2.1

- Perbaikan: pengumpulan data sering gagal (dasbor lama di "Mengumpulkan data…") bila ada percobaan login SSH tepat saat log dibaca.
- Bila pengumpulan gagal, dicoba lagi setelah 10 detik, bukan 60 detik.
- Saat baru dinyalakan, dasbor tampil dulu; cek pembaruan apt (yang lambat) menyusul 15 detik kemudian.

## 0.2.0

- Tindakan satu klik dengan konfirmasi: pasang/matikan fail2ban, blokir/buka blokir IP, tutup/buka port dari internet, matikan/hidupkan login SSH dengan sandi, pasang pembaruan keamanan.
- Saran tutup port berdasarkan lalu lintas nyata: penghitung firewall memisahkan koneksi dari VPN/jaringan internal dan lalu lintas dari internet; ketukan bot pemindai tidak dihitung. Saran muncul setelah 24 jam pengamatan.
- Pengaman: IP Anda, IP privat/VPN, dan IP yang pernah login SSH tidak bisa diblokir; port wajib (SSH, panel, VPN) tidak bisa ditutup; matikan login sandi butuh kunci SSH; setiap tindakan dicatat di Riwayat tindakan.
- Port yang ditutup dan IP yang diblokir diterapkan ulang otomatis setelah VPS reboot.

## 0.1.1

- Perbaikan karakter rusak di judul panel ("Serangan SSH · 24 jam", "Login SSH berhasil · 24 jam") dan teks "Memuat…".

## 0.1.0

- Rilis pertama: dasbor keamanan VPS, hanya membaca.
- Serangan dan login SSH 24 jam, pengaturan SSH, fail2ban, port terbuka ke internet, layanan, dan sistem.
- Skor keamanan dan daftar "Perlu diperhatikan" dengan saran perbaikan.
- Bisa dipasang dari menu Aplikasi Gerbangku (login cukup di panel) atau mandiri.
