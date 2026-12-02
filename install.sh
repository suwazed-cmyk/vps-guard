#!/usr/bin/env bash
# Instalasi / pembaruan VPS Guard di Ubuntu/Debian (systemd). Hanya butuh Python 3 bawaan.
#   bash install.sh            → mode mandiri (login sendiri, port 2130)
#   bash install.sh --addon    → dipanggil panel Gerbangku (menu Aplikasi), hanya 127.0.0.1
set -euo pipefail

APP_DIR="/opt/vps-guard"
SERVICE="vps-guard"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADDON=0
PAKSA=0
for a in "$@"; do
  case "$a" in
    --addon) ADDON=1 ;;
    --paksa-mandiri) PAKSA=1 ;;
  esac
done

if [[ $EUID -ne 0 ]]; then
  echo "Jalankan sebagai root: sudo bash install.sh" >&2
  exit 1
fi

if [[ $ADDON -eq 1 && ! -f "$SRC_DIR/data/panel-link.json" ]]; then
  echo "Mode add-on hanya bisa dipasang dari panel utama (menu Aplikasi → Pasang)." >&2
  echo "Untuk pemakaian mandiri jalankan: sudo bash install.sh" >&2
  exit 1
fi
if [[ $ADDON -eq 0 && $PAKSA -eq 0 ]]; then
  if [[ -f "$APP_DIR/data/panel-link.json" || -d /opt/gerbangku ]] || systemctl cat gerbangku.service >/dev/null 2>&1; then
    echo "Panel Gerbangku terdeteksi di VPS ini. Pasang VPS Guard dari panel (menu Aplikasi → Pasang)" >&2
    echo "agar login cukup lewat panel. Paksa mandiri: sudo bash install.sh --paksa-mandiri" >&2
    exit 1
  fi
fi

if ! command -v python3 >/dev/null 2>&1; then
  apt-get update -y && apt-get install -y python3
fi
python3 - <<'EOF'
import sys
if sys.version_info < (3, 8):
    sys.exit("Butuh Python 3.8+, terpasang %s" % sys.version.split()[0])
EOF
echo "• Python $(python3 -c 'import sys;print(sys.version.split()[0])') OK"

mkdir -p "$APP_DIR/data"
systemctl stop "$SERVICE" 2>/dev/null || true
echo "• Menyalin aplikasi ke $APP_DIR"
rm -rf "$APP_DIR/vguard" "$APP_DIR/static"
cp -a "$SRC_DIR/vpsguard.py" "$SRC_DIR/vguard" "$SRC_DIR/static" "$APP_DIR/"
cp -a "$SRC_DIR/README.md" "$SRC_DIR/CHANGELOG.md" "$SRC_DIR/LICENSE" "$APP_DIR/" 2>/dev/null || true
find "$APP_DIR" -name "__pycache__" -type d -prune -exec rm -rf {} +
chmod 700 "$APP_DIR" "$APP_DIR/data"

if [[ $ADDON -eq 1 ]]; then
  install -m 600 "$SRC_DIR/data/panel-link.json" "$APP_DIR/data/panel-link.json"
  python3 - "$APP_DIR/data/config.json" <<'PY'
import json, os, socket, sys
p = sys.argv[1]
c = {}
if os.path.exists(p):
    try:
        c = json.load(open(p))
    except Exception:
        c = {}
def bebas(port):
    s = socket.socket()
    try:
        s.bind(("127.0.0.1", port)); return True
    except OSError:
        return False
    finally:
        s.close()
port = c.get("port") if c.get("bind") == "127.0.0.1" else None
if not port:
    port = next(x for x in range(2130, 2200) if bebas(x))
c.update(bind="127.0.0.1", port=port, trust_proxy=True)
json.dump(c, open(p + ".tmp", "w"), indent=1)
os.chmod(p + ".tmp", 0o600)
os.replace(p + ".tmp", p)
print("• Mode aplikasi panel: port lokal %d" % port)
PY
elif [[ $PAKSA -eq 1 ]]; then
  rm -f "$APP_DIR/data/panel-link.json"
fi

cp -a "$SRC_DIR/vps-guard.service" "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
sleep 2

if ! systemctl is-active --quiet "$SERVICE"; then
  echo "✗ Layanan gagal berjalan. Cek: journalctl -u $SERVICE -n 50 --no-pager" >&2
  exit 1
fi
PORT=$(python3 -c "import json;print(json.load(open('$APP_DIR/data/config.json')).get('port',2130))" 2>/dev/null || echo 2130)
if [[ $ADDON -eq 1 ]]; then
  echo "✓ VPS Guard terpasang sebagai aplikasi panel (127.0.0.1:${PORT}). Dibuka lewat panel."
  exit 0
fi
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo
echo "✓ VPS Guard berjalan → http://${IP:-IP-VPS}:${PORT}"
[[ -f "$APP_DIR/data/INITIAL_PASSWORD.txt" ]] && { echo; cat "$APP_DIR/data/INITIAL_PASSWORD.txt"; }
echo "• Sebaiknya batasi port ${PORT} di firewall hanya untuk IP Anda."
echo "• Log: journalctl -u $SERVICE -f"
