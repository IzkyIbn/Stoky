#!/usr/bin/env bash
set -euo pipefail

: "${RELEASE_TAG:?RELEASE_TAG is required}"
: "${TARGET_COMMIT:?TARGET_COMMIT is required}"
: "${VERSION_NAME:?VERSION_NAME is required}"
: "${APK_FILE:?APK_FILE is required}"
NOTES_FILE="${RELEASE_NOTES_FILE:-release-notes.md}"
CHANGED_FILES="$(mktemp)"
COMMIT_SUBJECTS="$(mktemp)"
CURATED_BODY="$(mktemp)"
CURATED_NOTES="$(mktemp)"
trap 'rm -f "$CHANGED_FILES" "$COMMIT_SUBJECTS" "$CURATED_BODY" "$CURATED_NOTES"' EXIT

PREVIOUS_TAG="$(git describe --tags --abbrev=0 "${TARGET_COMMIT}^" 2>/dev/null || true)"
if [[ -n "$PREVIOUS_TAG" ]] && git diff --name-only "${PREVIOUS_TAG}..${TARGET_COMMIT}" > "$CHANGED_FILES" 2>/dev/null; then
  HISTORY_LABEL="Sejak versi/tag ${PREVIOUS_TAG}"
  git log --no-merges --format='%s' "${PREVIOUS_TAG}..${TARGET_COMMIT}" > "$COMMIT_SUBJECTS" 2>/dev/null || true
  git log --format='%B' "${PREVIOUS_TAG}..${TARGET_COMMIT}" > "$CURATED_BODY" 2>/dev/null || true
  HAS_HISTORY=1
else
  # First release/no prior tag: use only verifiable files and commit subject.
  git diff-tree --root --no-commit-id --name-only -r "$TARGET_COMMIT" > "$CHANGED_FILES" 2>/dev/null || true
  git log -1 --format='%s' "$TARGET_COMMIT" > "$COMMIT_SUBJECTS" 2>/dev/null || true
  git log -1 --format='%B' "$TARGET_COMMIT" > "$CURATED_BODY" 2>/dev/null || true
  HISTORY_LABEL="Perubahan yang terdeteksi pada sumber versi ini"
  HAS_HISTORY=0
fi

# Catatan rilis terkurasi: baris setelah penanda "Catatan rilis:" pada badan pesan commit/PR.
# Dipakai lebih dulu supaya isi rilis benar-benar menyebut apa yang berubah, bukan dugaan dari nama berkas.
awk '
  /^[[:space:]]*Catatan rilis:[[:space:]]*$/ { ambil=1; next }
  ambil == 1 && /^[[:space:]]*$/ { ambil=0; next }
  ambil == 1 && /^[[:space:]]*-[[:space:]]+/ { sub(/^[[:space:]]*-[[:space:]]+/, ""); print }
' "$CURATED_BODY" | awk '!/^[[:space:]]*$/ && !dilihat[$0]++' > "$CURATED_NOTES" 2>/dev/null || true

cat > "$NOTES_FILE" <<NOTES
## Stoky ${VERSION_NAME}

File untuk dipasang: \`${APK_FILE}\`  
Package Android: \`com.stoky.kyy\`  
Tanda tangan: release

### Yang baru
NOTES

# Translate only changes supported by touched source files or commit subjects.
SOURCES_AND_COMMITS="$(cat "$CHANGED_FILES" "$COMMIT_SUBJECTS")"
added=0
if grep -q '[^[:space:]]' "$CURATED_NOTES"; then
  while IFS= read -r baris; do
    [[ -n "${baris//[[:space:]]/}" ]] || continue
    printf '%s\n' "- ${baris}" >> "$NOTES_FILE"
  done < "$CURATED_NOTES"
  added=1
else
  if grep -Eiq '^www/js/(06a-receipt-parser|06-receipt-ocr|07-ai)\.js$|ocr|nota|receipt|stock.match' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Impor nota kini mencocokkan barang dengan Stok. Nama yang cocok memakai barang yang sudah ada, dan pilihan yang membingungkan meminta konfirmasi agar tidak membuat duplikat.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '^android-native/ShortcutPlugin\.java$|^android/app/src/main/java/.*/ShortcutPlugin\.java$|shortcut|pintasan' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Pintasan layar utama diminta lewat launcher Android; pengguna tetap mengonfirmasi sebelum ikon ditambahkan.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '^www/(index\.html|css/styles\.css)$|^www/js/05-export-settings\.js$|tampilan|pengaturan|settings|theme|logo|home screen' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Tampilan Home dan Pengaturan dirapikan; impor barang dan pengaturan utama lebih mudah ditemukan.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '^www/js/02-core\.js$|kasir|keranjang|cashier|stock refresh' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Kasir memperbarui informasi stok otomatis setelah perubahan barang, tanpa perlu memuat ulang aplikasi.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '(^worker\.js$|^www/worker/worker\.js$)|AI|Gemini|model verify' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Pemrosesan nota AI diperbarui.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '^www/js/03-inventory\.js$|nota filter|filter stok|stockFilterNote|tab stok' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Tab Stok kini menjelaskan daftar yang sedang disaring: ada nota kecil berisi kata kunci aktif, tombol "Tampilkan semua", dan baris yang dicari ikut disorot. Dulu daftar yang tersaring terlihat seperti kehilangan barang.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '^www/js/13-swipe-tabs\.js$|pil indikator|indikator tab|nyangkut' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Pil penanda tab tidak lagi menggantung di antara dua tab: geseran yang dibatalkan mengembalikan pil tepat ke tab yang sedang aktif, dan ketukan pada navigasi bawah tetap diteruskan.' >> "$NOTES_FILE"; added=1
  fi
  if grep -Eiq '^\.github/workflows/|ci-stages|ci bertahap' <<< "$SOURCES_AND_COMMITS"; then
    printf '%s\n' '- Pemeriksaan otomatis kini bertahap: struktur dan kontrak lebih dulu, uji berjalan paralel, baru naik ke build Android. Hasil pemeriksaan lebih cepat dibaca dan build berat tidak lagi dijalankan oleh perubahan kecil.' >> "$NOTES_FILE"; added=1
  fi
fi

if ((added == 0)); then
  if [[ "$HAS_HISTORY" == 1 ]] && { grep -q '[^[:space:]]' "$CHANGED_FILES" || grep -q '[^[:space:]]' "$COMMIT_SUBJECTS"; }; then
    printf '%s\n' "- Ada pembaruan aplikasi ${HISTORY_LABEL}; rincian fitur pada commit dan berkas sumber belum cukup jelas untuk diringkas lebih spesifik." >> "$NOTES_FILE"
  else
    printf '%s\n' '- Rincian perubahan sejak versi sebelumnya belum tersedia pada riwayat sumber ini.' >> "$NOTES_FILE"
  fi
fi
cat >> "$NOTES_FILE" <<'NOTES'

### Sebelum memperbarui

APK ini ditandatangani dengan kunci release proyek. Jika kunci penandatanganan berubah, Android mungkin tidak menerima APK sebagai pembaruan; simpan Backup JSON terlebih dahulu. Menghapus aplikasi akan menghapus data lokal.
NOTES
