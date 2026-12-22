# Status pengerjaan — putaran finishing PR #11 (22 Desember 2026)

Cabang: `fix/kontras-gelap-nama-kosong-uji-emulator` · Pull request
[#11](https://github.com/IzkyIbn/Stoky/pull/11) · **belum digabung ke `main`**, menunggu lampu
hijau Aku Kamu setelah tahap Boss menyatakan hasilnya final.

## 1. Ringkasan

Perbaikan bug "nyangkut" dari laporan Aku Kamu sudah masuk cabang, workflow uji emulator bertahap
sudah dibangun, dan celah terakhir dari putaran sebelumnya (skenario emulator selalu berstatus
SKIP) sudah ditutup dengan mengganti Playwright ke klien CDP sendiri. Yang tersisa hanya
keputusan Aku Kamu untuk menggabungkan PR ke `main` dan menerbitkan catatan rilis.

Status singkat per bagian:

| Bagian | Status |
|--------|--------|
| Perbaikan bug tampilan & validasi (putaran 4) | selesai |
| Dua defect yang ditangkap CI (putaran 5) | selesai |
| Skenario emulator benar-benar jalan, bukan SKIP (celah S6) | selesai di cabang, menunggu verifikasi CI |
| Uji penjaga & dokumen ikut disesuaikan | selesai |
| Gabung ke `main` + catatan rilis | belum, menunggu keputusan Aku Kamu |

## 2. Sudah selesai

### 2.1 Perbaikan tampilan dan validasi (putaran 4)

- **Kontras tema gelap.** Teks putih di atas aksen kembali terbaca: putih di atas `#ff7891`
  naik dari 2,52:1 ke **7,53:1**, dan putih di atas `#7792ff` naik dari 2,86:1 ke **6,62:1**
  (`--accent-contrast` dan `--danger-contrast` kini ikut ditetapkan, termasuk saat mode
  "ikuti sistem" berakhir gelap).
- **Nama barang hanya berisi spasi ditolak** sebelum barang disimpan, dan modal tetap terbuka
  supaya Aku Kamu bisa langsung membetulkan isian.
- **Tombol Bersihkan riwayat** tidak lagi menghapus log seketika; muncul dialog konfirmasi, dan
  membatalkannya tidak mengubah apa pun.
- **Daftar saran di tab Cari** mengalir di kolomnya sendiri (`position:static`), tidak lagi
  melayang menutupi chip filter kategori di bawahnya.
- **Empat tombol aksi dasbor** (Peringatan stok, Impor, Kasir, Saran) memakai sasaran sentuh
  minimal 44 px.

### 2.2 Dua defect yang ditangkap CI (putaran 5)

Keduanya ketemu justru karena workflow baru, dan keduanya sudah dibereskan di cabang yang sama:

1. `android-native/MainActivity.java` memakai `BuildConfig` yang tidak dibangkitkan modul app
   (namespace tanpa `buildFeatures.buildConfig true`), sehingga `compileDebugJavaWithJavac`
   gagal. Diganti `(getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0`, jadi
   Gradle dan `build-apk.yml` tidak perlu disentuh.
2. Skrip runner emulator ditulis multi-baris, padahal runner menjalankan setiap baris sebagai
   `sh -c` terpisah sehingga blok `if/fi` terpotong dan nilai `$PID` hilang. Kini satu baris.

### 2.3 Skenario emulator benar-benar jalan, bukan SKIP (celah S6)

Masalah lama: `Playwright.connect_over_cdp` ke `webview_devtools_remote` selalu ditolak endpoint
WebView Android dengan `Browser.setDownloadBehavior: Browser context management is not supported`,
sehingga seluruh pemeriksaan berakhir `SKIP` dan tahap emulator hijau tanpa membuktikan apa pun.

Yang berubah:

- **Baru:** `tests/e2e/cdp_ws.py` — klien Chrome DevTools Protocol buatan sendiri, hanya memakai
  modul bawaan Python (`socket`, `base64`, `hashlib`, `json`, `struct`, `urllib`). Menangani
  jabat tangan WebSocket, bingkai terpecah, PING/PONG, muatan besar, dan pelaporan galat yang jelas.
- **Ditulis ulang:** `tests/e2e/android_webview_smoke.py` memakai klien itu. Berisi **31 pemeriksaan**
  yang menyentuh aplikasi yang benar-benar terpasang: judul aplikasi, lima tab, tambah barang lewat
  formulir, penolakan nama hanya spasi, kontras tema gelap, chip filter dan tumpang tindih daftar
  saran (`elementFromPoint`), nota filter stok, keranjang kasir, konfirmasi Bersihkan riwayat,
  sasaran sentuh 44 px, dan pembersihan data uji.
- **`STOKY_ALLOW_SKIP` dicabut.** Kalau jembatan CDP tidak bisa dipakai, tahap emulator gagal,
  bukan lewat. Tidak ada lagi jalan pintas yang bisa membuat "hijau" tanpa bukti.
- **Workflow** `.github/workflows/android-emulator.yml` tidak lagi memasang Playwright; ditambah
  langkah kecil yang memastikan `cdp_ws` bisa dimuat tanpa pustaka luar. Runner emulator juga
  diberi percobaan ulang saat mencari PID aplikasi dan saat menunggu `/json/list` siap, supaya
  tahap ini tidak gagal hanya karena emulator lambat panas.
- **Penjaga** di `tests/ui-guards.test.js` dan `tests/e2e/README.md` ikut disesuaikan: berkas uji
  tidak boleh memakai Playwright/`connect_over_cdp`/`STOKY_ALLOW_SKIP`, klien CDP tidak boleh
  bergantung pada pustaka pihak ketiga, dan tahap emulator tidak boleh memasang apa pun.
- Data uji yang ditulis ke emulator (`EMU-001`) dihapus lagi di akhir skenario, jadi artefak tidak
  meninggalkan sisa di aplikasi kalau skenario dijalankan di HP sendiri.

### 2.4 Bukti yang sudah didapat (perangkat pengembangan, bukan emulator Android)

- Klien CDP diuji tanpa emulator: jabat tangan, perintah, peristiwa, muatan balasan 400 KB, dan
  deteksi galat CDP — lulus; bingkai pesan yang dipecah jadi dua, PING yang harus dijawab PONG,
  dan penutupan sambungan oleh server — lulus.
- `android_webview_smoke.py` dijalankan dengan Chromium headless 161 pada viewport HP 393x851:
  **31 pemeriksaan, 0 gagal, 0 catatan**.
- `npm test`: **254 pemeriksaan, 0 gagal** (sebelumnya 253; bertambah satu penjaga baru).
- `python3 scripts/check-dom-contract.py`: lulus, 155 id terpakai semuanya ada di `www/index.html`.

## 3. Belum selesai

- **Gabung PR #11 ke `main`** dan **catatan rilis** baru: menunggu tahap Boss menyatakan final dan
  lampu hijau Aku Kamu. Merge tidak dilakukan lebih dulu dengan sengaja.
- **Verifikasi CI di emulator sungguhan** untuk versi skenario yang baru: dijalankan di cabang yang
  sama setelah catatan ini masuk; angka hasilnya dicatat di bagian 6 begitu selesai.
- **Ceklis penerimaan tahap 4 di Android** belum pernah lewat karena skenario lama selalu `SKIP`.
  Jadi 31 pemeriksaan itu baru terbukti di Chromium headless; perbedaan perilaku khas WebView
  Android (mis. izin, keyboard, `dumpsys`) masih mungkin muncul dan akan terlihat sebagai `FAIL`
  di CI, bukan disembunyikan.

## 4. Bug yang masih ada

| ID | Tingkat | Temuan | Kenapa dibiarkan | Status |
|----|---------|--------|------------------|--------|
| BUG-13 | rendah | `versionCode`/`versionName` di `android/app/build.gradle` selalu tertinggal dari nomor rilis | `build-apk.yml` menulis ulang nilainya sendiri tiap build, dan berkas itu tidak boleh disentuh di pekerjaan ini | sengaja tidak diperbaiki, sudah dicatat di `docs/laporan-bug-hunt.md` |
| — | rendah | `tests/e2e/backup_restore.py` gagal di peramban biasa karena plugin `CsvExport` tidak ada | sudah gagal sebelum pekerjaan ini (bukan regresi); uji itu memang perlu lingkungan Capacitor | terbuka, sudah dikenal |

Tidak ada bug tingkat tinggi atau sedang yang masih terbuka di catatan saat ini.

## 5. Kemungkinan bug (dugaan, belum terkonfirmasi)

Daftar ini sengaja dipisah supaya tidak tertukar dengan bug yang sudah terbukti. Semuanya perlu
bukti tambahan sebelum diperbaiki.

1. **`Page.captureScreenshot` di WebView Android.** Di Chromium biasa tangkapan layar lewat CDP
   berhasil, tetapi beberapa versi WebView mematikan domain `Page` sebagian. Kalau di emulator
   gagal, skrip hanya mencatat `CATATAN` dan tetap lulus — jadi tidak ada salah lapor, tapi juga
   tidak ada bukti gambar. Perlu dilihat di artefak run pertama.
2. **Error JavaScript yang terjadi sebelum klien CDP menyambung.** Klien memasang `Runtime.enable`
   dan `Page.enable` setelah aplikasi terbuka, jadi galat saat pemuatan awal berpotensi tidak
   tertangkap. Kalau ingin lebih ketat, galat bisa dipanen dari `logcat` yang sudah ikut diunggah.
3. **Ketergantungan pada `/json/list` versi WebView.** Klien menyeragamkan alamat
   `webSocketDebuggerUrl` ke inang:porta `STOKY_CDP`, dengan asumsi kenamaan itu benar. Belum
   diuji pada WebView Android asli.
4. **Waktu panas emulator.** PID aplikasi dan kesiapan DevTools socket kini dicoba berulang, tapi
   jumlah percobaannya masih tebakan. Kalau CI pernah gagal karena jembatan belum siap, angkanya
   perlu dinaikkan.
5. **Usulan `paths-ignore` pada `Build Release APK`** supaya perubahan dokumen/uji saja tidak
   menerbitkan APK baru: sudah diusulkan sejak putaran 2, belum diputuskan. Bukan bug, tapi
   perubahan perilaku rilis yang butuh persetujuan Aku Kamu.

## 6. Verifikasi CI

Diisi setelah run pada cabang ini selesai (bagian ini yang harus dicek ulang sebelum merge):

- `CI Bertahap` pada cabang: _menunggu_.
- `Uji Emulator Android` pada cabang: _menunggu_. Yang dipastikan dari artefak
  `bukti-emulator-android`: `hasil-skenario.json` berstatus `LULUS` dengan `jumlah_pemeriksaan`
  31 dan `jumlah_gagal` 0 — bukan lagi `SKIP`.

## 7. Hal penting lain

- **Batas ruang lingkup.** Semua pekerjaan hanya di `IzkyIbn/Stoky`. `IzkyIbn/Stoky-rust` tidak
  disentuh sama sekali; tangkapan layar CI-nya hanya contoh gaya tahapan.
- **Berkas yang tidak boleh berubah.** `.github/workflows/build-apk.yml` tidak diubah. Release
  bertanda tangan tetap dibangun dan diterbitkan hanya setelah perubahan masuk `main`.
- **Gerbang hasil.** Workflow `android-emulator.yml` berjenjang: persiapan → dua jalur paralel
  (uji Node, drift native & aset) → build APK debug → skenario emulator → gerbang ringkasan.
  Gerbang menutup kalau ada tahap wajib yang gagal; tahap build yang dilewati pada pull request
  dihitung "lewat", bukan gagal.
- **Jalur tulis ke GitHub dari ruang kerja.** `git push`/`git fetch` ditolak proksi, jadi commit
  dikirim lewat Git Data API (`gh api ... --input -`). Tanpa `--input -` permintaan jadi GET dan
  API menjawab 404 yang menyesatkan.
- **Alur kerja.** Pekerjaan mengikuti `ai-delivery-team`: Research → Planner → Engineering →
  Designer → Bug Hunter → Finishing → Boss/Mentor, dijalankan berurutan oleh agen yang sama.
- **Kalau perlu mengulang uji.** Skenario bisa dijalankan sendiri di HP yang tersambung `adb`;
  langkahnya ada di `tests/e2e/README.md`, termasuk cara mengujinya dengan Chromium headless tanpa
  emulator Android.
