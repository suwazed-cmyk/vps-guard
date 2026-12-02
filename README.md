# VPS Guard

Dasbor keamanan VPS dalam satu halaman: serangan SSH, login yang berhasil, port yang terbuka ke internet, status layanan, dan kondisi sistem. Dibuat untuk [Gerbangku](https://github.com/suwazed-cmyk/gerbangku), tetapi bisa dipasang mandiri di VPS Ubuntu/Debian mana pun.

- **Hanya membaca.** Versi ini tidak mengubah apa pun di server: tidak menyentuh firewall, SSH, atau layanan.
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

## Keamanan aplikasi ini

- Layanan berjalan sebagai root karena perlu membaca log SSH, `sshd -T`, `iptables -S`, dan nama proses di `ss`. Semua perintah dijalankan tanpa shell, dan tidak ada fitur untuk menjalankan perintah bebas.
- Mode add-on: hanya `127.0.0.1`, login lewat tanda tangan HMAC dari panel (lihat kontrak aplikasi Gerbangku).
- Mode mandiri: sandi PBKDF2, cookie HttpOnly + SameSite=Strict, IP diblokir 15 menit setelah 5 kali salah sandi.
- Data (`data/`) tidak pernah ikut ke repo.

## Lisensi

Gratis dipakai, tidak boleh dijual. Tulisan "© suwazed" di halaman wajib tetap tampil. Lihat [LICENSE](LICENSE).
