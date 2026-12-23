#!/usr/bin/env bash
# Siapkan jembatan Chrome DevTools WebView aplikasi Stoky di emulator/HP yang tersambung adb.
#
# Dipakai oleh Tahap 4 (.github/workflows/android-emulator.yml), dan bisa dipakai tangan:
#   bash scripts/emulator-bridge.sh                    # siapkan penuh, lalu periksa jembatan
#   bash scripts/emulator-bridge.sh --hanya-jembatan   # segarkan adb_batas 15 forward saja (tanpa mulai ulang app)
#   bash scripts/emulator-bridge.sh --mulai-ulang-app  # jalankan app lagi, lalu siapkan jembatan
#
# Alasan pemeriksaan ini ada: Tahap 4 beberapa kali merah bukan karena fitur gagal, melainkan
# karena jembatan DevTools belum/tidak siap (proses aplikasi belum hidup, soket
# `webview_devtools_remote_<PID>` belum muncul, atau `adb_batas 15 forward` menunjuk PID lama sesudah
# aplikasi dijalankan ulang). Skrip ini memastikan urutan boot -> GMS nonaktif -> aplikasi hidup ->
# soket ada -> forward -> daftar target terbaca, dan menulis diagnostiknya ke berkas bukti.
set -uo pipefail

PAKET="${STOKY_PAKET:-com.stoky.kyy}"
AKTIVITAS="${PAKET}/.MainActivity"
PORT="${STOKY_CDP_PORT:-9222}"
APK="${STOKY_APK:-artifacts/StokHP-debug.apk}"
DIR_BUKTI="${STOKY_ARTIFACT_DIR:-artifacts/emulator}"
MODE="${1:-penuh}"
BATAS_BOOT="${STOKY_BATAS_BOOT:-240}"
BATAS_SOKET="${STOKY_BATAS_SOKET:-60}"
PERCOBAAN="${STOKY_PERCOBAAN_JEMBATAN:-3}"
PID_APP=""

# Semua perintah ADB dibatasi agar transport yang macet tidak menggantungkan job CI.
adb_batas() {
  local detik="$1"
  shift
  timeout --signal=TERM --kill-after=5 "${detik}s" adb "$@"
}

catat() { printf '%s\n' "$*"; }
ingat() { printf 'CATATAN %s\n' "$*"; }
gagal() { printf 'GAGAL %s\n' "$*" >&2; }

perlu_adb() {
  if ! command -v adb >/dev/null 2>&1; then
    gagal "adb tidak ada di mesin ini; jembatan DevTools hanya bisa disiapkan dari mesin yang tersambung ke emulator/HP."
    exit 68
  fi
}

tunggu_boot() {
  tunggu=0
  adb_batas 120 wait-for-device
  while [ "$tunggu" -lt "$BATAS_BOOT" ]; do
    if [ "$(adb_batas 20 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
      catat "PASS: emulator selesai boot (sys.boot_completed=1, ${tunggu}s)."
      return 0
    fi
    sleep 5
    tunggu=$((tunggu + 5))
  done
  gagal "sys.boot_completed belum bernilai 1 sesudah ${BATAS_BOOT}s."
  return 1
}

matikan_gms() {
  adb_batas 20 shell pm disable-user --user 0 com.google.android.gms >/dev/null 2>&1 || true
  if adb_batas 20 shell pm list packages -d 2>/dev/null | tr -d '\r' | grep -qx "package:com.google.android.gms"; then
    catat "PASS: Google Play services nonaktif, jadi kematian prosesnya tidak lagi menyeret aplikasi."
  else
    ingat "com.google.android.gms tidak terlihat sebagai nonaktif; uji tetap lanjut karena aplikasi tidak memakainya."
  fi
}

pasang_apk() {
  if [ ! -f "$APK" ]; then
    gagal "berkas APK $APK tidak ada."
    return 1
  fi
  if adb_batas 90 install -r "$APK" >/dev/null 2>&1; then
    catat "PASS: $APK terpasang."
    return 0
  fi
  gagal "pemasangan $APK gagal."
  return 1
}

jalankan_app() {
  adb_batas 30 logcat -c >/dev/null 2>&1 || true
  adb_batas 20 shell am force-stop "$PAKET" >/dev/null 2>&1 || true
  sleep 2
  adb_batas 20 shell am start -W -n "$AKTIVITAS" >"$DIR_BUKTI/am-start-terakhir.txt" 2>&1 || true
  sleep 6
  PID_APP=""
  local percobaan_pid=1
  while [ "$percobaan_pid" -le 6 ]; do
    PID_APP="$(adb_batas 20 shell pidof "$PAKET" 2>/dev/null | tr -d '\r' | awk '{print $1}')"
    [ -n "$PID_APP" ] && break
    sleep 3
    percobaan_pid=$((percobaan_pid + 1))
  done
  if [ -z "$PID_APP" ]; then
    gagal "proses $PAKET tidak hidup sesudah dijalankan."
    adb_batas 30 logcat -d -v threadtime >"$DIR_BUKTI/logcat-gagal-start.txt" 2>&1 || true
    adb_batas 20 shell dumpsys activity activities >"$DIR_BUKTI/aktivitas-gagal-start.txt" 2>&1 || true
    adb_batas 20 shell dumpsys package "$PAKET" >"$DIR_BUKTI/paket-gagal-start.txt" 2>&1 || true
    adb_batas 10 devices -l >"$DIR_BUKTI/adb-devices-gagal-start.txt" 2>&1 || true
    adb_batas 10 get-state >"$DIR_BUKTI/adb-state-gagal-start.txt" 2>&1 || true
    return 1
  fi
  catat "PASS: aplikasi hidup dengan PID $PID_APP."
  return 0
}

soket_ada() {
  adb_batas 20 shell cat /proc/net/unix 2>/dev/null | tr -d '\r' | grep -qE "webview_devtools_remote_${1}[[:space:]]*$"
}

tunggu_soket() {
  tunggu=0
  while [ "$tunggu" -lt "$BATAS_SOKET" ]; do
    if soket_ada "$PID_APP"; then
      catat "PASS: soket webview_devtools_remote_$PID_APP sudah ada."
      return 0
    fi
    sleep 3
    tunggu=$((tunggu + 3))
  done
  gagal "soket webview_devtools_remote_$PID_APP belum muncul sesudah ${BATAS_SOKET}s."
  return 1
}

pasang_forward() {
  adb_batas 15 forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
  if adb_batas 15 forward "tcp:$PORT" "localabstract:webview_devtools_remote_$PID_APP" >/dev/null 2>&1; then
    catat "PASS: adb forward tcp:$PORT -> localabstract:webview_devtools_remote_$PID_APP"
    return 0
  fi
  gagal "adb_batas 15 forward tcp:$PORT ke soket PID $PID_APP gagal."
  return 1
}

tunggu_daftar_target() {
  tunggu=0
  mkdir -p "$DIR_BUKTI"
  local status=""
  while [ "$tunggu" -lt 40 ]; do
    status="$(curl -sS --max-time 3 -o "$DIR_BUKTI/devtools-target-terakhir.json" -w '%{http_code}' "http://127.0.0.1:$PORT/json/list" 2>"$DIR_BUKTI/devtools-curl-terakhir.txt" || true)"
    DAFTAR_TARGET="$(cat "$DIR_BUKTI/devtools-target-terakhir.json" 2>/dev/null || true)"
    case "$DAFTAR_TARGET" in
      *webSocketDebuggerUrl*)
        catat "PASS: daftar target DevTools terbaca lewat tcp:$PORT (HTTP $status)."
        return 0
        ;;
    esac
    sleep 2
    tunggu=$((tunggu + 2))
  done
  gagal "daftar target DevTools tidak terbaca lewat tcp:$PORT sesudah 40s (HTTP terakhir: ${status:-tidak ada respons})."
  adb_batas 30 logcat -d -v threadtime >"$DIR_BUKTI/logcat-gagal-devtools.txt" 2>&1 || true
  adb_batas 20 shell dumpsys activity activities >"$DIR_BUKTI/aktivitas-gagal-devtools.txt" 2>&1 || true
  adb_batas 20 shell pidof "$PAKET" >"$DIR_BUKTI/pid-gagal-devtools.txt" 2>&1 || true
  adb_batas 10 devices -l >"$DIR_BUKTI/adb-devices-gagal-devtools.txt" 2>&1 || true
  adb_batas 10 get-state >"$DIR_BUKTI/adb-state-gagal-devtools.txt" 2>&1 || true
  return 1
}

tulis_diagnostik() {
  mkdir -p "$DIR_BUKTI"
  {
    echo "mode: $MODE"
    echo "waktu: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "boot_completed: $(adb_batas 20 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
    echo "pid aplikasi: $PID_APP"
    echo "--- adb devices -l ---"
    adb_batas 10 devices -l 2>&1 || true
    echo "--- adb get-state ---"
    adb_batas 10 get-state 2>&1 || true
    echo "--- host memory ---"
    free -h 2>&1 || true
    echo "--- emulator processes ---"
    ps -eo pid,comm,rss,args 2>&1 | grep -E '[q]emu-system|[e]mulator' || true
    echo "--- kernel OOM diagnostics ---"
    sudo dmesg --ctime 2>&1 | tail -n 80 || true
    echo "--- adb forward --list ---"
    adb_batas 15 forward --list 2>/dev/null || true
    echo "--- soket webview di /proc/net/unix ---"
    adb_batas 20 shell cat /proc/net/unix 2>/dev/null | tr -d '\r' | grep webview_devtools_remote || echo "(tidak ada)"
    echo "--- daftar target DevTools ---"
    curl -sS --max-time 5 "http://127.0.0.1:$PORT/json/list" 2>/dev/null || echo "(tidak terbaca)"
  } >"$DIR_BUKTI/diagnostik-jembatan.txt" 2>&1 || true
}

# ---------------------------------------------------------------- jalur skrip
perlu_adb
mkdir -p "$DIR_BUKTI"

case "$MODE" in
  --hanya-jembatan|hanya-jembatan)
    PID_APP="$(adb_batas 20 shell pidof "$PAKET" 2>/dev/null | tr -d '\r' | awk '{print $1}')"
    if [ -z "$PID_APP" ]; then
      gagal "aplikasi tidak hidup, jadi jembatan tidak bisa disegarkan tanpa menjalankannya lagi."
      tulis_diagnostik
      exit 1
    fi
    if tunggu_soket && pasang_forward && tunggu_daftar_target >/dev/null; then
      catat "PASS: jembatan DevTools disegarkan untuk PID $PID_APP."
      tulis_diagnostik
      exit 0
    fi
    tulis_diagnostik
    exit 1
    ;;
esac

if ! tunggu_boot; then
  tulis_diagnostik
  exit 1
fi
matikan_gms
if [ "$MODE" != "--mulai-ulang-app" ]; then
  if ! pasang_apk; then
    tulis_diagnostik
    exit 1
  fi
fi

SIAP=1
percobaan_jembatan=1
while [ "$percobaan_jembatan" -le "$PERCOBAAN" ]; do
  catat "Percobaan jembatan $percobaan_jembatan dari $PERCOBAAN."
  if jalankan_app && tunggu_soket && pasang_forward && tunggu_daftar_target >/dev/null; then
    SIAP=0
    break
  fi
  ingat "percobaan $percobaan_jembatan belum siap; aplikasi akan dijalankan ulang lalu dicoba lagi."
  percobaan_jembatan=$((percobaan_jembatan + 1))
done

tulis_diagnostik
if [ "$SIAP" -ne 0 ]; then
  gagal "jembatan DevTools tidak siap sesudah $PERCOBAAN percobaan; lihat $DIR_BUKTI/diagnostik-jembatan.txt."
  exit 1
fi
catat "PASS: jembatan DevTools siap dipakai (PID $PID_APP, tcp:$PORT)."
