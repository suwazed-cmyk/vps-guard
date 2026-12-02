#!/usr/bin/env python3
"""VPS Guard: dasbor keamanan VPS (serangan SSH, port terbuka, layanan, sistem).
Hanya Python standard library. Jalankan: python3 vpsguard.py  (atau --demo untuk data contoh)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from vguard.app import main  # noqa: E402

if __name__ == "__main__":
    main()
