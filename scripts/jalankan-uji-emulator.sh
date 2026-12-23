#!/usr/bin/env bash
# Jalankan skenario aplikasi Stoky di emulator (Tahap 4) dengan jembatan DevTools yang diperiksa
# lebih dulu, lalu ulangi SEKALI hanya kalau berhenti karena jalur transport.
#
# Aturan pengulangan tetap sama seperti sebelumnya: `"galat_transport": true` di
# artifacts/emulator/hasil-skenario.json menandakan soket DevTools putus, bukan fitur yang gagal.
# Kegagalan pemeriksaan aplikasi tidak pernah diulang, jadi hasil merah tetap merah.
#
# Contoh pemakaian: bash scripts/jalankan-uji-emulator.sh
set -uo pipefail

AKAR_SKRIP="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR_BUKTI="${STOKY_ARTIFACT_DIR:-artifacts/emulator}"
export STOKY_ARTIFACT_DIR="$DIR_BUKTI"
export STOKY_CDP="${STOKY_CDP:-http://127.0.0.1:9222}"
# Dipakai klien CDP kalau soket perlu disegarkan di tengah skenario (lihat tests/e2e/cdp_ws.py).
export STOKY_CDP_REFRESH="${STOKY_CDP_REFRESH:-bash $AKAR_SKRIP/emulator-bridge.sh --hanya-jembatan}"

mkdir -p "$DIR_BUKTI"

adb_batas() {
  local detik="$1"
  shift
  timeout --signal=TERM --kill-after=5 "${detik}s" adb "$@"
}

kumpulkan_bukti() {
  adb_batas 20 exec-out screencap -p >"$DIR_BUKTI/layar-akhir.png" 2>/dev/null || true
  adb_batas 30 logcat -d >"$DIR_BUKTI/logcat.txt" 2>/dev/null || true
  adb_batas 20 shell dumpsys activity activities >"$DIR_BUKTI/aktivitas.txt" 2>/dev/null || true
}

if ! bash "$AKAR_SKRIP/emulator-bridge.sh"; then
  echo "GAGAL tahap emulator: jembatan DevTools tidak siap sebelum skenario dimulai."
  kumpulkan_bukti
  exit 1
fi

STATUS=0
python3 "$AKAR_SKRIP/../tests/e2e/android_webview_smoke.py" || STATUS=$?

if [ "$STATUS" -ne 0 ] && grep -q '"galat_transport": true' "$DIR_BUKTI/hasil-skenario.json" 2>/dev/null; then
  echo "CATATAN: percobaan 1 berhenti karena jalur transport DevTools putus, bukan karena pemeriksaan aplikasi gagal."
  cp "$DIR_BUKTI/hasil-skenario.json" "$DIR_BUKTI/hasil-skenario-percobaan1.json" || true
  bash "$AKAR_SKRIP/emulator-bridge.sh" --mulai-ulang-app || true
  STATUS=0
  python3 "$AKAR_SKRIP/../tests/e2e/android_webview_smoke.py" || STATUS=$?
fi

kumpulkan_bukti
echo "Status skenario emulator: $STATUS"
exit "$STATUS"
