"""Titik masuk VPS Guard."""
import argparse
import json
import os

from . import auth, panel
from .actions import ActionError, Actions
from .collect import Collector
from .firewall import Firewall
from .settings import Settings, SettingsError, validate
from .usage import Usage
from .util import DATA_DIR, log


def _in_net(ip, net):
    import ipaddress
    try:
        return ipaddress.ip_address(ip) in ipaddress.ip_network(net, strict=False)
    except ValueError:
        return False

ACTION_NAMES = {
    "close_port": "Tutup port dari internet", "open_port": "Buka port ke internet", "block_ip": "Blokir IP",
    "unblock_ip": "Buka blokir IP", "unban_f2b": "Buka blokir fail2ban","fail2ban_install": "Pasang fail2ban", "fail2ban_enable": "Aktifkan fail2ban", "fail2ban_disable": "Nonaktifkan fail2ban",
    "ssh_password_off": "Matikan login SSH dengan sandi", "ssh_password_on": "Hidupkan login SSH dengan sandi",
    "security_updates": "Pasang pembaruan keamanan", "save_settings": "Ubah pengaturan",
}


class App:
    def __init__(self, demo=False):
        self.demo = demo
        self.conf = self.load_conf()
        self.sessions = auth.Sessions()
        self.limiter = auth.Limiter()
        self.account = None if demo or panel.link() else auth.load_or_init()
        self.settings = Settings()
        if demo:
            self.collector = self.actions = None
        else:
            self.firewall = Firewall()
            self.actions = Actions(self.firewall)
            self.collector = Collector(self.firewall, Usage(), self.actions, self.settings)

    @staticmethod
    def load_conf():
        c = {"bind": "0.0.0.0", "port": 2130, "trust_proxy": False}
        try:
            with open(os.path.join(DATA_DIR, "config.json")) as f:
                c.update(json.load(f))
        except FileNotFoundError:
            pass
        except Exception as e:
            log.warning("config.json tidak terbaca: %s", e)
        return c

    def snapshot(self):
        if self.demo:
            from .demo import snapshot
            return snapshot()
        return self.collector.get()

    def extra(self):
        st = {"settings": self.settings.all(), "settings_spec": Settings.spec()}
        if self.demo:
            from .demo import extra
            return dict(extra(), **st)
        a = self.actions
        return dict(st, blocked=a.state["blocked"], closed=a.state["closed"], job=a.job_status(), history=a.history())

    def save_settings(self, body, user, ip, snap):
        raw = body.get("settings")
        if not isinstance(raw, dict):
            raise ActionError("Data pengaturan tidak valid")
        changed = self.settings.update(raw)
        if not changed:
            return "Tidak ada yang berubah."
        notes = []
        if self.actions and snap:
            cfg = self.settings.all()
            if any(k.startswith("f2b_") or k == "trusted" for k in changed):
                ignore = {ip} | {x["ip"] for x in snap["ssh"]["logins"]}
                m = self.actions.fail2ban_reconfigure(snap["sshd"]["ports"] or [22], ignore, cfg)
                if m:
                    notes.append(m)
            if "trusted" in changed:
                # IP yang kini tepercaya otomatis dibuka blokirnya
                for b in list(self.actions.blocked()):
                    if any(_in_net(b, n) for n in cfg["trusted"]):
                        self.actions.unblock_ip(b)
                        notes.append("Blokir %s dibuka (kini tepercaya)." % b)
        names = ", ".join(Settings.spec()[k]["label"] for k in changed)
        return "Tersimpan: " + names + (". " + " ".join(notes) if notes else "")

    def do_action(self, body, user, ip):
        name = str(body.get("action") or "")
        if name not in ACTION_NAMES:
            return 400, {"error": "Tindakan tidak dikenal"}
        if self.demo:
            if name == "save_settings":
                try:
                    self.settings.d.update(validate(body.get("settings") or {}))
                except SettingsError as e:
                    return 400, {"error": str(e)}
            return 200, {"ok": True, "message": "Mode demo: tidak ada yang diubah di server (%s)." % ACTION_NAMES[name]}
        snap = self.collector.get()
        if not snap:
            return 409, {"error": "Data belum siap, coba lagi sebentar"}
        a = self.actions
        detail = ""
        cfg = self.settings.all()
        try:
            if name == "save_settings":
                msg = self.save_settings(body, user, ip, snap)
                detail = msg
            elif name in ("close_port", "open_port"):
                proto, port = str(body.get("proto")), int(body.get("port") or 0)
                detail = "%d/%s" % (port, proto)
                if name == "close_port":
                    p = next((x for x in snap["ports"] if x["proto"] == proto and x["port"] == port), {})
                    exposed = {(x["proto"], x["port"]) for x in snap["ports"] if x["exposure"] in ("internet", "unknown")}
                    msg = a.close_port(proto, port, p.get("essential", ""), exposed)
                else:
                    msg = a.open_port(proto, port)
            elif name == "block_ip":
                detail = str(body.get("ip") or "")
                trusted = {x["ip"] for x in snap["ssh"]["logins"]}
                msg = a.block_ip(detail, ip, trusted, cfg["trusted"])
            elif name == "unblock_ip":
                detail = str(body.get("ip") or "")
                msg = a.unblock_ip(detail)
            elif name == "unban_f2b":
                detail = str(body.get("ip") or "")
                msg = a.fail2ban_unban(detail)
            elif name == "fail2ban_install":
                ignore = {ip} | {x["ip"] for x in snap["ssh"]["logins"]}
                msg = a.fail2ban_install(snap["sshd"]["ports"] or [22], ignore, cfg)
            elif name == "fail2ban_enable":
                ignore = {ip} | {x["ip"] for x in snap["ssh"]["logins"]}
                msg = a.fail2ban_enable(snap["sshd"]["ports"] or [22], ignore, cfg)
            elif name == "fail2ban_disable":
                msg = a.fail2ban_disable()
            elif name in ("ssh_password_off", "ssh_password_on"):
                msg = a.ssh_password(name == "ssh_password_on", snap["sshd"].get("root_keys", 0))
            else:
                msg = a.security_updates()
        except (ActionError, SettingsError, ValueError, TypeError) as e:
            a.audit(user, ip, ACTION_NAMES[name], detail + (" — " if detail else "") + str(e), ok=False)
            return 400, {"error": str(e)}
        a.audit(user, ip, ACTION_NAMES[name], detail or msg, ok=True)
        self.collector.kick()
        return 200, {"ok": True, "message": msg}


def main():
    ap = argparse.ArgumentParser(description="VPS Guard")
    ap.add_argument("--demo", action="store_true", help="data contoh, tanpa login, hanya 127.0.0.1 (untuk uji tampilan)")
    ap.add_argument("--port", type=int)
    ap.add_argument("--hapus-firewall", action="store_true", help="hapus chain firewall VPS Guard lalu keluar")
    a = ap.parse_args()
    if a.hapus_firewall:
        Firewall().remove()
        print("Chain firewall VPS Guard dihapus.")
        return
    app = App(demo=a.demo)
    if app.collector:
        app.collector.start()
    host = "127.0.0.1" if a.demo else app.conf["bind"]
    from .web import serve
    serve(app, host, a.port or app.conf["port"])
