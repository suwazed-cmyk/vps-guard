"""Pengaturan VPS Guard yang bisa diubah dari dasbor (data/settings.json), dengan validasi ketat."""
import ipaddress
import json
import os
import threading

from .i18n import L, LError
from .util import DATA_DIR, log

PATH = os.path.join(DATA_DIR, "settings.json")

# kunci: (bawaan, jenis, min, maks, label dua bahasa)
SPEC = {
    # fail2ban (SSH)
    "f2b_maxretry": (5, int, 2, 20, L("Failed passwords before blocking", "Salah sandi sebelum diblokir")),
    "f2b_findtime": (10, int, 1, 1440, L("Within (minutes)", "Dalam rentang (menit)")),
    "f2b_bantime": (60, int, 5, 10080, L("First block duration (minutes)", "Lama blokir pertama (menit)")),
    "f2b_increment": (True, bool, None, None, L("Block longer for repeat offenders", "Lama blokir naik bila mengulang")),
    "f2b_maxtime": (168, int, 1, 8760, L("Maximum block duration (hours)", "Lama blokir maksimum (jam)")),
    # IP & jaringan tepercaya
    "trusted": ([], "nets", None, 50, L("Trusted IPs/networks", "IP/jaringan tepercaya")),
    # Port
    "keep_open": ([], "ports", None, 50, L("Ports always treated as must stay open", "Port yang selalu dianggap wajib terbuka")),
    "min_obs_hours": (24, int, 1, 720, L("Observation time before suggesting (hours)", "Lama pengamatan sebelum saran (jam)")),
    "act_kb": (4, int, 1, 1024, L("Real traffic threshold (KB per connection)", "Batas lalu lintas nyata (KB per koneksi)")),
    # Peringatan
    "warn_ssh_fails": (1000, int, 10, 1000000, L("SSH attack warning when failed attempts in 24 hours exceed", "Peringatan serangan SSH bila percobaan gagal 24 jam lebih dari")),
    "warn_disk": (85, int, 50, 99, L("Disk warning (%)", "Peringatan disk (%)")),
    "warn_mem": (90, int, 50, 99, L("RAM warning (%)", "Peringatan RAM (%)")),
    # Pengumpulan
    "interval": (60, int, 30, 600, L("Data collection interval (seconds)", "Interval pengumpulan data (detik)")),
    "apt_hours": (6, int, 1, 48, L("Check apt updates every (hours)", "Cek pembaruan apt tiap (jam)")),
}


class SettingsError(LError, ValueError):
    """Nilai pengaturan salah; pesan dua bahasa."""


def _net(x):
    x = str(x).strip()
    if not x:
        raise SettingsError("Empty address", "Alamat kosong")
    try:
        n = ipaddress.ip_network(x, strict=False)
    except ValueError:
        raise SettingsError("Not a valid IP/network: %s" % x, "Bukan IP/jaringan yang valid: %s" % x)
    if n.prefixlen < (8 if n.version == 4 else 32):
        raise SettingsError("Network too wide: %s" % x, "Jaringan terlalu luas: %s" % x)
    return str(n) if n.num_addresses > 1 else str(n.network_address)


def _port(x):
    s = str(x).strip().lower()
    num, _, proto = s.partition("/")
    proto = proto or "tcp"
    if proto not in ("tcp", "udp") or not num.isdigit() or not (0 < int(num) < 65536):
        raise SettingsError("Wrong port format: %s (e.g. 2128 or 2129/tcp or 1194/udp)" % x,
                            "Format port salah: %s (contoh 2128 atau 2129/tcp atau 1194/udp)" % x)
    return "%d/%s" % (int(num), proto)


def validate(raw):
    out = {}
    for k, (dflt, typ, lo, hi, label) in SPEC.items():
        if k not in raw:
            continue
        v = raw[k]
        if typ is bool:
            out[k] = bool(v)
        elif typ is int:
            try:
                v = int(v)
            except (TypeError, ValueError):
                raise SettingsError("%s must be a number" % label["en"], "%s harus angka" % label["id"])
            if not (lo <= v <= hi):
                raise SettingsError("%s must be %d–%d" % (label["en"], lo, hi), "%s harus %d–%d" % (label["id"], lo, hi))
            out[k] = v
        else:
            items = v if isinstance(v, list) else str(v).replace(",", "\n").split("\n")
            items = [x for x in (str(i).strip() for i in items) if x]
            if len(items) > hi:
                raise SettingsError("%s: at most %d lines" % (label["en"], hi), "%s maksimal %d baris" % (label["id"], hi))
            conv = _net if typ == "nets" else _port
            out[k] = sorted(set(conv(x) for x in items), key=lambda z: (len(z), z))
    return out


class Settings:
    def __init__(self):
        self.lock = threading.Lock()
        self.d = {k: v[0] for k, v in SPEC.items()}
        try:
            with open(PATH) as f:
                self.d.update(validate(json.load(f)))
        except FileNotFoundError:
            pass
        except Exception as e:
            log.warning("settings.json tidak terbaca, memakai bawaan: %s", e)

    def get(self, k):
        return self.d[k]

    def all(self):
        with self.lock:
            return dict(self.d)

    def update(self, raw):
        new = validate(raw)
        with self.lock:
            old = dict(self.d)
            self.d.update(new)
            os.makedirs(DATA_DIR, exist_ok=True)
            tmp = PATH + ".tmp"
            with open(tmp, "w") as f:
                json.dump(self.d, f, indent=1)
            os.chmod(tmp, 0o600)
            os.replace(tmp, PATH)
            return {k: (old[k], self.d[k]) for k in new if old[k] != self.d[k]}

    @staticmethod
    def spec():
        return {k: {"default": v[0], "label": v[4], "min": v[2], "max": v[3],
                    "type": v[1] if isinstance(v[1], str) else v[1].__name__} for k, v in SPEC.items()}

    def keep_open(self):
        out = set()
        for x in self.d["keep_open"]:
            n, p = x.split("/")
            out.add((p, int(n)))
        return out
