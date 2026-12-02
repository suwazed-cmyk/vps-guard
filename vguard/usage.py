"""Riwayat pemakaian port dari penghitung firewall, dan saran tutup/biarkan berdasarkan bukti.

Disimpan per jam selama 7 hari di data/usage.json:
  vpn_new / pub_new : koneksi baru dari privat/VPN dan dari internet
  vpn_act / pub_act : paket lalu lintas nyata (koneksi > 4 KB) dari privat/VPN dan dari internet
"""
import json
import os
import time

from .i18n import L, dur, num, pick
from .util import DATA_DIR, log

KEEP = 7 * 86400
MIN_OBS = 24 * 3600
PATH = os.path.join(DATA_DIR, "usage.json")
FIELDS = ("vpn_new", "pub_new", "vpn_act", "pub_act")


def _k(proto, port):
    return "%s:%d" % (proto, port)


class Usage:
    def __init__(self):
        try:
            with open(PATH) as f:
                self.d = json.load(f)
        except Exception:
            self.d = {}
        self.d.setdefault("since", {})
        self.d.setdefault("hours", {})
        self.d.setdefault("last", {})

    def save(self):
        try:
            os.makedirs(DATA_DIR, exist_ok=True)
            tmp = PATH + ".tmp"
            with open(tmp, "w") as f:
                json.dump(self.d, f, separators=(",", ":"))
            os.chmod(tmp, 0o600)
            os.replace(tmp, PATH)
        except OSError as e:
            log.warning("gagal menyimpan usage.json: %s", e)

    def update(self, counters, watched, now=None):
        """counters: {(proto,port): {vpn_new, all_new, vpn_act, all_act}} — nilai kumulatif dari firewall."""
        now = now or time.time()
        hour = int(now // 3600 * 3600)
        for proto, port in watched:
            self.d["since"].setdefault(_k(proto, port), int(now))
        for (proto, port), c in counters.items():
            k = _k(proto, port)
            cur = {"vpn_new": c["vpn_new"], "pub_new": max(0, c["all_new"] - c["vpn_new"]),
                   "vpn_act": c["vpn_act"], "pub_act": max(0, c["all_act"] - c["vpn_act"])}
            last = self.d["last"].get(k)
            if last is None:
                self.d["last"][k] = cur
                continue
            delta = {}
            for f in FIELDS:
                v = cur[f] - last.get(f, 0)
                delta[f] = cur[f] if v < 0 else v  # penghitung di-reset (chain dibangun ulang)
            self.d["last"][k] = cur
            hrs = self.d["hours"].setdefault(k, [])
            if hrs and hrs[-1][0] == hour:
                for i, f in enumerate(FIELDS):
                    hrs[-1][i + 1] += delta[f]
            else:
                hrs.append([hour] + [delta[f] for f in FIELDS])
        cut = now - KEEP
        for k in list(self.d["hours"]):
            self.d["hours"][k] = [h for h in self.d["hours"][k] if h[0] >= cut]
        self.save()

    def summary(self, proto, port, now=None):
        now = now or time.time()
        k = _k(proto, port)
        since = self.d["since"].get(k)
        tot = dict.fromkeys(FIELDS, 0)
        for h in self.d["hours"].get(k, []):
            for i, f in enumerate(FIELDS):
                tot[f] += h[i + 1]
        tot["observed"] = int(now - since) if since else 0
        return tot


def suggest(p, u, essential, min_obs=MIN_OBS):
    """Saran untuk satu port yang terbuka ke internet. Mengembalikan dict {code, text, close}.

    code: essential | used | suggest_close | unused | watching | closed
    text: teks dua bahasa {"en", "id"}
    """
    if p.get("closed"):
        return {"code": "closed", "close": False,
                "text": L("Closed to the internet by VPS Guard; VPN/internal network still works.",
                          "Ditutup dari internet oleh VPS Guard; VPN/jaringan internal tetap bisa.")}
    if essential:
        return {"code": "essential", "close": False,
                "text": L("Must stay open: " + pick(essential, "en"), "Wajib terbuka: " + pick(essential, "id"))}
    obs_h = u["observed"] / 3600
    if u["pub_act"] > 0:
        return {"code": "used", "close": False,
                "text": L("Real traffic from the internet (%s packets in %s). Don't close it unless you are sure."
                          % (num(u["pub_act"], "en"), dur(u["observed"], "en")),
                          "Ada lalu lintas nyata dari internet (%s paket dalam %s). Jangan ditutup kecuali Anda yakin."
                          % (num(u["pub_act"], "id"), dur(u["observed"], "id")))}
    if u["observed"] < min_obs:
        return {"code": "watching", "close": False,
                "text": L("Still observing (%d of %d hours). A suggestion appears once there is enough data."
                          % (obs_h, min_obs // 3600),
                          "Masih diamati (%d dari %d jam). Saran muncul setelah cukup data." % (obs_h, min_obs // 3600))}
    if u["vpn_new"] > 0 or u["vpn_act"] > 0:
        return {"code": "suggest_close", "close": True,
                "text": L("Suggested: close. Last %s: %s connections from VPN/internal network, 0 real traffic from "
                          "the internet (%s scanner knocks)."
                          % (dur(u["observed"], "en"), num(u["vpn_new"], "en"), num(u["pub_new"], "en")),
                          "Disarankan tutup. %s: %s koneksi dari VPN/jaringan internal, 0 lalu lintas nyata dari "
                          "internet (%s ketukan pemindai)."
                          % (dur(u["observed"], "id").capitalize(), num(u["vpn_new"], "id"), num(u["pub_new"], "id")))}
    return {"code": "unused", "close": True,
            "text": L("Unused for %s (0 real traffic). Safe to close to the internet; the service keeps running on the VPS."
                      % dur(u["observed"], "en"),
                      "Tidak dipakai selama %s (0 lalu lintas nyata). Aman ditutup dari internet; layanan di VPS tetap jalan."
                      % dur(u["observed"], "id"))}
