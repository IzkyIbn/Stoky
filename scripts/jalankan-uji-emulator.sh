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

LOGCAT_PID=""
hentikan_logcat() {
  if [ -n "$LOGCAT_PID" ]; then
    kill "$LOGCAT_PID" >/dev/null 2>&1 || true
    wait "$LOGCAT_PID" 2>/dev/null || true
    LOGCAT_PID=""
  fi
}
trap hentikan_logcat EXIT

mulai_diagnostik_host() {
  {
    echo "waktu: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "--- memory ---"
    free -h 2>&1 || true
    echo "--- cgroup v2 memory ---"
    for f in /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.events; do
      echo "### $f"
      cat "$f" 2>&1 || true
    done
    echo "--- cgroup identity ---"
    cat /proc/self/cgroup 2>&1 || true
    mount 2>&1 | grep -E 'cgroup|memory' || true
    echo "--- cgroup v1 memory counters ---"
    for f in /sys/fs/cgroup/memory/memory.limit_in_bytes /sys/fs/cgroup/memory/memory.usage_in_bytes /sys/fs/cgroup/memory/memory.max_usage_in_bytes /sys/fs/cgroup/memory/memory.failcnt /sys/fs/cgroup/memory/memory.oom_control; do
      echo "### $f"
      cat "$f" 2>&1 || true
    done
    echo "--- process limits ---"
    ulimit -a 2>&1 || true

    echo "--- emulator crashpad files ---"
    find /tmp/android-runner -maxdepth 4 -type f -print 2>&1 | head -n 120 || true
    echo "--- emulator process ---"
    ps -eo pid,comm,rss,args 2>&1 | grep -E '[q]emu-system|[e]mulator' || true
    echo "--- adb devices -l ---"
    adb_batas 10 devices -l 2>&1 || true
    echo "--- adb get-state ---"
    adb_batas 10 get-state 2>&1 || true
  } >"$DIR_BUKTI/diagnostik-runner-awal.txt"
  adb_batas 10 logcat -c >/dev/null 2>&1 || true
  timeout --signal=TERM --kill-after=5 2400s adb logcat -v threadtime >"$DIR_BUKTI/logcat-live.txt" 2>&1 &
  LOGCAT_PID=$!
}

kumpulkan_bukti() {
  {
    echo "waktu: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "--- memory ---"
    free -h 2>&1 || true
    echo "--- cgroup memory ---"
    for f in /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.events; do
      echo "### $f"
      cat "$f" 2>&1 || true
    done
    echo "--- emulator crashpad files ---"
    find /tmp/android-runner -maxdepth 4 -type f -print 2>&1 | head -n 120 || true
    echo "--- emulator process ---"
    ps -eo pid,comm,rss,args 2>&1 | grep -E '[q]emu-system|[e]mulator' || true
    echo "--- kernel OOM diagnostics ---"
    sudo dmesg --ctime 2>&1 | tail -n 80 || true
    echo "--- adb devices -l ---"
    adb_batas 10 devices -l 2>&1 || true
    echo "--- adb get-state ---"
    adb_batas 10 get-state 2>&1 || true
  } >"$DIR_BUKTI/diagnostik-runner-akhir.txt"
  for d in /tmp/android-runner/emu-crash-*; do
    if [ -d "$d" ]; then
      mkdir -p "$DIR_BUKTI/emulator-crash"
      while IFS= read -r berkas; do
        tujuan="$DIR_BUKTI/emulator-crash${berkas}"
        mkdir -p "$(dirname "$tujuan")"
        cp "$berkas" "$tujuan" 2>/dev/null || true
      done < <(find "$d" -type f -size -20M)
    fi
  done
  adb_batas 20 exec-out screencap -p >"$DIR_BUKTI/layar-akhir.png" 2>/dev/null || true
  adb_batas 30 logcat -d >"$DIR_BUKTI/logcat.txt" 2>/dev/null || true
  adb_batas 20 shell dumpsys activity activities >"$DIR_BUKTI/aktivitas.txt" 2>/dev/null || true
}

mulai_diagnostik_host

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
