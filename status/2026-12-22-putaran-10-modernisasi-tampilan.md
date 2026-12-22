# Putaran 10 — modernisasi tampilan v1.7 (22 Desember 2026)

Ringkas: tampilan Stoky dirapikan jadi satu sistem (token jarak, huruf, sudut, gerak), semua sasaran
jari minimal 44 px, kontras WCAG AA dijaga otomatis, dan uji browser di CI akhirnya memblokir.
Tidak ada perilaku/fitur lama yang diubah.

## Selesai

- **Sistem token tampilan** di `www/css/styles.css` (blok "Polesan tampilan v1.7"): `--space-1..7`,
  `--fs-2xs..2xl`, `--dur-fast`/`--dur`/`--ease`, radius, `--tap-min: 44px`, `--ring`, `--shadow-lift`,
  `--btn-primary-bg`/`--btn-primary-fg`, `--accent-strong` (terang `#3151cf`, gelap `#9db4ff`).
- **Kontras**: aksen tema terang digelapkan ke `#3557d8` (dan `--accent-strong` untuk teks kecil),
  tombol utama memakai token dua tema. Warna aksen lama (`#4169f5`, `rgba(65,105,245,...)`) dihapus,
  jadi bayangan/tanda fokus ikut benar saat tema berganti.
- **Kenyamanan sentuh**: tombol, chip filter, pil tab, input, dan tombol ikon seragam minimal 44 px
  (termasuk `min-height` pada filter cepat Stok yang tadinya 40 px).
- **Tanda fokus**: `.theme-option` tidak lagi `outline:none`; semua kontrol punya ring fokus 3 px seragam.
- **Gerak**: transisi `.97` saat ditekan dan sedikit naik saat disorot, hanya di perangkat berpenunjuk
  (`@media (hover:hover)`); ada blok `prefers-reduced-motion`.
- **Gulir halus global tidak dipakai** (keputusan sadar): membuat `scrollIntoView` animatif, memecahkan
  uji ketukan dan fokus. Celah ini sempat masuk dan sudah dikembalikan.
- **Penjaga baru**: `scripts/lint-www.mjs` (token, sasaran sentuh, kontras, tanda fokus, larangan gulir
  halus, CI memblokir) dan `tests/ui-tokens.test.js` (termasuk uji negatif: penjaga wajib GAGAL kalau
  `--tap-min` diturunkan). Keduanya ikut `npm test` dan tahap 1 CI.
- **CI**: tahap uji browser tidak lagi `continue-on-error`; ada job paralel baru `tampilan-e2e` yang
  menjalankan `tests/e2e/audit_tampilan.py` dan mengunggah tangkapan layar; gerbang hasil menilai keduanya.
  Pemasangan Playwright diulang 3 kali supaya gagal jaringan tidak langsung memerahkan CI.
- **Versi naik ke 1.7**: `android/version.properties` (`versionCode=100006`, `versionName=1.7-release.1.1`),
  `build-apk.yml` (`1.7.<run>.<attempt>`), badge README, dan `RELEASE-NOTES.md` disesuaikan.

## Bukti uji

- `npm test`: 162 + 31 + 26 + 34 + 25 + 10 + 13 pemeriksaan lulus, 0 gagal.
- `tests/e2e/audit_tampilan.py` dua tema, 8 tab, 222 elemen interaktif: **0 temuan**
  (sasaran sentuh 0, kontras 0, penghalang ketukan 0, tanda fokus 0).
- Perbandingan metode sama, CSS `main` vs v1.7: **386 temuan → 0 temuan**
  (sentuh 332 → 0, kontras 50 → 0, penghalang 0 → 0, fokus 4 → 0).
- Uji browser lain: `ketukan_digambar_ulang` 0 gagal, `sisir_semua_fitur` 0 cacat ketukan dari 32
  pemeriksaan, `tab_nyangkut`, `search_cost`, `backup_restore` lulus, tanpa error JS.
- Tangkapan layar sebelum/sesudah: `artifacts/bukti-tampilan/sebelum` dan `.../sesudah`
  (8 tab × 2 tema), plus kontak-sheet `bukti-light-sebelum-sesudah.png` dan `bukti-dark-sebelum-sesudah.png`.

## Belum selesai / perlu keputusan Aku Kamu

- **Verifikasi di APK/emulator**: uji skenario emulator hanya bisa lewat CI (sandbox tidak punya
  Android SDK/adb). Perlu dilihat hasil job emulator pada PR modernisasi; kalau ada yang memerah,
  itu prioritas pertama putaran berikutnya.
- **Seluruh spasi/ukuran lama belum dipindah ke token**: nilai lepas di banyak aturan lama masih ada.
  Token berlaku penuh untuk aturan baru dan komponen utama; pembersihan menyeluruh sebaiknya bertahap
  bersama uji regresi, bukan sekaligus.
- **Uji emulator di branch**: tahap Android di `ci-stages.yml` hanya jalan di `main`/manual, jadi PR
  tidak membuktikan tampilan di WebView asli. Kalau Aku Kamu mau, putaran berikutnya bisa menambah
  jalan cepat manual (`workflow_dispatch`) untuk memicu tahap itu dari branch.

## Dugaan bug / risiko yang tercatat

- **Perilaku hover naik 2 px pada kartu** hanya aktif di perangkat berpenunjuk. Di layar sentuh tidak
  ada gerak tambahan, jadi tidak memperbesar risiko ketukan. Kalau terasa berlebihan di desktop,
  cukup hapus blok `@media (hover:hover)` kartu.
- **`color-mix()` di CSS** sudah dipakai desain lama Stoky (bukan hal baru v1.7), jadi tidak menambah
  syarat WebView baru. Perangkat dengan WebView sangat tua sudah bermasalah sejak sebelum v1.7.
- **Ambang 44 px berlaku untuk elemen yang terlihat**. Elemen yang disembunyikan saat tidak aktif
  (`display:none`) memang tidak diukur; itu sengaja.
