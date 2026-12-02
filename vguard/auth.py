"""Login mode mandiri: satu akun admin, sandi PBKDF2, sesi di memori, batas percobaan login per IP."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from collections import deque

from .util import DATA_DIR, log

ITER = 160000
CONF = os.path.join(DATA_DIR, "auth.json")
SESSION_HOURS = 12


def hash_pw(pw):
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, ITER)
    return "pbkdf2_sha256$%d$%s$%s" % (ITER, base64.b64encode(salt).decode(), base64.b64encode(dk).decode())


def verify_pw(pw, stored):
    try:
        algo, it, salt, dk = stored.split("$")
        calc = hashlib.pbkdf2_hmac("sha256", pw.encode(), base64.b64decode(salt), int(it))
        return algo == "pbkdf2_sha256" and hmac.compare_digest(calc, base64.b64decode(dk))
    except Exception:
        return False


def gen_password(n=14):
    a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
    return "".join(secrets.choice(a) for _ in range(n))


def load_or_init():
    """Akun admin mandiri. Pemasangan pertama membuat sandi acak di data/INITIAL_PASSWORD.txt."""
    try:
        with open(CONF) as f:
            return json.load(f)
    except Exception:
        pass
    pw = gen_password()
    d = {"user": "admin", "hash": hash_pw(pw)}
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(CONF, "w") as f:
        json.dump(d, f)
    os.chmod(CONF, 0o600)
    p = os.path.join(DATA_DIR, "INITIAL_PASSWORD.txt")
    with open(p, "w") as f:
        f.write("VPS Guard — login awal\n  user: admin\n  sandi: %s\n" % pw)
    os.chmod(p, 0o600)
    log.info("akun admin dibuat; sandi awal di %s", p)
    return d


class Sessions:
    def __init__(self):
        self.items = {}
        self.lock = threading.Lock()

    def create(self, user):
        tok = secrets.token_urlsafe(32)
        with self.lock:
            self.items[hashlib.sha256(tok.encode()).hexdigest()] = {"user": user, "exp": time.time() + SESSION_HOURS * 3600,
                                                                    "csrf": secrets.token_urlsafe(24)}
        return tok

    def get(self, tok):
        if not tok:
            return None
        h = hashlib.sha256(tok.encode()).hexdigest()
        with self.lock:
            s = self.items.get(h)
            if s and s["exp"] > time.time():
                return dict(s)
            self.items.pop(h, None)
        return None

    def drop(self, tok):
        with self.lock:
            self.items.pop(hashlib.sha256((tok or "").encode()).hexdigest(), None)


class Limiter:
    """Maks 5 gagal / 10 menit per IP → diblok 15 menit."""

    def __init__(self):
        self.fails, self.blocked, self.lock = {}, {}, threading.Lock()

    def blocked_for(self, ip):
        with self.lock:
            return max(0, int(self.blocked.get(ip, 0) - time.time()))

    def fail(self, ip):
        now = time.time()
        with self.lock:
            dq = self.fails.setdefault(ip, deque())
            dq.append(now)
            while dq and dq[0] < now - 600:
                dq.popleft()
            if len(dq) >= 5:
                self.blocked[ip] = now + 900
                dq.clear()

    def ok(self, ip):
        with self.lock:
            self.fails.pop(ip, None)
