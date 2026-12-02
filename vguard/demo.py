"""Data contoh untuk --demo (uji tampilan & tangkapan layar).

Semua alamat memakai rentang dokumentasi (RFC 5737: 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24),
bukan data VPS sungguhan. Data dilewatkan ke fungsi penilaian yang sama dengan mode asli.
"""
import random
import time

from .collect import NOTE_LOCAL, NOTE_OPEN, checks, parse_ssh
from .i18n import L
from .usage import suggest


def _ssh_lines(now):
    rnd = random.Random(7)
    attackers = ["203.0.113.%d" % i for i in (17, 45, 88, 120, 201)] + ["198.51.100.%d" % i for i in (9, 33, 77)]
    users = ["root"] * 8 + ["admin", "ubuntu", "test", "deploy", "oracle", "guest", "user"]
    lines = []
    for h in range(24):
        n = 60 + int(140 * (1 + rnd.random()) * (1.6 if 18 <= (h + 6) % 24 <= 23 else 1))
        for _ in range(n):
            ts = now - (23 - h) * 3600 - rnd.random() * 3600
            u = rnd.choice(users)
            inv = "" if u == "root" else "invalid user "
            lines.append("%.6f vps sshd[1]: Failed password for %s%s from %s port %d ssh2" % (
                ts, inv, u, rnd.choice(attackers), rnd.randint(30000, 60000)))
    lines.append("%.6f vps sshd[1]: Accepted publickey for root from 192.0.2.10 port 50122 ssh2" % (now - 5400))
    lines.append("%.6f vps sshd[1]: Accepted password for root from 192.0.2.10 port 50123 ssh2" % (now - 3000))
    lines.append("%.6f vps sshd[1]: Accepted password for root from 198.51.100.200 port 41001 ssh2" % (now - 900))
    lines.sort()
    return lines


def _days(now, counts):
    """{tanggal: jumlah} untuk len(counts) hari terakhir (paling lama dulu)."""
    n = len(counts)
    return {time.strftime("%Y-%m-%d", time.localtime(now - (n - 1 - i) * 86400)): c for i, c in enumerate(counts) if c}


def snapshot():
    now = time.time()
    ssh = parse_ssh(_ssh_lines(now), now)
    for x in ssh["logins"]:
        x["new"] = x["ip"] == "198.51.100.200"
    P = lambda proto, port, addr, proc, scope, exposure, status, note: dict(  # noqa: E731
        proto=proto, port=port, addr=addr, proc=proc, scope=scope, exposure=exposure, status=status, note=note)
    s = {
        "at": int(now),
        "ssh": ssh,
        "sshd": {"ok": True, "ports": [22], "permitrootlogin": "yes", "passwordauthentication": "yes",
                 "pubkeyauthentication": "yes", "root_keys": 1},
        "fail2ban": {"active": True, "installed": True, "banned": 2, "ips": ["198.51.100.9", "2001:db8:85a3::8a2e:370:7334"],
                     "total": 214, "days": _days(now, [31, 44, 27, 38, 22, 35, 17])},
        "firewall": {"ok": True, "policy": "ACCEPT", "rules": 4},
        "ports": [
            P("tcp", 22, "0.0.0.0", "sshd", "all", "internet", "ok", "SSH"),
            P("tcp", 80, "0.0.0.0", "node", "all", "internet", "ok", "HTTP panel"),
            P("tcp", 443, "0.0.0.0", "node", "all", "internet", "ok", "HTTPS panel"),
            P("udp", 1701, "0.0.0.0", "xl2tpd", "all", "internet", "ok", "L2TP"),
            P("tcp", 2125, "127.0.0.1", "python3", "local", "local", "ok", NOTE_LOCAL),
            P("tcp", 2126, "127.0.0.1", "node", "local", "local", "ok", NOTE_LOCAL),
            P("tcp", 2128, "*", "node", "all", "internet", "warn", NOTE_OPEN),
            P("tcp", 2129, "*", "node", "all", "internet", "warn", NOTE_OPEN),
            P("tcp", 8088, "0.0.0.0", "node", "all", "internet", "ok", "Panel"),
            P("tcp", 27017, "127.0.0.1", "mongod", "local", "local", "ok", NOTE_LOCAL),
            P("udp", 51820, "0.0.0.0", "kernel", "all", "internet", "ok", "WireGuard"),
        ],
        "services": [
            {"unit": "ssh", "label": "SSH", "active": "active", "sub": "running"},
            {"unit": "gerbangku", "label": L("Gerbangku panel", "Panel Gerbangku"), "active": "active", "sub": "running"},
            {"unit": "xl2tpd", "label": "L2TP", "active": "active", "sub": "running"},
            {"unit": "strongswan-starter", "label": "IPsec", "active": "active", "sub": "running"},
            {"unit": "wg-quick@wg0", "label": "WireGuard", "active": "active", "sub": "exited"},
            {"unit": "mikrotik-monitor", "label": "NOC Monitor", "active": "active", "sub": "running"},
            {"unit": "genieacs-cwmp", "label": "GenieACS CWMP", "active": "active", "sub": "running"},
            {"unit": "genieacs-ui", "label": "GenieACS UI", "active": "active", "sub": "running"},
            {"unit": "mongod", "label": "MongoDB", "active": "active", "sub": "running"},
            {"unit": "unattended-upgrades", "label": L("Automatic updates", "Pembaruan otomatis"), "active": "active", "sub": "running"},
            {"unit": "vps-guard", "label": "VPS Guard", "active": "active", "sub": "running"},
        ],
        "system": {"host": "vps-contoh", "os": "Ubuntu 22.04.5 LTS", "kernel": "5.15.0-100-generic", "cpus": 2,
                   "load": [0.08, 0.12, 0.10], "mem_total": 4 * 1024 ** 3, "mem_used": int(1.4 * 1024 ** 3),
                   "disk_total": 40 * 1024 ** 3, "disk_used": int(13.2 * 1024 ** 3), "uptime": 3 * 86400 + 7200,
                   "reboot": False},
        "updates": {"ok": True, "total": 6, "security": 2, "at": int(now - 3600)},
    }
    # Contoh pemakaian port (hasil penghitung firewall) → saran berbasis bukti
    U = {
        2128: {"vpn_new": 18342, "pub_new": 214, "vpn_act": 96120, "pub_act": 0, "observed": 3 * 86400},
        2129: {"vpn_new": 0, "pub_new": 37, "vpn_act": 0, "pub_act": 0, "observed": 3 * 86400},
        8088: {"vpn_new": 12, "pub_new": 5230, "vpn_act": 80, "pub_act": 44100, "observed": 3 * 86400},
    }
    for p in s["ports"]:
        if p["exposure"] == "internet":
            u = U.get(p["port"], {"vpn_new": 0, "pub_new": 3000, "vpn_act": 0, "pub_act": 9000, "observed": 3 * 86400})
            p["essential"] = p["note"] if p["status"] == "ok" else ""
            p["usage"] = u
            p["suggest"] = suggest(p, u, p["essential"], 24 * 3600)
    s["firewall"]["guard"] = True
    s["firewall"]["connbytes"] = True
    s["checks"], s["score"] = checks(s)
    return s


def extra():
    from .app import ACTION_NAMES
    now = int(time.time())
    return {"blocked": [{"ip": "203.0.113.120", "at": now - 7200}], "closed": [], "job": {},
            "history": [{"ts": now - 7200, "user": "admin", "ip": "192.0.2.10", "action": ACTION_NAMES["block_ip"],
                         "detail": "203.0.113.120", "ok": True}],
            "block_days": _days(now, [0, 1, 0, 0, 2, 0, 1])}
