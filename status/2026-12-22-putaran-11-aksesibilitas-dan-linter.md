# Putaran 11 — audit aksesibilitas otomatis & linter skrip aplikasi

Tanggal: 22 Desember 2026 · cabang: `aksesibilitas/audit-dan-linter` · Issue #28 · PR #28

## Status

- **Selesai**: dua celah putaran 10 ditutup — nama aksesibel kontrol (termasuk kontrol di dalam modal)
  dan linter skrip aplikasi.
- **Sudah diverifikasi lokal**: `npm test` 0 gagal (termasuk 2 penjaga baru), audit aksesibilitas
  peramban 0 temuan dari 16 temuan awal, audit tampilan tetap 0 temuan, uji ketukan/geser/sisir fitur
  tetap lulus.
- **Menunggu**: CI di PR (Tahap 1 linter, Tahap 2 audit aksesibilitas paralel), lalu penilaian Boss.

## Temuan dan akar masalah

1. **Nama aksesibel belum dijaga.** Laporan citra: pemindai aksesibilitas menemukan **16 temuan** pada
   8 tab × 2 tema (nama kontrol 6, label kolom 10). Kolom yang belum punya nama: `qInput` (cari),
   `scanInput` (keranjang), `logSearch` (catatan), dan pilihan `cartPick` serta `logFilter` belum punya
   label. Sebelum ditambal, pemindai juga melaporkan `cartNote` secara salah karena pemindai awal belum
   membaca `<label for>`; pemindainya diperbaiki dulu supaya temuannya jujur, baru aplikasinya ditambal.
2. **Kontrol di dalam modal luput dari audit peramban.** `photoText` dan `conflictMode` (modal impor)
   tidak punya nama karena modal tertutup saat audit berjalan. Karena itu ditambah penjaga statis
   (`tests/aksesibilitas.test.js`) yang membaca `www/index.html` langsung, jadi celah jenis ini tertutup
   walau peramban tidak pernah membuka modalnya.
3. **Belum ada linter skrip aplikasi.** Gerbang sebelumnya hanya `node --check` (sintaks), jadi sisa
   `debugger`, `var`, `eval`, `console.log`, spasi/tab di akhir baris, indentasi ganjil, dan berkas
   `www/js/*.js` yang lupa didaftarkan di `www/index.html` bisa lolos tanpa terlihat.

## Perubahan

- `tests/e2e/audit_aksesibilitas.py` (baru): audit peramban 8 tab × 2 tema — nama aksesibel kontrol,
  label kolom isian, alternatif gambar, urutan judul, `lang`, dan `tabindex` positif. Pelabuhan 8765,
  membaca `STOKY_WEB`, menulis laporan JSON `laporan-audit-aksesibilitas.json`.
- `tests/aksesibilitas.test.js` (baru): penjaga statis berkas tampilan + **uji negatif** (contoh yang
  sengaja dibuat cacat wajib terdeteksi, contoh rapi wajib bersih) + penjaga bahwa CI menjalankan audit.
- `scripts/lint-js.mjs` (baru) dan `tests/lint-js.test.js` (baru): linter ringan tanpa dependensi
  (debugger, var, eval, console, spasi akhir baris, tab, indentasi kelipatan 2 spasi, pendaftaran
  berkas skrip di `www/index.html`) beserta uji negatifnya.
- `www/index.html`: 7 kontrol diberi `aria-label` (kotak cari, kotak pindai keranjang, pilih barang,
  kotak cari catatan, saring catatan, teks nota, cara menangani konflik impor).
- `.github/workflows/ci-stages.yml`: langkah linter di Tahap 1, job paralel baru
  `Tahap 2 · Audit aksesibilitas` (mengunggah artefak `bukti-audit-aksesibilitas`), dan gerbang hasil
  ikut menilai `HASIL_AKSESIBILITAS`.
- `package.json`: `npm test` menjalankan penjaga aksesibilitas, penjaga linter, dan linter itu sendiri.

## Angka

- Audit aksesibilitas: **16 temuan → 0** (nama 6 → 0, label 10 → 0, gambar 0, judul 0, dasar 0).
- Audit tampilan (putaran 10 tidak berubah): 0 temuan (sentuh 0, kontras 0, penghalang 0, fokus 0).
- Linter skrip: **0 temuan** pada 21 berkas `www/js/*.js`.
- `npm test`: 0 gagal, termasuk 7 pemeriksaan penjaga aksesibilitas dan 6 pemeriksaan penjaga linter.
- Uji peramban lain dijalankan ulang di pelabuhan 8765: `tab_nyangkut` lulus, `sisir_semua_fitur`
  "0 cacat ketukan · 0 gagal dari 32 pemeriksaan", `ketukan_digambar_ulang` 0 gagal.

## Celah yang masih terbuka

- Formatter JavaScript penuh (Prettier/ESLint resmi) belum dipakai karena proyek sengaja tanpa
  dependensi npm; linter ringan ini menutup kebiasaan paling berbahaya, bukan seluruh gaya bahasa.
- Kontrol di dalam modal kini dijaga statis, tetapi belum diuji lewat peramban sungguhan (modal harus
  dibuka dulu); kandidat pekerjaan putaran berikutnya.
- Audit kontras hanya memeriksa teks; ikon dan bingkai belum diukur terhadap WCAG non-teks (1.4.11).

## Kemungkinan bug (belum terbukti)

- Tidak ada temuan baru yang mencurigakan. Yang dicatat: pemindai aksesibilitas hanya menilai elemen
  yang terlihat di 8 tab, jadi halaman yang muncul dari alur tertentu (mis. modal terbuka bertumpuk)
  belum tercakup — sudah dilaporkan di atas sebagai celah, bukan bug.
