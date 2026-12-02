"""Titik masuk VPS Guard."""
import argparse
import json
import os

from . import auth, panel
from .collect import Collector
from .util import DATA_DIR, log


class App:
    def __init__(self, demo=False):
        self.demo = demo
        self.conf = self.load_conf()
        self.sessions = auth.Sessions()
        self.limiter = auth.Limiter()
        self.account = None if demo or panel.link() else auth.load_or_init()
        self.collector = None if demo else Collector()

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


def main():
    ap = argparse.ArgumentParser(description="VPS Guard")
    ap.add_argument("--demo", action="store_true", help="data contoh, tanpa login, hanya 127.0.0.1 (untuk uji tampilan)")
    ap.add_argument("--port", type=int)
    a = ap.parse_args()
    app = App(demo=a.demo)
    if app.collector:
        app.collector.start()
    host = "127.0.0.1" if a.demo else app.conf["bind"]
    from .web import serve
    serve(app, host, a.port or app.conf["port"])
