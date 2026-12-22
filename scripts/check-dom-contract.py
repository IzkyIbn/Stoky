#!/usr/bin/env python3
"""Periksa kontrak id antara skrip aplikasi dan www/index.html.

Pemeriksaan cepat tanpa DOM: setiap id yang diambil skrip lewat $('...'),
document.getElementById('...'), atau querySelector('#...') harus benar-benar
ada di www/index.html. Cara ini menangkap salah tulis id jauh sebelum tes berat
(aplikasi tidak akan error saat memuat, tetapi elemennya menjadi null).

Keluar dengan kode 1 bila ada id yang hilang, supaya bisa dipakai sebagai
langkah pertama CI.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "www" / "index.html"
JS_DIR = ROOT / "www" / "js"

# Id yang diambil lewat $('...') / getElementById('...') / querySelector('#...'). Hanya bentuk
# literal yang diperiksa; id yang dirakit dari template atau variabel sengaja dilewati.
PATTERNS = (
    re.compile(r"""\$\(\s*['"]([A-Za-z][\w:.-]*)['"]\s*\)"""),
    re.compile(r"""getElementById\(\s*['"]([A-Za-z][\w:.-]*)['"]\s*\)"""),
    re.compile(r"""querySelector(?:All)?\(\s*['"]#([A-Za-z][\w:.-]*)['"]"""),
)


def ids_in_html() -> set[str]:
    return set(re.findall(r"""\bid=["']([^"']+)["']""", HTML.read_text(encoding="utf-8")))


# Id yang dibuat sendiri oleh skrip (mis. spanduk galat) tidak perlu ada di index.html.
CREATED = (
    re.compile(r"""\.id\s*=\s*['"]([A-Za-z][\w:.-]*)['"]"""),
    re.compile(r"""setAttribute\(\s*['"]id['"]\s*,\s*['"]([A-Za-z][\w:.-]*)['"]"""),
)


def ids_used_by_scripts() -> dict[str, list[str]]:
    used: dict[str, list[str]] = {}
    for path in sorted(JS_DIR.glob("*.js")):
        source = path.read_text(encoding="utf-8")
        for pattern in PATTERNS:
            for found in pattern.findall(source):
                used.setdefault(found, []).append(path.name)
    return used


def ids_created_by_scripts() -> set[str]:
    created: set[str] = set()
    for path in sorted(JS_DIR.glob("*.js")):
        source = path.read_text(encoding="utf-8")
        for pattern in CREATED:
            created.update(pattern.findall(source))
    return created


def main() -> int:
    if not HTML.exists():
        print(f"Gagal: {HTML} tidak ada.", file=sys.stderr)
        return 1

    declared = ids_in_html() | ids_created_by_scripts()
    used = ids_used_by_scripts()
    missing = {key: value for key, value in sorted(used.items()) if key not in declared}

    if missing:
        print("Kontrak id gagal: skrip memakai id yang tidak ada di www/index.html.", file=sys.stderr)
        for key, files in missing.items():
            print(f"  - {key} (dipakai di {', '.join(sorted(set(files)))})", file=sys.stderr)
        return 1

    print(f"Kontrak id lulus: {len(used)} id dipakai skrip, semuanya ada di www/index.html.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
