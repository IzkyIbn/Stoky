Uji browser opsional (Python + Playwright, Chromium). Bukan bagian dari `npm test`.

    pip install playwright && playwright install chromium
    cd www && python3 -m http.server 8765 &
    python3 tests/e2e/backup_restore.py
    python3 tests/e2e/all_buttons.py 1280   # desktop
    python3 tests/e2e/all_buttons.py 390    # lebar HP
- `python3 tests/e2e/search_cost.py`  # harga modal di pencarian, debounce, batas kartu
- `python3 tests/e2e/tab_nyangkut.py` # tab, nota filter, dan pil indikator (folder & tabel)
- `python3 tests/e2e/ketukan_digambar_ulang.py` # ketukan yang tertelan saat daftar digambar ulang

`ketukan_digambar_ulang.py` menjaga perbaikan Issue #15: tombol +1/-1, kasir, judul folder, baris
keranjang, dan "Kelola Stok" harus tetap bekerja walau daftarnya digambar ulang atau tata letaknya
bergeser antara jari menekan dan mengangkat. Selain tiga perlakuan itu, berkas ini juga mengirim
urutan tekan-ulang-angkat yang berhenti di pointerup tanpa click, meniru WebView Android: pada
kode sebelum perbaikan, seluruh pemeriksaan itu gagal (tanpa perbaikan, satu ketukan hanya
dikerjakan lewat peristiwa click). Uji yang sama memastikan satu ketukan tidak dihitung dua kali
dan ketukan cepat berturut-turut atau aktivasi lewat papan tuts tetap dihitung. Alamat situs bisa
diarahkan dengan `STOKY_WEB` (mis. ke salinan versi lama untuk memastikan uji ini memang bisa gagal).

Daftar Stok punya dua tampilan: folder per kategori (bawaan) dan tabel datar. Keduanya memakai
penanda `data-row-id` yang sama, jadi uji di atas menghitung baris dan menyorot baris tujuan lewat
penanda itu, bukan lewat `#tbody` yang memang kosong saat tampilan folder dipakai.

## Skenario di emulator Android (tanpa Playwright)

`android_webview_smoke.py` menjalankan pemeriksaan yang sama di WebView aplikasi yang benar-benar
terpasang di emulator. Penghubungnya `cdp_ws.py`, klien Chrome DevTools Protocol buatan sendiri
yang hanya memakai modul bawaan Python (socket, base64, hashlib, json, struct). Playwright
`connect_over_cdp` tidak dipakai karena endpoint WebView Android menolak permintaan
`Browser.setDownloadBehavior`: "Browser context management is not supported". Karena itu pula
tidak ada jalan pintas `STOKY_ALLOW_SKIP`; kalau jembatan CDP tidak bisa dipakai, tahap emulator
di CI gagal, bukan lewat.

    # di komputer dengan emulator/HP yang tersambung adb
    adb install -r artifacts/StokHP-debug.apk
    adb shell am start -W -n com.stoky.kyy/.MainActivity
    PID="$(adb shell pidof com.stoky.kyy | tr -d '\r')"
    adb forward tcp:9222 "localabstract:webview_devtools_remote_$PID"
    STOKY_CDP=http://127.0.0.1:9222 STOKY_ARTIFACT_DIR=artifacts/emulator \
      python3 tests/e2e/android_webview_smoke.py

Keluaran: 45 pemeriksaan (PASS/FAIL) plus berkas `hasil-skenario.json`, `layar-webview.png`, dan
`layar-folder-stok.png` di `STOKY_ARTIFACT_DIR`. Selain tampilan tab, kontras tema, dan alur
kasir, tahap ini juga memeriksa daftar Stok gaya folder (folder per kategori, buka/tutup satu
folder, tombol buka/tutup semua, tombol Tabel, dan pilihan tampilan yang diingat) serta kolom
angka harga: angka 0 bawaan hilang saat kolom ditekan, harga yang sudah diketik tetap utuh, dan
kolom yang ditinggal kosong kembali ke 0. Temuan tampilan yang sudah diketahui dicatat sebagai
`CATATAN`, bukan kegagalan.

Kalau soket DevTools ditutup di tengah skenario (pernah terjadi di emulator CI, bukan karena
aplikasinya salah), klien menyambung ulang ke target WebView yang sama lalu melanjutkan
pemeriksaan; jumlah sambungan ulang dan perubahan URL target dicatat sebagai `CATATAN` di
`hasil-skenario.json`, sementara galat dari aplikasi tetap dilaporkan sebagai `FAIL`. Uji klien CDP-nya sendiri bisa dijalankan tanpa peramban Android, misalnya dengan
Chromium headless yang membuka `http://127.0.0.1:8765/index.html`:

    chrome --headless=new --no-sandbox --remote-debugging-port=9411 \
      --user-data-dir=/tmp/profil-cdp --window-size=393,851 http://127.0.0.1:8765/index.html
    STOKY_CDP=http://127.0.0.1:9411 python3 tests/e2e/android_webview_smoke.py
