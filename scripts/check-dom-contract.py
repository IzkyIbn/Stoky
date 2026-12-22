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
E2E_DIR = ROOT / "tests" / "e2e"

# Id yang sudah dihentikan. Nama lama ini tidak boleh muncul lagi di antarmuka, skrip,
# atau uji browser, supaya penggantian id tidak meninggalkan rujukan mati (lihat BUG-17).
RETIRED = ("brandLogoBtn", "editStoreBtn", "themeBtn", "themeMenu", "dashExportBtn")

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


E2E_SELECTOR = re.compile(r"""#([A-Za-z][\w:.-]*)""")
E2E_GET_BY_ID = re.compile(r"""getElementById\(\s*['"]([A-Za-z][\w:.-]*)['"]""")


def ids_used_by_e2e(declared: set[str]) -> dict[str, list[str]]:
    """Id yang dirujuk uji browser di tests/e2e/*.py tetapi tidak ada di antarmuka.

    Rujukan hasil rakitan templat (mis. f'#theme{k}Btn') dan rujukan kelas
    (mis. '#confirmModal.open') sengaja dilewati.
    """
    used: dict[str, list[str]] = {}
    if not E2E_DIR.exists():
        return used
    for path in sorted(E2E_DIR.glob("*.py")):
        source = path.read_text(encoding="utf-8")
        for match in E2E_SELECTOR.finditer(source):
            if source[match.end():match.end() + 1] == "{":
                continue
            candidate = match.group(1)
            if candidate in declared or candidate.split(".")[0] in declared:
                continue
            used.setdefault(candidate, []).append(path.name)
        for match in E2E_GET_BY_ID.finditer(source):
            if match.group(1) not in declared:
                used.setdefault(match.group(1), []).append(path.name)
    return used


def retired_references() -> dict[str, list[str]]:
    """Nama id lama yang masih dipakai di antarmuka, skrip, atau uji browser."""
    found: dict[str, list[str]] = {}
    for path in [HTML, *sorted(JS_DIR.glob("*.js")), *sorted(E2E_DIR.glob("*.py"))]:
        if not path.exists():
            continue
        source = path.read_text(encoding="utf-8")
        for name in RETIRED:
            if re.search(rf"""\b{re.escape(name)}\b""", source):
                found.setdefault(name, []).append(str(path.relative_to(ROOT)))
    return found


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

    e2e_missing = ids_used_by_e2e(declared)
    if e2e_missing:
        print("Kontrak id gagal: uji browser memakai id yang tidak ada di www/index.html.", file=sys.stderr)
        for key, files in sorted(e2e_missing.items()):
            print(f"  - {key} (dipakai di {', '.join(sorted(set(files)))})", file=sys.stderr)
        return 1

    retired = retired_references()
    if retired:
        print("Kontrak id gagal: nama id lama masih dipakai.", file=sys.stderr)
        for key, files in sorted(retired.items()):
            print(f"  - {key} (masih ada di {', '.join(sorted(set(files)))})", file=sys.stderr)
        return 1

    e2e_files = sorted(E2E_DIR.glob("*.py"))
    print(f"Kontrak id lulus: {len(used)} id dipakai skrip, semuanya ada di www/index.html.")
    print(f"Kontrak id uji browser lulus: {len(e2e_files)} berkas di tests/e2e, tidak ada rujukan id yang mati.")
    print(f"Nama id lama bersih: {len(RETIRED)} nama tidak dipakai lagi.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
