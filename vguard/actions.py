"""Tindakan keamanan. Hanya daftar tetap ini yang bisa dijalankan; tidak ada perintah bebas.

Setiap tindakan dicatat di data/audit.log (siapa, dari IP mana, kapan, hasilnya).
"""
import ipaddress
import json
import os
import re
import threading
import time

from .i18n import L, LError, pick
from .util import DATA_DIR, log, read, run

STATE = os.path.join(DATA_DIR, "state.json")
AUDIT = os.path.join(DATA_DIR, "audit.log")
JOBDIR = os.path.join(DATA_DIR, "jobs")
JAIL = "/etc/fail2ban/jail.d/vps-guard.local"
SSHD_DROP = "/etc/ssh/sshd_config.d/00-vps-guard.conf"
PRIV = ["127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7", "fe80::/10"]


class ActionError(LError):
    """Tindakan ditolak/gagal; pesan dua bahasa: ActionError(en, id)."""


def _write(path, text, mode=0o644):
    tmp = path + ".vg-tmp"
    with open(tmp, "w") as f:
        f.write(text)
    os.chmod(tmp, mode)
    os.replace(tmp, path)


def is_private(ip):
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(a in ipaddress.ip_network(n) for n in PRIV)


def norm_ip(ip):
    try:
        return str(ipaddress.ip_address(str(ip).strip()))
    except ValueError:
        raise ActionError("Invalid IP address", "Alamat IP tidak valid")


class Actions:
    def __init__(self, firewall):
        self.fw = firewall
        self.lock = threading.Lock()
        try:
            with open(STATE) as f:
                self.state = json.load(f)
        except Exception:
            self.state = {}
        self.state.setdefault("closed", [])
        self.state.setdefault("blocked", [])
        self.job = None  # {"id","kind","unit","log","started"}

    # ------------------------------------------------------------ util
    def save(self):
        os.makedirs(DATA_DIR, exist_ok=True)
        _write(STATE, json.dumps(self.state, indent=1), 0o600)

    def audit(self, who, ip, action, detail, ok=True):
        rec = {"ts": int(time.time()), "user": who, "ip": ip, "action": action, "detail": detail, "ok": ok}
        try:
            os.makedirs(DATA_DIR, exist_ok=True)
            with open(AUDIT, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            os.chmod(AUDIT, 0o600)
        except OSError as e:
            log.warning("gagal menulis audit.log: %s", e)
        log.info("tindakan %s oleh %s dari %s: %s (%s)", pick(action, "id"), who, ip, pick(detail, "id"),
                 "ok" if ok else "gagal")

    @staticmethod
    def history(n=30):
        out = []
        for ln in read(AUDIT).splitlines()[-n:]:
            try:
                out.append(json.loads(ln))
            except ValueError:
                pass
        return out[::-1]

    @staticmethod
    def block_days(days=7):
        """Jumlah blokir IP manual yang berhasil per tanggal (YYYY-MM-DD), dari riwayat tindakan."""
        since = time.time() - days * 86400
        out = {}
        for ln in read(AUDIT).splitlines():
            try:
                r = json.loads(ln)
            except ValueError:
                continue
            a = r.get("action")
            if r.get("ok") and isinstance(a, dict) and a.get("en") == "Block IP" and r.get("ts", 0) >= since:
                d = time.strftime("%Y-%m-%d", time.localtime(r["ts"]))
                out[d] = out.get(d, 0) + 1
        return out

    def closed(self):
        return [(x["proto"], int(x["port"])) for x in self.state["closed"]]

    def blocked(self):
        return [x["ip"] for x in self.state["blocked"]]

    # ------------------------------------------------------------ firewall: port & IP
    def close_port(self, proto, port, essential, exposed):
        if proto not in ("tcp", "udp") or not (0 < port < 65536):
            raise ActionError("Invalid port", "Port tidak valid")
        if essential:
            raise ActionError("Port %d/%s must stay open (%s) and cannot be closed from here."
                              % (port, proto.upper(), pick(essential, "en")),
                              "Port %d/%s wajib terbuka (%s) dan tidak bisa ditutup dari sini."
                              % (port, proto.upper(), pick(essential, "id")))
        if (proto, port) not in exposed:
            raise ActionError("That port is not currently open to the internet",
                              "Port itu tidak sedang terbuka ke internet")
        if (proto, port) in self.closed():
            return L("Already closed.", "Sudah ditutup.")
        self.state["closed"].append({"proto": proto, "port": port, "at": int(time.time())})
        self.save()
        return L("Port %d/%s closed to the internet; VPN and internal network still work." % (port, proto.upper()),
                 "Port %d/%s ditutup dari internet; VPN dan jaringan internal tetap bisa." % (port, proto.upper()))

    def open_port(self, proto, port):
        before = len(self.state["closed"])
        self.state["closed"] = [x for x in self.state["closed"] if not (x["proto"] == proto and int(x["port"]) == port)]
        if len(self.state["closed"]) == before:
            raise ActionError("That port is not closed by VPS Guard", "Port itu tidak sedang ditutup oleh VPS Guard")
        self.save()
        return L("Port %d/%s reopened to the internet." % (port, proto.upper()),
                 "Port %d/%s dibuka lagi ke internet." % (port, proto.upper()))

    def block_ip(self, ip, admin_ip, trusted, trusted_nets=()):
        ip = norm_ip(ip)
        if is_private(ip):
            raise ActionError("Private/VPN/local IPs cannot be blocked from here",
                              "IP privat/VPN/lokal tidak bisa diblokir dari sini")
        a = ipaddress.ip_address(ip)
        for n in trusted_nets:
            try:
                if a in ipaddress.ip_network(n, strict=False):
                    raise ActionError("This IP is in the trusted IPs/networks in Settings",
                                      "IP ini termasuk IP/jaringan tepercaya di Pengaturan")
            except ValueError:
                continue
        if ip == admin_ip:
            raise ActionError("That is your own IP, which is using the panel right now",
                              "Itu IP Anda sendiri yang sedang membuka panel")
        if ip in trusted:
            raise ActionError("This IP has logged in to SSH successfully; not blocked to keep your access safe",
                              "IP ini pernah login SSH dengan berhasil; tidak diblokir demi keamanan akses Anda")
        if ip in self.blocked():
            return L("Already blocked.", "Sudah diblokir.")
        if len(self.state["blocked"]) >= 500:
            raise ActionError("Block list is full (500). Use fail2ban for automatic blocking.",
                              "Daftar blokir penuh (500). Pakai fail2ban untuk pemblokiran otomatis.")
        self.state["blocked"].append({"ip": ip, "at": int(time.time())})
        self.save()
        return L("IP %s blocked from all VPS services." % ip, "IP %s diblokir dari semua layanan VPS." % ip)

    def unblock_ip(self, ip):
        ip = norm_ip(ip)
        before = len(self.state["blocked"])
        self.state["blocked"] = [x for x in self.state["blocked"] if x["ip"] != ip]
        if len(self.state["blocked"]) == before:
            raise ActionError("That IP is not on the VPS Guard block list", "IP itu tidak ada di daftar blokir VPS Guard")
        self.save()
        return L("IP %s unblocked." % ip, "Blokir IP %s dibuka." % ip)

    # ------------------------------------------------------------ fail2ban
    @staticmethod
    def jail_text(ssh_ports, ignore, cfg):
        ign = ["127.0.0.1/8", "::1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10"]
        ign += sorted({norm_ip(x) for x in ignore if x and not is_private(x)})
        ign += [t for t in cfg.get("trusted", []) if t not in ign]
        return ("# Dibuat oleh VPS Guard (ubah lewat Pengaturan di dasbor). Hapus berkas ini untuk mengembalikan bawaan.\n"
                "[sshd]\nenabled = true\nport = %s\nbackend = systemd\nmaxretry = %d\nfindtime = %dm\n"
                "bantime = %dm\nbantime.increment = %s\nbantime.maxtime = %dh\nignoreip = %s\n"
                % (",".join(str(p) for p in ssh_ports), cfg.get("f2b_maxretry", 5), cfg.get("f2b_findtime", 10),
                   cfg.get("f2b_bantime", 60), "true" if cfg.get("f2b_increment", True) else "false",
                   cfg.get("f2b_maxtime", 168), " ".join(ign)))

    def fail2ban_install(self, ssh_ports, ignore, cfg=None):
        jail = self.jail_text(ssh_ports, ignore, cfg or {})
        os.makedirs(JOBDIR, exist_ok=True)
        jf = os.path.join(JOBDIR, "jail.local")
        _write(jf, jail, 0o600)
        script = ("set -e\nexport DEBIAN_FRONTEND=noninteractive\n"
                  "if ! command -v fail2ban-client >/dev/null; then apt-get update -q; apt-get install -y -q fail2ban; fi\n"
                  "install -d /etc/fail2ban/jail.d\ninstall -m 644 '%s' '%s'\n"
                  "systemctl enable fail2ban >/dev/null 2>&1\nsystemctl restart fail2ban\nsleep 2\n"
                  "fail2ban-client status sshd\n" % (jf, JAIL))
        return self.start_job("fail2ban", L("Install & enable fail2ban", "Pasang & aktifkan fail2ban"), script)

    def fail2ban_reconfigure(self, ssh_ports, ignore, cfg):
        """Tulis ulang jail VPS Guard dan muat ulang fail2ban (hanya bila jail VPS Guard sudah ada)."""
        if not os.path.exists(JAIL):
            return ""
        old = read(JAIL)
        _write(JAIL, self.jail_text(ssh_ports, ignore, cfg))
        code, _ = run(["fail2ban-client", "reload"], timeout=30)
        if code != 0:
            _write(JAIL, old)
            run(["fail2ban-client", "reload"], timeout=30)
            raise ActionError("fail2ban rejected the new settings; restored the previous ones.",
                              "fail2ban menolak pengaturan baru; dikembalikan seperti semula.")
        return L("fail2ban rules updated.", "Aturan fail2ban diperbarui.")

    @staticmethod
    def fail2ban_unban(ip):
        ip = norm_ip(ip)
        code, out = run(["fail2ban-client", "set", "sshd", "unbanip", ip])
        if code != 0:
            raise ActionError("fail2ban could not unblock %s (maybe it is no longer blocked)" % ip,
                              "fail2ban tidak bisa membuka blokir %s (mungkin sudah tidak diblokir)" % ip)
        return L("fail2ban block for %s removed." % ip, "Blokir fail2ban untuk %s dibuka." % ip)

    def fail2ban_enable(self, ssh_ports, ignore, cfg):
        """Aktifkan lagi fail2ban yang sudah terpasang (tanpa memasang ulang paket)."""
        if not (os.path.exists("/usr/bin/fail2ban-client") or run(["which", "fail2ban-client"])[0] == 0):
            raise ActionError("fail2ban is not installed. Use Install & enable.", "fail2ban belum terpasang. Pakai Pasang & aktifkan.")
        os.makedirs(os.path.dirname(JAIL), exist_ok=True)
        _write(JAIL, self.jail_text(ssh_ports, ignore, cfg))
        run(["systemctl", "enable", "fail2ban"])
        code, _ = run(["systemctl", "restart", "fail2ban"], timeout=60)
        if code != 0:
            raise ActionError("fail2ban failed to start. Check: journalctl -u fail2ban -n 50",
                              "fail2ban gagal dijalankan. Cek: journalctl -u fail2ban -n 50")
        return L("fail2ban enabled for SSH.", "fail2ban diaktifkan untuk SSH.")

    def fail2ban_disable(self):
        if os.path.exists(JAIL):
            os.remove(JAIL)
        run(["systemctl", "disable", "--now", "fail2ban"])
        return L("fail2ban turned off. The package stays installed and can be enabled again.",
                 "fail2ban dimatikan. Paketnya tetap terpasang dan bisa diaktifkan lagi.")

    # ------------------------------------------------------------ SSH: login dengan sandi
    def ssh_password(self, enable, root_keys):
        if not enable and root_keys < 1:
            raise ActionError("There is no SSH key for root yet. Add a key first, or you could lock yourself out.",
                              "Belum ada kunci SSH untuk root. Pasang kunci dulu, kalau tidak Anda bisa terkunci di luar.")
        if "sshd_config.d/*.conf" not in read("/etc/ssh/sshd_config"):
            raise ActionError("sshd_config does not include the sshd_config.d folder; change it manually.",
                              "sshd_config tidak memuat folder sshd_config.d; ubah manual.")
        old = read(SSHD_DROP) if os.path.exists(SSHD_DROP) else None
        if enable:
            if os.path.exists(SSHD_DROP):
                os.remove(SSHD_DROP)
        else:
            _write(SSHD_DROP, "# Dibuat oleh VPS Guard: SSH hanya menerima kunci. Hapus berkas ini untuk membatalkan.\n"
                              "PasswordAuthentication no\nKbdInteractiveAuthentication no\n")
        code, _ = run(["sshd", "-t"])
        if code != 0:
            # kembalikan seperti semula bila konfigurasi tidak valid
            if old is None:
                if os.path.exists(SSHD_DROP):
                    os.remove(SSHD_DROP)
            else:
                _write(SSHD_DROP, old)
            raise ActionError("Invalid SSH configuration (sshd -t failed); nothing was changed.",
                              "Konfigurasi SSH tidak valid (sshd -t gagal); tidak ada yang diubah.")
        c1, _ = run(["systemctl", "reload", "ssh"])
        if c1 != 0:
            run(["systemctl", "reload", "sshd"])
        _, out = run(["sshd", "-T"])
        now = re.search(r"^passwordauthentication (\S+)", out, re.M)
        got = now.group(1) if now else "?"
        if (got == "no") == enable:
            raise ActionError("SSH was reloaded, but the setting is still '%s'. Another file overrides it." % got,
                              "SSH dimuat ulang, tetapi pengaturan masih '%s'. Ada berkas lain yang menimpanya." % got)
        return L("SSH password login turned %s. Open SSH sessions are not disconnected." % ("on" if enable else "off"),
                 "Login SSH dengan sandi %s. Sesi SSH yang sedang terbuka tidak terputus."
                 % ("dihidupkan" if enable else "dimatikan"))

    # ------------------------------------------------------------ pembaruan keamanan
    def security_updates(self):
        script = ("export DEBIAN_FRONTEND=noninteractive\napt-get update -q\n"
                  "if command -v unattended-upgrade >/dev/null; then unattended-upgrade -v; "
                  "else apt-get -y -q upgrade; fi\n")
        return self.start_job("updates", L("Install security updates", "Pasang pembaruan keamanan"), script)

    # ------------------------------------------------------------ job latar belakang (systemd-run)
    @staticmethod
    def apt_busy():
        """Proses apt/dpkg/unattended-upgrade lain yang sedang berjalan (selain milik sistem yang menunggu)."""
        code, out = run(["ps", "-eo", "pid,args"])
        busy = []
        for ln in out.splitlines()[1:]:
            args = ln.strip().split(None, 1)[-1] if ln.strip() else ""
            if "--wait-for-signal" in args:
                continue  # unattended-upgrade-shutdown yang hanya menunggu
            if re.search(r"(^|/)(apt-get|apt|dpkg|unattended-upgrade)( |$)", args):
                busy.append(args[:80])
        return busy

    @staticmethod
    def running_units():
        code, out = run(["systemctl", "list-units", "--type=service", "--state=active,activating", "--no-legend",
                         "--plain", "vps-guard-*"])
        return [ln.split()[0] for ln in out.splitlines() if ln.strip().startswith("vps-guard-")]

    def _save_job(self):
        try:
            os.makedirs(JOBDIR, exist_ok=True)
            _write(os.path.join(JOBDIR, "current.json"), json.dumps(self.job or {}), 0o600)
        except OSError as e:
            log.warning("gagal menyimpan status proses: %s", e)

    def start_job(self, kind, title, script):
        with self.lock:
            if self.job_status().get("running") or self.running_units():
                raise ActionError("A VPS Guard process is still running. Wait until it finishes.",
                                  "Masih ada proses VPS Guard yang berjalan. Tunggu sampai selesai.")
            busy = self.apt_busy()
            if busy:
                raise ActionError("apt/dpkg is being used by another process (%s). Try again when it finishes." % busy[0],
                                  "apt/dpkg sedang dipakai proses lain (%s). Coba lagi setelah selesai." % busy[0])
            os.makedirs(JOBDIR, exist_ok=True)
            jid = "%d" % time.time()
            sh = os.path.join(JOBDIR, "%s-%s.sh" % (kind, jid))
            lg = os.path.join(JOBDIR, "%s-%s.log" % (kind, jid))
            # Hasil ditentukan kode keluar skrip, bukan sekadar sampai di akhir
            _write(sh, "#!/bin/bash\n( %s ) ; rc=$?\nif [ $rc -eq 0 ]; then echo VG-SELESAI; else echo \"VG-GAGAL (kode $rc)\"; fi\nexit $rc\n"
                   % script.strip().replace("\n", "\n  "), 0o700)
            _write(lg, "", 0o600)
            unit = "vps-guard-%s-%s" % (kind, jid)
            # systemd-run: proses tetap jalan walaupun VPS Guard di-restart
            code, _ = run(["systemd-run", "--unit", unit, "--collect", "--quiet", "-p", "StandardOutput=append:" + lg,
                           "-p", "StandardError=append:" + lg, "/bin/bash", sh])
            if code != 0:
                raise ActionError("Could not start the background process", "Gagal memulai proses latar belakang")
            self.job = {"id": jid, "kind": kind, "title": title, "unit": unit, "log": lg, "started": int(time.time())}
            self._save_job()
            # bersihkan berkas proses lama (simpan 10 terakhir)
            olds = sorted(f for f in os.listdir(JOBDIR) if f.endswith((".sh", ".log")))
            for f in olds[:-20]:
                try:
                    os.remove(os.path.join(JOBDIR, f))
                except OSError:
                    pass
            return L("%s started in the background." % pick(title, "en"), "%s dimulai di latar belakang." % pick(title, "id"))

    def job_status(self):
        if not self.job:
            try:  # proses dari sebelum VPS Guard di-restart
                with open(os.path.join(JOBDIR, "current.json")) as f:
                    self.job = json.load(f) or None
            except Exception:
                self.job = None
        if not self.job:
            units = self.running_units()  # proses dari versi lama yang belum mencatat current.json
            if units:
                kind = units[0].split("-")[2] if units[0].count("-") >= 3 else "job"
                self.job = {"id": "", "kind": kind, "unit": units[0].replace(".service", ""),
                            "title": L("Install security updates", "Pasang pembaruan keamanan") if kind == "updates"
                            else L("VPS Guard process", "Proses VPS Guard"),
                            "log": os.path.join(JOBDIR, kind + ".log"), "started": int(time.time())}
        j = self.job
        if not j:
            return {}
        _, st = run(["systemctl", "is-active", j["unit"]])
        running = st.strip() in ("active", "activating")
        tail = read(j["log"])[-4000:]
        if running:
            ok = None
        elif "VG-SELESAI" in tail:
            ok = True
        elif "VG-GAGAL" in tail:
            ok = False
        else:
            ok = "SELESAI" in tail and "Lock file is already taken" not in tail  # format versi lama
        return {"title": j["title"], "kind": j["kind"], "started": j["started"], "running": running, "ok": ok,
                "log": tail}  # penanda VG-SELESAI / VG-GAGAL diterjemahkan di peramban
