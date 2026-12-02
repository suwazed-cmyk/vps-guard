"""Teks dua bahasa (English / Bahasa Indonesia).

Snapshot dikumpulkan sekali dan dipakai bersama, jadi teks dari server disimpan sebagai objek
netral bahasa {"en": ..., "id": ...}; peramban menampilkan bahasa yang dipilih pengguna.
"""

LANGS = ("en", "id")
DEFAULT = "en"


def L(en, id_):
    """Teks dua bahasa."""
    return {"en": en, "id": id_}


def lang_of(value):
    """Normalisasi kode bahasa (mis. dari header X-Lang); selain 'id' menjadi bawaan 'en'."""
    v = str(value or "").strip().lower()[:2]
    return v if v in LANGS else DEFAULT


def pick(x, lang):
    """Ambil teks satu bahasa dari objek dua bahasa (string biasa dikembalikan apa adanya)."""
    if isinstance(x, dict):
        return x.get(lang) or x.get(DEFAULT) or x.get("id") or ""
    return "" if x is None else str(x)


def join(sep, *parts):
    """Gabungkan potongan (string atau dua bahasa) per bahasa; potongan kosong dilewati."""
    out = {}
    for lg in LANGS:
        out[lg] = sep.join(t for t in (pick(p, lg) for p in parts) if t)
    return out


def num(x, lang):
    """Angka bulat dengan pemisah ribuan sesuai bahasa: 12,345 (en) / 12.345 (id)."""
    s = "{:,}".format(int(x))
    return s.replace(",", ".") if lang == "id" else s


def dur(sec, lang):
    """Durasi singkat: '3 days 2 hours' / '3 hari 2 jam'."""
    d, h = int(sec // 86400), int(sec % 86400 // 3600)
    if lang == "id":
        return ("%d hari %d jam" % (d, h)) if d else ("%d jam" % h)
    hs = "%d hour%s" % (h, "" if h == 1 else "s")
    if not d:
        return hs
    ds = "%d day%s" % (d, "" if d == 1 else "s")
    return ds + " " + hs if h else ds


class LError(Exception):
    """Kesalahan dengan pesan dua bahasa. str(e) memberi teks Indonesia (log, kompatibel lama)."""

    def __init__(self, en, id_=None):
        self.text = en if isinstance(en, dict) else L(en, en if id_ is None else id_)
        super().__init__(pick(self.text, "id"))


def text_of(e):
    """Pesan dua bahasa dari pengecualian apa pun."""
    if isinstance(e, LError):
        return e.text
    s = str(e)
    return L(s, s)
