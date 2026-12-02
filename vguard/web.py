"""Server HTTP (stdlib): halaman dasbor, API status (hanya baca), login mandiri atau lewat panel."""
import gzip
import hashlib
import json
import mimetypes
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import auth, panel
from .i18n import L, lang_of, pick
from .util import START_TS, STATIC_DIR, VERSION, log

COOKIE = "vg_session"
MAX_BODY = 16 * 1024

E_LOGIN = L("Not logged in", "Belum login")
E_NONE = L("Not found", "Tidak ada")
E_SERVER = L("Server error", "Kesalahan server")
E_BIG = L("Too large", "Terlalu besar")


class Static:
    def __init__(self):
        self.cache = {}

    def get(self, name):
        if "/" in name or name.startswith(".") or not name:
            return None
        path = os.path.join(STATIC_DIR, name)
        try:
            mt = os.path.getmtime(path)
        except OSError:
            return None
        c = self.cache.get(name)
        if c and c["mtime"] == mt:
            return c
        with open(path, "rb") as f:
            data = f.read()
        ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
        if name.endswith(".js"):
            ctype = "application/javascript"
        if ctype.startswith("text/") or ctype in ("application/javascript", "image/svg+xml"):
            ctype += "; charset=utf-8"
        c = {"data": data, "gz": gzip.compress(data, 6), "etag": '"%s"' % hashlib.md5(data).hexdigest()[:16],
             "ctype": ctype, "mtime": mt}
        self.cache[name] = c
        return c


def make_handler(app):
    static = Static()

    class H(BaseHTTPRequestHandler):
        server_version = "VPSGuard/" + VERSION
        sys_version = ""
        protocol_version = "HTTP/1.1"
        timeout = 75

        def log_message(self, fmt, *a):
            pass

        def ip(self):
            if app.conf.get("trust_proxy"):
                xf = self.headers.get("X-Forwarded-For", "")
                if xf:
                    return xf.split(",")[0].strip()
            return self.client_address[0]

        def cookie(self, name):
            for part in self.headers.get("Cookie", "").split(";"):
                part = part.strip()
                if part.startswith(name + "="):
                    return part[len(name) + 1:]
            return ""

        def send(self, code, body=b"", ctype="text/plain; charset=utf-8", headers=(), cache="no-store"):
            if isinstance(body, str):
                body = body.encode()
            gz = len(body) > 1200 and "gzip" in self.headers.get("Accept-Encoding", "")
            if gz:
                body = gzip.compress(body, 5)
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            if gz:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            for k, v in headers:
                self.send_header(k, v)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "same-origin")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; "
                             "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def lang(self):
            """Bahasa pilihan pengguna, dikirim peramban di header X-Lang (bawaan English)."""
            return lang_of(self.headers.get("X-Lang"))

        def err(self, msg, code):
            """Galat API dalam bahasa diminta + versi dua bahasa."""
            self.json({"error": pick(msg, self.lang()), "error_i18n": msg}, code)

        def json(self, obj, code=200):
            self.send(code, json.dumps(obj, ensure_ascii=False, separators=(",", ":")), "application/json; charset=utf-8")

        def redirect(self, loc, cookies=()):
            self.send(302, b"", headers=[("Location", loc)] + [("Set-Cookie", c) for c in cookies])

        def session(self):
            if app.demo:
                return {"user": "demo", "panel": False}
            u = panel.user_of(self.headers)
            if u:
                return {"user": u, "panel": True}
            if panel.link():
                return None  # mode add-on: hanya lewat panel
            s = app.sessions.get(self.cookie(COOKIE))
            return dict(s, panel=False) if s else None

        def static_file(self, name, cache="public, max-age=300"):
            f = static.get(name)
            if not f:
                return self.send(404, "Not found")
            if self.headers.get("If-None-Match") == f["etag"]:
                self.send_response(304)
                self.send_header("ETag", f["etag"])
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self._raw(f, "gzip" in self.headers.get("Accept-Encoding", ""), cache)

        def _raw(self, f, gz, cache):
            body = f["gz"] if gz else f["data"]
            self.send_response(200)
            self.send_header("Content-Type", f["ctype"])
            self.send_header("Content-Length", str(len(body)))
            self.send_header("ETag", f["etag"])
            self.send_header("Cache-Control", cache)
            self.send_header("X-Content-Type-Options", "nosniff")
            if gz:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            try:
                self._get()
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                log.exception("GET %s gagal", self.path)
                self.err(E_SERVER, 500)

        def do_POST(self):
            try:
                self._post()
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                log.exception("POST %s gagal", self.path)
                self.err(E_SERVER, 500)

        def login_page(self, err=""):
            f = static.get("login.html")
            # Pesan galat ditulis dua bahasa; login.js/CSS menampilkan bahasa yang dipilih
            box = ('<div class="err"><span data-l="en">%s</span><span data-l="id">%s</span></div>'
                   % (pick(err, "en"), pick(err, "id"))) if err else ""
            html = f["data"].decode().replace("__VERSION__", VERSION).replace("__ERR__", box)
            self.send(200, html, "text/html; charset=utf-8")

        def _get(self):
            u = urlparse(self.path)
            path = u.path
            if path.startswith("/static/"):
                return self.static_file(path[len("/static/"):])
            if path in ("/favicon.ico", "/favicon.svg"):
                return self.static_file("favicon.svg", "public, max-age=86400")
            if path == "/healthz":
                return self.json({"ok": True, "version": VERSION, "uptime": int(time.time() - START_TS)})
            if path == "/login" and not panel.link():
                if self.session():
                    return self.redirect("/")
                return self.login_page()
            s = self.session()
            if not s:
                if path.startswith("/api/"):
                    return self.err(E_LOGIN, 401)
                if panel.link():
                    return self.send(401, "Open VPS Guard through the panel. / Buka VPS Guard lewat panel.")
                return self.redirect("/login")
            if path == "/logout" and not s.get("panel"):
                app.sessions.drop(self.cookie(COOKIE))
                return self.redirect("/login", ["%s=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" % COOKIE])
            if path in ("/", "/index.html"):
                f = static.get("index.html")
                return self.send(200, f["data"], f["ctype"])
            if path == "/api/status":
                snap = app.snapshot()
                if not snap:
                    return self.json({"loading": True, "version": VERSION})
                return self.json(dict(snap, version=VERSION, user=s["user"], panel=bool(s.get("panel")),
                                      demo=app.demo, me_ip=self.ip(), **app.extra()))
            return self.err(E_NONE, 404)

        def _post(self):
            path = urlparse(self.path).path
            if path == "/login" and not panel.link() and not app.demo:
                ip = self.ip()
                wait = app.limiter.blocked_for(ip)
                if wait:
                    m = wait // 60 + 1
                    return self.login_page(L("Too many attempts. Try again in %d minute%s." % (m, "" if m == 1 else "s"),
                                             "Terlalu banyak percobaan. Coba lagi %d menit lagi." % m))
                n = int(self.headers.get("Content-Length") or 0)
                if n > MAX_BODY:
                    return self.send(413, "Too large / Terlalu besar")
                q = parse_qs(self.rfile.read(n).decode("utf-8", "replace"))
                user = (q.get("user") or [""])[0]
                pw = (q.get("pass") or [""])[0]
                a = app.account
                if user == a["user"] and auth.verify_pw(pw, a["hash"]):
                    app.limiter.ok(ip)
                    tok = app.sessions.create(user)
                    c = "%s=%s; Path=/; HttpOnly; SameSite=Strict; Max-Age=%d" % (COOKIE, tok, auth.SESSION_HOURS * 3600)
                    if self.headers.get("X-Forwarded-Proto") == "https":
                        c += "; Secure"
                    return self.redirect("/", [c])
                if user != a["user"]:
                    auth.verify_pw(pw, a["hash"])  # waktu respons sama
                app.limiter.fail(ip)
                log.warning("login gagal dari %s", ip)
                return self.login_page(L("Wrong username or password.", "Nama pengguna atau sandi salah."))
            if path in ("/api/refresh", "/api/action"):
                s = self.session()
                if not s:
                    return self.err(E_LOGIN, 401)
                # Anti-CSRF: wajib header khusus + JSON (memaksa preflight CORS dari situs lain)
                if self.headers.get("X-VG") != "1" or "application/json" not in self.headers.get("Content-Type", ""):
                    return self.err(L("Request rejected", "Permintaan ditolak"), 403)
                n = int(self.headers.get("Content-Length") or 0)
                if n > MAX_BODY:
                    return self.err(E_BIG, 413)
                try:
                    body = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
                    if not isinstance(body, dict):
                        raise ValueError
                except ValueError:
                    return self.err(L("Invalid JSON", "JSON tidak valid"), 400)
                if path == "/api/refresh":
                    if app.collector:
                        app.collector.kick(bool(body.get("updates")))
                    return self.json({"ok": True})
                code, res = app.do_action(body, s["user"], self.ip(), self.lang())
                return self.json(res, code)
            return self.err(E_NONE, 404)

    return H


def serve(app, host, port):
    httpd = ThreadingHTTPServer((host, port), make_handler(app))
    httpd.daemon_threads = True
    log.info("VPS Guard v%s di http://%s:%d%s", VERSION, host, port, " (demo)" if app.demo else "")
    httpd.serve_forever()
