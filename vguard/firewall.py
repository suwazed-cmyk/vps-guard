"""Chain firewall milik VPS Guard (VPSGUARD) di iptables & ip6tables.

Isi chain, berurutan:
  1. lalu lintas loopback dilewatkan
  2. IP yang diblokir admin → DROP
  3. PENGHITUNG (tanpa target, tidak memblokir): untuk tiap port yang terbuka ke internet dihitung
       - koneksi baru (ctstate NEW), dan
       - lalu lintas nyata: paket dari koneksi yang sudah mengirim > 4 KB (connbytes),
     masing-masing dari jaringan privat/VPN dan dari semua sumber (internet = semua − privat).
     Bot pemindai hanya mengetuk port, jadi hampir tidak pernah tercatat sebagai lalu lintas nyata.
  4. Port yang ditutup admin: sumber privat/VPN dilewatkan, sisanya DROP.
Semua aturan diberi komentar "vg:..." dan bisa dihapus bersih (chain dihapus).
"""
import hashlib
import re

from .util import log, run

CHAIN = "VPSGUARD"
PRIV4 = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10"]
PRIV6 = ["fc00::/7", "fe80::/10"]
ACT_BYTES = 4096
FAMS = (("iptables", PRIV4, 4), ("ip6tables", PRIV6, 6))


def _ipt(tool, args):
    return run([tool, "-w", "5"] + args, timeout=20)


def _is_v6(ip):
    return ":" in ip


def build(fam, watch, closed, blocked, connbytes=True, trusted=(), act_bytes=ACT_BYTES):
    """Daftar aturan (list argumen) untuk satu keluarga alamat.

    trusted: IP/jaringan tepercaya dari Pengaturan; dihitung sebagai "VPN/internal" dan boleh melewati port yang ditutup.
    """
    tool, priv, v = fam
    priv = list(priv) + [t for t in trusted if _is_v6(t) == (v == 6)]
    R = [["-i", "lo", "-j", "RETURN"]]
    for ip in blocked:
        if _is_v6(ip) == (v == 6):
            R.append(["-s", ip, "-m", "comment", "--comment", "vg:block", "-j", "DROP"])
    for proto, port in watch:
        base = ["-p", proto, "--dport", str(port)]
        tag = "vg:obs:%s:%d" % (proto, port)
        for net in priv:
            R.append(base + ["-s", net, "-m", "conntrack", "--ctstate", "NEW", "-m", "comment", "--comment", tag + ":vpn:new"])
        R.append(base + ["-m", "conntrack", "--ctstate", "NEW", "-m", "comment", "--comment", tag + ":all:new"])
        if connbytes:
            cb = ["-m", "connbytes", "--connbytes", "%d:" % act_bytes, "--connbytes-dir", "original", "--connbytes-mode", "bytes"]
            for net in priv:
                R.append(base + ["-s", net] + cb + ["-m", "comment", "--comment", tag + ":vpn:act"])
            R.append(base + cb + ["-m", "comment", "--comment", tag + ":all:act"])
    for proto, port in closed:
        base = ["-p", proto, "--dport", str(port)]
        for net in priv:
            R.append(base + ["-s", net, "-j", "RETURN"])
        R.append(base + ["-m", "comment", "--comment", "vg:close:%s:%d" % (proto, port), "-j", "DROP"])
    return R


class Firewall:
    def __init__(self):
        self.rev = {}
        self.connbytes = True
        self.ok = {"iptables": None, "ip6tables": None}

    def apply(self, watch, closed, blocked, trusted=(), act_bytes=ACT_BYTES):
        """Bangun ulang chain bila isinya berubah, dan pastikan INPUT melompat ke chain di urutan pertama."""
        watch = sorted(set(watch))
        closed = sorted(set(closed))
        blocked = sorted(set(blocked))
        trusted = sorted(set(trusted))
        for fam in FAMS:
            tool = fam[0]
            rules = build(fam, watch, closed, blocked, self.connbytes, trusted, act_bytes)
            h = hashlib.sha1(repr(rules).encode()).hexdigest()[:12]
            code, out = _ipt(tool, ["-S", CHAIN])
            have = code == 0 and ("vg:rev:" + h) in out
            if not have:
                if code != 0:
                    c, _ = _ipt(tool, ["-N", CHAIN])
                    if c != 0:
                        self.ok[tool] = False
                        continue
                _ipt(tool, ["-F", CHAIN])
                failed = 0
                for r in rules:
                    c, _ = _ipt(tool, ["-A", CHAIN] + r)
                    if c != 0:
                        failed += 1
                        if "connbytes" in r and self.connbytes:
                            # Modul connbytes tidak ada: lanjut tanpa hitungan lalu lintas nyata
                            log.warning("%s: connbytes tidak tersedia, hanya menghitung koneksi baru", tool)
                            self.connbytes = False
                            return self.apply(watch, closed, blocked, trusted, act_bytes)
                _ipt(tool, ["-A", CHAIN, "-m", "comment", "--comment", "vg:rev:" + h])
                if failed:
                    log.warning("%s: %d aturan VPS Guard gagal dipasang", tool, failed)
                log.info("%s: chain %s diperbarui (%d aturan)", tool, CHAIN, len(rules))
            self._jump_first(tool)
            self.ok[tool] = True

    def _jump_first(self, tool):
        code, out = _ipt(tool, ["-S", "INPUT"])
        lines = [ln for ln in out.splitlines() if ln.startswith("-A INPUT")]
        jump = "-A INPUT -j " + CHAIN
        if lines and lines[0] == jump:
            return
        while (_ipt(tool, ["-D", "INPUT", "-j", CHAIN])[0]) == 0:
            pass
        _ipt(tool, ["-I", "INPUT", "1", "-j", CHAIN])

    def remove(self):
        for tool, _, _ in FAMS:
            while _ipt(tool, ["-D", "INPUT", "-j", CHAIN])[0] == 0:
                pass
            _ipt(tool, ["-F", CHAIN])
            _ipt(tool, ["-X", CHAIN])

    @staticmethod
    def counters():
        """{(proto, port): {"vpn_new","all_new","vpn_act","all_act"}} dijumlah dari iptables + ip6tables."""
        out = {}
        for tool, _, _ in FAMS:
            code, txt = _ipt(tool, ["-L", CHAIN, "-n", "-v", "-x"])
            if code != 0:
                continue
            for ln in txt.splitlines():
                m = re.search(r"/\* vg:obs:(tcp|udp):(\d+):(vpn|all):(new|act) \*/", ln)
                if not m:
                    continue
                parts = ln.split()
                try:
                    pk = int(parts[0])
                except (ValueError, IndexError):
                    continue
                k = (m.group(1), int(m.group(2)))
                d = out.setdefault(k, {"vpn_new": 0, "all_new": 0, "vpn_act": 0, "all_act": 0})
                d[m.group(3) + "_" + m.group(4)] += pk
        return out
