"""Mode aplikasi panel Gerbangku: login dari panel (header bertanda tangan HMAC).

Aktif hanya bila ada data/panel-link.json (ditulis panel saat aplikasi dipasang dari menu Aplikasi).
Tanpa file itu VPS Guard berjalan mandiri dengan login sendiri.
"""
import hashlib
import hmac
import json
import os
import threading
import time

from .util import DATA_DIR

LINK_PATH = os.path.join(DATA_DIR, "panel-link.json")
_cache = {"mtime": None, "link": None}
_lock = threading.Lock()


def link():
    try:
        mt = os.path.getmtime(LINK_PATH)
    except OSError:
        return None
    with _lock:
        if _cache["mtime"] != mt:
            try:
                with open(LINK_PATH) as f:
                    d = json.load(f)
                _cache["link"] = d if isinstance(d, dict) and d.get("url") and d.get("key") else None
            except Exception:
                _cache["link"] = None
            _cache["mtime"] = mt
        return _cache["link"]


def _sig(key, msg):
    return hmac.new(str(key).encode(), msg.encode(), hashlib.sha256).hexdigest()


def user_of(headers):
    """Nama pengguna panel bila header login panel sah (HMAC, maksimal 60 detik)."""
    lk = link()
    if not lk:
        return None
    u = headers.get("X-Gerbangku-User", "")
    t = headers.get("X-Gerbangku-Time", "")
    s = headers.get("X-Gerbangku-Sig", "")
    if not u or not t or not s:
        return None
    try:
        if abs(time.time() - int(t)) > 60:
            return None
    except ValueError:
        return None
    return u if hmac.compare_digest(s, _sig(lk["key"], u + "\n" + t)) else None
