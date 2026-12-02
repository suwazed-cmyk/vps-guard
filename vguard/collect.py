"""Pengumpul data keamanan VPS. Semuanya hanya MEMBACA: log SSH, port, firewall, layanan, sistem.

Tidak ada fungsi di sini yang mengubah sistem.
"""
import ipaddress
import json
import os
import re
import shutil
import threading
import time

from . import usage as usage_mod
from .i18n import L, num, pick
from .util import DATA_DIR, log, read, run

DAY = 86400

# ---------------------------------------------------------------- SSH
RE_FAIL = re.compile(r"Failed (\S+) for (?:invalid user )?(\S*) from (\S+) port")
RE_OK = re.compile(r"Accepted (\S+) for (\S+) from (\S+) port")


def parse_ssh(lines, now):
    """Baris journalctl -o short-unix dari sshd → ringkasan 24 jam."""
    hours = [0] * 24
    ips, users = {}, {}
    fails = 0
    logins = []
    for ln in lines:
        p = ln.split(" ", 1)
        if len(p) < 2:
            continue
        try:
            ts = float(p[0])
        except ValueError:
            continue
        if ts < now - DAY:
            continue
        m = RE_FAIL.search(p[1])
        if m:
            fails += 1
            # Baris log bisa sedikit lebih baru dari 'now' (journalctl dibaca setelah 'now' dicatat)
            h = max(0, min(23, int((now - ts) // 3600)))
            hours[23 - h] += 1
            ip, user = m.group(3), m.group(2) or "(kosong)"
            ips[ip] = ips.get(ip, 0) + 1
            users[user] = users.get(user, 0) + 1
            continue
        m = RE_OK.search(p[1])
        if m:
            logins.append({"ts": int(ts), "method": m.group(1), "user": m.group(2), "ip": m.group(3)})
    top_ips = sorted(ips.items(), key=lambda x: -x[1])[:10]
    top_users = sorted(users.items(), key=lambda x: -x[1])[:10]
    return {"fails": fails, "unique_ips": len(ips), "hours": hours,
            "top_ips": [{"ip": a, "n": b} for a, b in top_ips],
            "top_users": [{"user": a, "n": b} for a, b in top_users],
            "logins": logins[-50:]}


def ssh_journal():
    # sshd (Ubuntu ≤ 24.04) dan sshd-session (OpenSSH 9.8+): dua _COMM untuk field yang sama = OR
    code, out = run(["journalctl", "_COMM=sshd", "_COMM=sshd-session", "--since", "-24h", "-o", "short-unix",
                     "--no-pager", "-q"], timeout=60)
    return out.splitlines() if code == 0 else []


def sshd_config():
    code, out = run(["sshd", "-T"])
    if code != 0:
        code, out = run(["/usr/sbin/sshd", "-T"])
    c = {"ports": []}
    for ln in out.splitlines():
        k, _, v = ln.partition(" ")
        if k == "port":
            c["ports"].append(int(v))
        elif k in ("permitrootlogin", "passwordauthentication", "pubkeyauthentication", "kbdinteractiveauthentication",
                   "maxauthtries"):
            c[k] = v
    c["ok"] = code == 0
    keys = 0
    for ln in read("/root/.ssh/authorized_keys").splitlines():
        if ln.strip() and not ln.lstrip().startswith("#"):
            keys += 1
    c["root_keys"] = keys
    return c


def fail2ban():
    code, out = run(["systemctl", "is-active", "fail2ban"])
    active = out.strip() == "active"
    installed = bool(shutil.which("fail2ban-client")) or os.path.exists("/usr/bin/fail2ban-client")
    banned, ips = None, []
    if active:
        c2, o2 = run(["fail2ban-client", "status", "sshd"])
        m = re.search(r"Currently banned:\s*(\d+)", o2)
        banned = int(m.group(1)) if m else None
        m = re.search(r"Banned IP list:\s*(.*)", o2)
        if m:
            ips = [x for x in m.group(1).split() if re.fullmatch(r"[0-9a-fA-F:.]+", x)][:500]
        m = re.search(r"Total banned:\s*(\d+)", o2)
        total = int(m.group(1)) if m else None
    else:
        total = None
    return {"active": active, "installed": installed or active, "banned": banned, "ips": ips, "total": total,
            "days": f2b_ban_days(), "jail": os.path.exists("/etc/fail2ban/jail.d/vps-guard.local")}


F2B_LOGS = ("/var/log/fail2ban.log.1", "/var/log/fail2ban.log")
_BAN_RE = re.compile(r"^(\d{4}-\d{2}-\d{2}) \d{2}:\d{2}:\d{2}.*\] Ban \S+", re.M)


def f2b_ban_days(days=7, paths=F2B_LOGS):
    """Jumlah IP baru yang diblokir fail2ban per tanggal (YYYY-MM-DD), dari log fail2ban, `days` hari terakhir."""
    since = time.strftime("%Y-%m-%d", time.localtime(time.time() - (days - 1) * 86400))
    out = {}
    for p in paths:
        try:
            with open(p, "rb") as f:
                f.seek(0, 2)
                f.seek(max(0, f.tell() - 8 * 1024 * 1024))  # cukup ekor log (maks 8 MB per berkas)
                txt = f.read().decode("utf-8", "replace")
        except OSError:
            continue
        for m in _BAN_RE.finditer(txt):
            d = m.group(1)
            if d >= since:
                out[d] = out.get(d, 0) + 1
    return out


# ---------------------------------------------------------------- Port & firewall
# Port yang memang wajar terbuka ke internet di VPS Gerbangku (selain port SSH dari sshd -T)
EXPECTED = {
    ("tcp", 80): "HTTP panel", ("tcp", 443): "HTTPS panel", ("tcp", 8088): "Panel",
    ("udp", 51820): "WireGuard", ("udp", 1701): "L2TP", ("udp", 500): "IPsec", ("udp", 4500): "IPsec NAT-T",
    ("udp", 9993): "ZeroTier", ("udp", 41641): "Tailscale",
}
# Port yang berbahaya bila terbuka ke internet
SENSITIVE = {27017: "MongoDB", 7557: L("GenieACS NBI (no login)", "GenieACS NBI (tanpa login)"), 3306: "MySQL", 5432: "PostgreSQL", 6379: "Redis",
             11211: "Memcached", 2375: "Docker API", 9200: "Elasticsearch"}
NOTE_LOCAL = L("Only from inside the VPS", "Hanya dari dalam VPS")
NOTE_INTERNAL = L("Internal network/VPN", "Jaringan internal/VPN")
NOTE_OPEN = L("Open to the internet; check whether it is needed", "Terbuka ke internet, periksa apakah memang perlu")
RE_PROC = re.compile(r'users:\(\("([^"]+)"')


def _addr(local):
    """'0.0.0.0:22' / '[::]:22' / '*:2128' / '10.0.0.1%wg0:53' → (alamat, iface, port)."""
    host, _, port = local.rpartition(":")
    iface = ""
    if "%" in host:
        host, iface = host.split("%", 1)
    return host.strip("[]"), iface, int(port) if port.isdigit() else 0


def _scope(host, iface):
    if host in ("*", "0.0.0.0", "::", ""):
        return "all"
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return "all"
    if ip.is_loopback:
        return "local"
    if iface or ip.is_private or ip in ipaddress.ip_network("100.64.0.0/10") or ip.is_link_local:
        return "internal"
    return "all"


def _ephemeral():
    try:
        a, b = read("/proc/sys/net/ipv4/ip_local_port_range").split()[:2]
        return int(a), int(b)
    except ValueError:
        return 32768, 60999


def listeners():
    code, out = run(["ss", "-H", "-ltnup"])
    lo, hi = _ephemeral()
    seen = {}
    for ln in out.splitlines():
        c = ln.split()
        if len(c) < 5:
            continue
        proto = "udp" if c[0].startswith("udp") else "tcp"
        host, iface, port = _addr(c[4])
        if not port:
            continue
        # Soket UDP klien (mis. SNMP NOC) terikat ke port acak di rentang ephemeral: bukan layanan
        if proto == "udp" and lo <= port <= hi and (proto, port) not in EXPECTED:
            continue
        m = RE_PROC.search(ln)
        proc = m.group(1) if m else ("kernel" if proto == "udp" else "")
        scope = _scope(host, iface)
        k = (proto, port)
        rank = {"all": 2, "internal": 1, "local": 0}
        cur = seen.get(k)
        if not cur or rank[scope] > rank[cur["scope"]]:
            seen[k] = {"proto": proto, "port": port, "addr": host + ("%" + iface if iface else ""), "proc": proc,
                       "scope": scope}
    return sorted(seen.values(), key=lambda x: (x["port"], x["proto"]))


def iptables_input():
    code, out = run(["iptables", "-S", "INPUT"])
    rules, policy = [], "ACCEPT"
    for ln in out.splitlines():
        if ln.startswith("-P INPUT"):
            policy = ln.split()[-1]
        elif ln.startswith("-A INPUT"):
            rules.append(ln)
    return {"ok": code == 0, "policy": policy, "rules": rules}


def _opt(rule, name):
    m = re.search(r"(?:^| )" + re.escape(name) + r" (\S+)", rule)
    return m.group(1) if m else None


def fw_verdict(fw, proto, port):
    """Perkiraan: apakah paket dari internet ke proto/port diterima INPUT? 'open' / 'blocked' / 'unknown'.

    Menelusuri aturan INPUT berurutan. Aturan yang dibatasi sumber (-s) atau interface (-i) tidak
    menentukan untuk internet. Lompatan ke chain lain (ufw, tailscale) dilewati; bila ada lompatan
    yang mungkin memblokir, hasilnya 'unknown'.
    """
    if not fw["ok"]:
        return "unknown"
    unsure = False
    for r in fw["rules"]:
        if " -i " in r or "--ctstate" in r or "--state" in r:
            continue
        src = _opt(r, "-s")
        if src and src not in ("0.0.0.0/0",):
            continue
        p = _opt(r, "-p")
        if p and p != proto:
            continue
        dp = _opt(r, "--dport")
        dps = _opt(r, "--dports")
        if dp:
            if ":" in dp:
                a, b = dp.split(":")
                if not (int(a or 0) <= port <= int(b or 65535)):
                    continue
            elif dp != str(port):
                continue
        elif dps:
            ok = False
            for part in dps.split(","):
                if ":" in part:
                    a, b = part.split(":")
                    ok = ok or int(a) <= port <= int(b)
                else:
                    ok = ok or part == str(port)
            if not ok:
                continue
        elif p and p not in ("tcp", "udp"):
            continue
        tgt = _opt(r, "-j")
        if tgt == "ACCEPT":
            return "open"
        if tgt in ("DROP", "REJECT"):
            return "blocked"
        if tgt and tgt.startswith("ufw"):
            unsure = True
    if unsure:
        return "unknown"
    return "open" if fw["policy"] == "ACCEPT" else "blocked"


def ports(ssh_ports, fw):
    out = []
    for x in listeners():
        if x["scope"] != "all":
            x["exposure"] = x["scope"]
            x["status"] = "ok"
            x["note"] = NOTE_LOCAL if x["scope"] == "local" else NOTE_INTERNAL
            out.append(x)
            continue
        v = fw_verdict(fw, x["proto"], x["port"])
        x["exposure"] = {"open": "internet", "blocked": "filtered", "unknown": "unknown"}[v]
        label = EXPECTED.get((x["proto"], x["port"]))
        if x["proto"] == "tcp" and x["port"] in ssh_ports:
            label = "SSH"
        x["essential"] = label or ""
        if v == "blocked":
            x["status"], x["note"] = "ok", L("Blocked by the VPS firewall", "Diblokir firewall VPS")
        elif label:
            x["status"], x["note"] = "ok", label
        elif x["port"] in SENSITIVE:
            sv = SENSITIVE[x["port"]]
            x["status"], x["note"] = "crit", L(pick(sv, "en") + " open to the internet", pick(sv, "id") + " terbuka ke internet")
        else:
            x["status"], x["note"] = "warn", NOTE_OPEN
        out.append(x)
    return out


# ---------------------------------------------------------------- Layanan
UNITS = [("ssh", "SSH"), ("gerbangku", L("Gerbangku panel", "Panel Gerbangku")), ("xl2tpd", "L2TP"), ("strongswan-starter", "IPsec"),
         ("ipsec", "IPsec"), ("wg-quick@wg0", "WireGuard"), ("zerotier-one", "ZeroTier"),
         ("mikrotik-monitor", "NOC Monitor"), ("genieacs-cwmp", "GenieACS CWMP"), ("genieacs-nbi", "GenieACS NBI"),
         ("genieacs-fs", "GenieACS FS"), ("genieacs-ui", "GenieACS UI"), ("mongod", "MongoDB"),
         ("fail2ban", "fail2ban"), ("unattended-upgrades", L("Automatic updates", "Pembaruan otomatis")), ("tailscaled", "Tailscale"),
         ("vps-guard", "VPS Guard")]
CORE = {"ssh", "gerbangku"}


def services():
    names = [u for u, _ in UNITS]
    code, out = run(["systemctl", "show", "-p", "Id,LoadState,ActiveState,SubState", "--"] + names)
    blocks = [b for b in out.strip().split("\n\n") if b.strip()]
    info = {}
    for b in blocks:
        d = dict(ln.split("=", 1) for ln in b.splitlines() if "=" in ln)
        info[d.get("Id", "").replace(".service", "")] = d
    res, seen_label = [], set()
    for u, label in UNITS:
        d = info.get(u) or {}
        if d.get("LoadState") != "loaded":
            continue
        key = pick(label, "en")
        if key in seen_label and d.get("ActiveState") != "active":
            continue  # IPsec: tampilkan satu saja
        seen_label.add(key)
        res.append({"unit": u, "label": label, "active": d.get("ActiveState", ""), "sub": d.get("SubState", "")})
    return res


# ---------------------------------------------------------------- Sistem
def osinfo():
    txt = read("/etc/os-release") or read("/usr/lib/os-release")
    m = re.search(r'^PRETTY_NAME="?([^"\n]+)', txt, re.M)
    return m.group(1) if m else "Linux"


def system():
    load = (read("/proc/loadavg").split() + ["0", "0", "0"])[:3]
    mem = {}
    for ln in read("/proc/meminfo").splitlines():
        k, _, v = ln.partition(":")
        mem[k] = int(v.split()[0]) * 1024 if v.split() else 0
    st = os.statvfs("/") if hasattr(os, "statvfs") else None
    disk_total = st.f_blocks * st.f_frsize if st else 0
    disk_used = (st.f_blocks - st.f_bfree) * st.f_frsize if st else 0
    up = float((read("/proc/uptime").split() or ["0"])[0])
    code, kern = run(["uname", "-r"])
    host = read("/etc/hostname").strip() or os.uname().nodename if hasattr(os, "uname") else ""
    return {"host": host, "os": osinfo(), "kernel": kern.strip(), "cpus": os.cpu_count() or 1,
            "load": [float(x) for x in load], "mem_total": mem.get("MemTotal", 0),
            "mem_used": mem.get("MemTotal", 0) - mem.get("MemAvailable", 0),
            "disk_total": disk_total, "disk_used": disk_used, "uptime": int(up),
            "reboot": os.path.exists("/var/run/reboot-required")}


def updates():
    code, out = run(["apt-get", "-s", "-o", "Debug::NoLocking=1", "upgrade"], timeout=120)
    if code != 0:
        return {"ok": False, "total": None, "security": None}
    inst = [ln for ln in out.splitlines() if ln.startswith("Inst ")]
    sec = [ln for ln in inst if "-security" in ln]
    return {"ok": True, "total": len(inst), "security": len(sec)}


# ---------------------------------------------------------------- Penilaian
def _n(x):
    return num(x, "id")


def checks(s, cfg=None):
    """Daftar "Perlu diperhatikan". Judul/rincian/saran berupa teks dua bahasa {"en", "id"}."""
    cfg = cfg or {}
    warn_fails = cfg.get("warn_ssh_fails", 1000)
    warn_disk = cfg.get("warn_disk", 85)
    warn_mem = cfg.get("warn_mem", 90)
    out = []

    # Dasbor hanya meringkas: tiap item menunjuk halaman tempat tindakannya ("page") dan bagian
    # yang disorot di sana ("focus"). Tombol tindakan hanya ada di halaman itu.
    at = {"page": "ssh", "focus": "sshd"}

    def add(level, title, detail="", hint="", action=None, focus=None):
        out.append({"level": level, "title": title, "detail": detail or "", "hint": hint or "", "action": action,
                    "page": at["page"], "focus": focus or at["focus"]})

    def banned():
        return f2b["banned"] if f2b["banned"] is not None else "?"

    c, f2b, ssh = s["sshd"], s["fail2ban"], s["ssh"]
    pw = c.get("passwordauthentication") == "yes"
    root = c.get("permitrootlogin") in ("yes",)
    f2b_act = {"action": "fail2ban_enable" if f2b.get("installed") else "fail2ban_install"}
    if not c.get("ok"):
        add("warn", L("SSH settings could not be read", "Pengaturan SSH tidak terbaca"),
            L("sshd -T failed to run", "sshd -T gagal dijalankan"))
    elif pw and root and not f2b["active"]:
        add("crit", L("Root can log in with a password and nothing protects it",
                      "Root bisa login dengan sandi tanpa pelindung"),
            L("%s failed password attempts in 24 hours from %s IPs, and fail2ban is not active."
              % (num(ssh["fails"], "en"), num(ssh["unique_ips"], "en")),
              "%s percobaan sandi gagal dalam 24 jam dari %s IP, dan fail2ban tidak aktif."
              % (_n(ssh["fails"]), _n(ssh["unique_ips"]))),
            L("Install fail2ban, or turn off password login once your SSH key is ready.",
              "Pasang fail2ban, atau matikan login sandi setelah kunci SSH siap."), f2b_act)
    elif pw and not f2b["active"]:
        add("warn", L("SSH password login is on without fail2ban", "Login SSH dengan sandi aktif tanpa fail2ban"),
            L("IPs guessing passwords are not blocked automatically.", "IP yang menebak sandi tidak diblokir otomatis."),
            L("Install fail2ban.", "Pasang fail2ban."), f2b_act)
    elif pw and ssh["fails"] > warn_fails:
        add("warn", L("Heavy SSH attacks even with fail2ban active", "Serangan SSH tinggi walau fail2ban aktif"),
            L("%s failed attempts in 24 hours (warning threshold %s); %s IPs currently blocked."
              % (num(ssh["fails"], "en"), num(warn_fails, "en"), banned()),
              "%s percobaan gagal dalam 24 jam (batas peringatan %s); %s IP sedang diblokir."
              % (_n(ssh["fails"]), _n(warn_fails), banned())),
            L("Turn off SSH password login once your SSH key is ready.",
              "Matikan login SSH dengan sandi bila kunci SSH sudah siap."),
            {"action": "ssh_password_off"} if c.get("root_keys", 0) > 0 else None)
    elif pw:
        add("ok", L("SSH login is protected by fail2ban", "Login SSH dilindungi fail2ban"),
            L("Password login is still on; %s IPs currently blocked." % banned(),
              "Login sandi masih aktif; %s IP sedang diblokir." % banned()))
    else:
        add("ok", L("SSH accepts keys only", "SSH hanya menerima kunci"),
            L("Password login is turned off.", "Login dengan sandi dimatikan."))
    if c.get("ok") and c.get("root_keys", 0) == 0 and not pw:
        add("warn", L("No SSH key for root", "Tidak ada kunci SSH root"),
            L("root's authorized_keys is empty.", "authorized_keys root kosong."))

    at.update(page="port", focus="ports")
    for p in s["ports"]:
        sg = p.get("suggest") or {}
        name = "Port %s/%s (%s)" % (p["port"], p["proto"].upper(), p["proc"] or "?")
        act = {"action": "close_port", "proto": p["proto"], "port": p["port"]}
        if p["status"] == "crit":
            add("crit", L(name + " is open to the internet", name + " terbuka ke internet"),
                L(pick(p["note"], "en") + ".", pick(p["note"], "id") + "."),
                L("This service should not be reachable from the internet. Close it to the internet.",
                  "Layanan ini tidak seharusnya terbuka ke internet. Tutup dari internet."), act,
                "port:%s:%s" % (p["proto"], p["port"]))
        elif sg.get("code") in ("suggest_close", "unused"):
            add("warn", L(name + " should be closed to the internet", name + " sebaiknya ditutup dari internet"),
                sg["text"], "", act, "port:%s:%s" % (p["proto"], p["port"]))
    watching = [p for p in s["ports"] if (p.get("suggest") or {}).get("code") == "watching"]
    if watching:
        add("info", L("%d open port%s under observation" % (len(watching), "" if len(watching) == 1 else "s"),
                      "%d port terbuka sedang diamati" % len(watching)),
            ", ".join("%s/%s (%s)" % (p["port"], p["proto"].upper(), p["proc"] or "?") for p in watching),
            L("Close/keep suggestions appear after 24 hours of observation.",
              "Saran tutup/biarkan muncul setelah 24 jam pengamatan."))
    if s["firewall"]["ok"] and s["firewall"]["policy"] == "ACCEPT":
        add("info", L("Firewall INPUT policy: ACCEPT", "Kebijakan firewall INPUT: ACCEPT"),
            L("Ports not blocked by a specific rule can be reached from the internet. "
              "The VPS provider's firewall is not visible from here.",
              "Port yang tidak diblokir aturan khusus bisa diakses dari internet. "
              "Firewall provider VPS tidak terlihat dari sini."))

    at.update(page="server", focus="services")
    bad = [x for x in s["services"] if x["active"] != "active" and x["unit"] != "vps-guard"]
    for x in bad:
        lvl = "crit" if x["unit"] in CORE or x["active"] == "failed" else "warn"
        failed = x["active"] == "failed"
        add(lvl, L("Service %s %s" % (pick(x["label"], "en"), "failed" if failed else "is not active"),
                   "Layanan %s %s" % (pick(x["label"], "id"), "gagal" if failed else "tidak aktif")),
            "%s: %s" % (x["unit"], x["active"] or "?"), "journalctl -u %s -n 50" % x["unit"])

    at.update(page="server", focus="system")
    u = s["updates"]
    if u.get("security"):
        add("warn", L("%d pending security update%s" % (u["security"], "" if u["security"] == 1 else "s"),
                      "%d pembaruan keamanan tertunda" % u["security"]),
            L("%d package%s can be upgraded." % (u["total"], "" if u["total"] == 1 else "s"),
              "%d paket bisa diperbarui." % u["total"]), "", {"action": "security_updates"})
    sy = s["system"]
    if sy["reboot"]:
        add("warn", L("VPS needs a reboot", "VPS perlu reboot"),
            L("Some kernel/library updates only take effect after a reboot.",
              "Ada pembaruan kernel/pustaka yang baru aktif setelah reboot."))
    if sy["disk_total"]:
        pct = sy["disk_used"] * 100 / sy["disk_total"]
        if pct >= warn_disk:
            add("crit" if pct >= 95 else "warn", L("Disk %d%% used" % pct, "Disk terpakai %d%%" % pct),
                L("Free space is running out.", "Sisa ruang hampir habis."))
    if sy["mem_total"] and sy["mem_used"] * 100 / sy["mem_total"] >= warn_mem:
        pm = sy["mem_used"] * 100 / sy["mem_total"]
        add("warn", L("RAM %d%% used" % pm, "RAM terpakai %d%%" % pm))
    at.update(page="ssh", focus="logins")
    new = [x for x in ssh["logins"] if x.get("new")]
    if new:
        add("warn", L("SSH login from a new IP", "Login SSH dari IP baru"), ", ".join(sorted({x["ip"] for x in new})),
            L("Make sure that login was really you.", "Pastikan login itu memang Anda."))
    if not out or all(x["level"] in ("ok", "info") for x in out):
        at.update(page="", focus="")
        add("ok", L("No urgent issues", "Tidak ada masalah mendesak"))
    order = {"crit": 0, "warn": 1, "info": 2, "ok": 3}
    out.sort(key=lambda x: order[x["level"]])
    crit = sum(1 for x in out if x["level"] == "crit")
    warn = sum(1 for x in out if x["level"] == "warn")
    score = max(0, 100 - crit * 25 - warn * 8)
    return out, score


# ---------------------------------------------------------------- IP login yang dikenal
class KnownIps:
    """IP yang pernah login SSH dengan sukses. Login pertama kali dijalankan menjadi patokan."""

    def __init__(self):
        self.path = os.path.join(DATA_DIR, "known-ips.json")
        try:
            with open(self.path) as f:
                self.d = json.load(f)
        except Exception:
            self.d = None  # belum ada patokan

    def mark(self, logins):
        now = int(time.time())
        first = self.d is None
        d = self.d or {}
        for x in logins:
            seen = d.get(x["ip"])
            if seen is None:
                d[x["ip"]] = x["ts"] if not first else 0  # 0 = patokan awal (bukan "baru")
                seen = d[x["ip"]]
            x["new"] = bool(seen) and x["ts"] >= seen and now - seen < DAY
        if d != self.d:
            self.d = d
            try:
                os.makedirs(DATA_DIR, exist_ok=True)
                tmp = self.path + ".tmp"
                with open(tmp, "w") as f:
                    json.dump(d, f)
                os.chmod(tmp, 0o600)
                os.replace(tmp, self.path)
            except OSError as e:
                log.warning("gagal menyimpan known-ips.json: %s", e)


# ---------------------------------------------------------------- Pengumpul berkala
class Collector(threading.Thread):
    EVERY = 60
    UPD_EVERY = 6 * 3600

    def __init__(self, firewall=None, usage=None, actions=None, settings=None):
        super().__init__(name="collector", daemon=True)
        self.snap = None
        self.lock = threading.Lock()
        self.known = KnownIps()
        self.fwall, self.usage, self.actions, self.settings = firewall, usage, actions, settings
        if settings:
            self.EVERY = settings.get("interval")
            self.UPD_EVERY = settings.get("apt_hours") * 3600
        self._upd = {"ok": False, "total": None, "security": None}
        self._upd_at = 0
        self._kick = threading.Event()

    def kick(self, refresh_updates=False):
        if refresh_updates:
            self._upd_at = 0
        self._kick.set()

    def collect(self):
        now = time.time()
        cfg = self.settings.all() if self.settings else {}
        if cfg:
            self.EVERY = cfg["interval"]
            self.UPD_EVERY = cfg["apt_hours"] * 3600
        if now - self._upd_at > self.UPD_EVERY:
            self._upd = updates()
            self._upd_at = now
        c = sshd_config()
        fw = iptables_input()
        ssh = parse_ssh(ssh_journal(), now)
        self.known.mark(ssh["logins"])
        plist = ports(set(c["ports"] or [22]), fw)
        closed = set(self.actions.closed()) if self.actions else set()
        keep = self.settings.keep_open() if self.settings else set()
        # Port terbuka ke internet (atau ditutup VPS Guard) diamati lewat penghitung firewall
        for p in plist:
            if (p["proto"], p["port"]) in keep and p["scope"] == "all" and not p.get("essential"):
                p.update(essential=L("Set in Settings", "Ditetapkan di Pengaturan"), status="ok",
                         note=L("Marked as must stay open in Settings", "Ditetapkan wajib terbuka di Pengaturan"))
            if (p["proto"], p["port"]) in closed:
                p.update(closed=True, exposure="filtered", status="ok",
                         note=L("Closed to the internet by VPS Guard", "Ditutup dari internet oleh VPS Guard"))
        watch = [(p["proto"], p["port"]) for p in plist if p["exposure"] in ("internet", "unknown") or p.get("closed")][:40]
        if self.fwall:
            try:
                self.fwall.apply(watch, closed, self.actions.blocked() if self.actions else [],
                                 cfg.get("trusted", []), cfg.get("act_kb", 4) * 1024)
                if self.usage:
                    self.usage.update(self.fwall.counters(), watch, now)
            except Exception:
                log.exception("firewall VPS Guard gagal diperbarui")
        for p in plist:
            if p["exposure"] in ("internet", "unknown") or p.get("closed"):
                u = self.usage.summary(p["proto"], p["port"], now) if self.usage else None
                if u is not None:
                    p["usage"] = u
                    p["suggest"] = usage_mod.suggest(p, u, p.get("essential", ""), cfg.get("min_obs_hours", 24) * 3600)
                    code = p["suggest"]["code"]
                    if p["status"] != "crit" and code in ("suggest_close", "unused", "watching"):
                        p["status"] = "warn"
                    elif p["status"] == "warn" and code == "used":
                        p["status"] = "ok"
        s = {"at": int(now), "ssh": ssh, "sshd": c, "fail2ban": fail2ban(), "firewall": fw, "ports": plist,
             "services": services(), "system": system(), "updates": dict(self._upd, at=int(self._upd_at))}
        s["checks"], s["score"] = checks(s, cfg)
        s["firewall"] = {"ok": fw["ok"], "policy": fw["policy"], "rules": len(fw["rules"]),
                         "guard": bool(self.fwall and self.fwall.ok.get("iptables")),
                         "connbytes": bool(self.fwall and self.fwall.connbytes)}
        return s

    def run(self):
        # Putaran pertama tanpa cek apt (bisa belasan detik) supaya dasbor cepat tampil;
        # cek apt menyusul di putaran kedua, 15 detik kemudian
        self._upd_at = time.time()
        first = True
        while True:
            wait = self.EVERY
            try:
                s = self.collect()
                with self.lock:
                    self.snap = s
            except Exception:
                log.exception("pengumpulan data gagal, dicoba lagi 10 detik lagi")
                wait = 10
            if first and self.snap is not None:
                first = False
                self._upd_at = 0
                wait = 15
            self._kick.wait(wait)
            self._kick.clear()

    def get(self):
        with self.lock:
            return self.snap
