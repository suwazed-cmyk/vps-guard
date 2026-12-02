"""Utilitas bersama: versi, log, jalankan perintah sistem dengan aman (tanpa shell)."""
import logging
import os
import subprocess
import time

VERSION = "0.5.4"
START_TS = time.time()

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.environ.get("VGUARD_DATA") or os.path.join(APP_DIR, "data")
STATIC_DIR = os.path.join(APP_DIR, "static")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s vguard: %(message)s")
log = logging.getLogger("vguard")


def run(args, timeout=20):
    """Jalankan perintah (list argumen, tanpa shell). Kembalikan (kode, stdout). Tidak pernah melempar."""
    try:
        p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout,
                           env=dict(os.environ, LC_ALL="C", LANG="C"))
        return p.returncode, p.stdout.decode("utf-8", "replace")
    except FileNotFoundError:
        return 127, ""
    except Exception as e:  # timeout dsb.
        log.warning("perintah %s gagal: %s", args[0], e)
        return 1, ""


def read(path, default=""):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return default
