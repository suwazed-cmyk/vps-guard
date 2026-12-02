# VPS Guard

Dasbor keamanan VPS dalam satu halaman: serangan SSH, login yang berhasil, port yang terbuka ke internet, status layanan, dan kondisi sistem, plus tindakan pengamanan satu klik. Dibuat untuk [Gerbangku](https://github.com/suwazed-cmyk/gerbangku), tetapi bisa dipasang mandiri di VPS Ubuntu/Debian mana pun.

- **Saran berdasarkan bukti.** Saran menutup port dihitung dari lalu lintas yang benar-benar lewat, bukan dari daftar port tebakan.
- **Tindakan satu klik, selalu dengan konfirmasi**, dan setiap tindakan dicatat.
- **Ringan.** Python 3 bawaan saja, tanpa pip, tanpa database. Data dikumpulkan tiap 1 menit.
- **Tampilan seragam** dengan panel Gerbangku dan NOC Monitor, mode terang/gelap, bisa dibuka di HP.

## Yang ditampilkan

| Bagian | Isi |
|---|---|
| Skor keamanan | Ringkasan 0–100 dari semua pemeriksaan di bawah |
| Perlu diperhatikan | Daftar masalah, diurutkan dari yang kritis, lengkap dengan saran perbaikan |
| Serangan SSH · 24 jam | Percobaan sandi gagal per jam, IP terbanyak, username yang dicoba |
| Login SSH berhasil | Waktu, user, IP, dengan sandi atau kunci. IP yang baru pertama kali login ditandai |
| Pengaturan SSH | Port, login root, login dengan sandi, jumlah kunci root, fail2ban |
| Port yang mendengarkan | Port, proses, dan apakah bisa diakses dari internet, hanya lokal, atau diblokir firewall VPS |
| Layanan | Status SSH, panel, L2TP/IPsec, WireGuard, NOC Monitor, GenieACS, MongoDB, fail2ban, dan lainnya yang terpasang |
| Sistem | Beban CPU, RAM, disk, uptime, pembaruan keamanan tertunda, perlu reboot atau tidak |

Catatan: firewall di sisi provider VPS (security group) tidak terlihat dari dalam VPS. Status "Internet" berarti port itu tidak diblokir oleh firewall VPS sendiri.

## Saran tutup port: cara kerjanya

VPS Guard memasang chain firewall sendiri (`VPSGUARD`, di iptables dan ip6tables) berisi **aturan penghitung yang tidak memblokir apa pun**. Untuk setiap port yang terbuka ke internet dihitung:

- **koneksi baru**, dari jaringan privat/VPN dan dari internet;
- **lalu lintas nyata**: paket dari koneksi yang sudah mengirim lebih dari 4 KB. Bot pemindai hanya mengetuk port, jadi hampir tidak pernah masuk hitungan ini.

| Saran | Syarat |
|---|---|
| WAJIB | SSH, panel (80/443/8088), VPN (WireGuard, L2TP, IPsec, ZeroTier, Tailscale): tidak bisa ditutup |
| DIPAKAI | Ada lalu lintas nyata dari internet: jangan ditutup |
| TUTUP | Diamati ≥ 24 jam, ada pemakaian dari VPN/jaringan internal, 0 lalu lintas nyata dari internet |
| TIDAK DIPAKAI | Diamati ≥ 24 jam, 0 lalu lintas nyata dari mana pun |
| DIAMATI | Belum 24 jam |

Port yang ditutup tetap bisa diakses dari dalam VPS, dari VPN, dan dari jaringan internal.

## Tindakan

| Tindakan | Pengaman |
|---|---|
| Pasang / matikan fail2ban (SSH) | 5 salah dalam 10 menit → blokir 1 jam (naik bertahap, maks. 1 minggu). IP Anda, IP yang login SSH berhasil, dan jaringan privat tidak pernah diblokir |
| Blokir / buka blokir IP | IP Anda, IP privat/VPN, dan IP yang pernah login SSH tidak bisa diblokir |
| Tutup / buka port dari internet | Port wajib tidak bisa ditutup |
| Matikan / hidupkan login SSH dengan sandi | Hanya bila sudah ada kunci SSH root; diperiksa `sshd -t` sebelum diterapkan, dikembalikan bila gagal |
| Pasang pembaruan keamanan | Berjalan di latar belakang (`unattended-upgrade`), progres tampil di dasbor |

Semua tindakan tercatat di **Riwayat tindakan** (`/opt/vps-guard/data/audit.log`). Port yang ditutup dan IP yang diblokir diterapkan ulang otomatis setelah reboot. Hapus semua aturan firewall VPS Guard: `python3 /opt/vps-guard/vpsguard.py --hapus-firewall`.

## Pasang

### Lewat panel Gerbangku (disarankan)

Menu **Aplikasi → VPS Guard → Pasang**. VPS Guard hanya mendengar di `127.0.0.1`, dibuka di `/vps/` panel, dan login cukup di panel.

### Mandiri

```bash
git clone https://github.com/suwazed-cmyk/vps-guard.git
cd vps-guard && sudo bash install.sh
```

Buka `http://IP-VPS:2130`. Sandi awal admin ditampilkan di akhir pemasangan dan disimpan di `/opt/vps-guard/data/INITIAL_PASSWORD.txt`. Sebaiknya batasi port 2130 di firewall hanya untuk IP Anda.

Bila panel Gerbangku terdeteksi di VPS yang sama, `install.sh` berhenti dan menyarankan pemasangan dari menu Aplikasi.

### Coba tampilan tanpa memasang

```bash
python3 vpsguard.py --demo
```

Membuka `http://127.0.0.1:2130` dengan data contoh (alamat IP dokumentasi, bukan data sungguhan).

## Pengaturan

Ikon roda gigi di kanan atas membuka Pengaturan. Semua nilai diperiksa batasnya sebelum disimpan (`data/settings.json`).

| Bagian | Isi (bawaan) |
|---|---|
| fail2ban (SSH) | Salah sandi sebelum diblokir (5), rentang (10 menit), lama blokir pertama (60 menit), naik bila mengulang (ya), maksimum (168 jam) |
| IP & jaringan tepercaya | Daftar IP/jaringan yang tidak pernah diblokir, dihitung sebagai VPN/internal, dan bisa melewati port yang ditutup |
| Saran port | Port yang selalu wajib terbuka, lama pengamatan (24 jam), batas lalu lintas nyata (4 KB per koneksi) |
| Peringatan | Serangan SSH 24 jam (1.000), disk (85%), RAM (90%) |
| Pengumpulan data | Interval (60 detik), cek apt (tiap 6 jam) |

## Keamanan aplikasi ini

- Layanan berjalan sebagai root karena perlu membaca log SSH, `sshd -T`, iptables, dan nama proses di `ss`, serta menjalankan tindakan di atas. Hanya daftar tindakan tetap; tidak ada fitur untuk menjalankan perintah bebas. Semua perintah dijalankan tanpa shell.
- Tombol tindakan butuh header khusus + JSON (tahan CSRF).
- Mode add-on: hanya `127.0.0.1`, login lewat tanda tangan HMAC dari panel (lihat kontrak aplikasi Gerbangku).
- Mode mandiri: sandi PBKDF2, cookie HttpOnly + SameSite=Strict, IP diblokir 15 menit setelah 5 kali salah sandi.
- Data (`data/`) tidak pernah ikut ke repo.

## Lisensi

Gratis dipakai, tidak boleh dijual. Tulisan "© suwazed" di halaman wajib tetap tampil. Lihat [LICENSE](LICENSE).
