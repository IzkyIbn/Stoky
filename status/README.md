# Catatan status pengerjaan Stoky

Folder ini dipakai tahap **Finishing** di alur `ai-delivery-team` untuk meninggalkan jejak yang
jujur tentang pekerjaan yang sedang berjalan: apa yang sudah selesai, apa yang belum, bug yang
masih ada, dugaan bug yang belum terkonfirmasi, dan hal-hal penting lain yang perlu diketahui
sebelum menyentuh kode lagi.

Bacaan cepat, bukan pengganti dokumen utama:

| Butuh apa | Lihat |
|-----------|-------|
| Rencana tahapan & rancangan workflow bertahap | `rencana-tahapan-stoky.html` (dokumen terpisah, di berkas simpanan Aku Kamu) |
| Daftar bug lengkap beserta tingkatnya | `docs/laporan-bug-hunt.md` |
| Panduan teknis aplikasi & CI | `docs/panduan-teknis.md` |
| Catatan putaran terakhir | berkas per tanggal di folder ini |

Aturan singkat: satu berkas per putaran finishing, diberi nama `YYYY-MM-DD-<ringkas>.md`, dan
yang terbaru berlaku. Jangan menghapus catatan lama; kalau sebuah temuan sudah beres, tandai
`beres` di berkas baru, jangan sunting riwayatnya.

## Isi catatan

- `2026-12-22-putaran-13-token-desain.md` — putaran 13: 168 nilai lepas di
  `www/css/styles.css` dipindah ke token desain (isi isu #30), penjaga `tests/token-desain.test.js`,
  rekor nilai lepas 750 -> 582, banding tampilan identik, dan dua alat bantu yang sempat salah
  hitung lalu diperbaiki.
- `2026-12-22-putaran-12-modernisasi-tampilan-v2.md` — putaran 12: lapisan tampilan v2.0
  "Stoky Neo" (`www/css/neo-v2.css`, 16 token + 8 keyframes), mark merek kubus di 4 tempat
  dan 6 vektor Android, gerak hemat yang patuh gerak minimal; `www/css/styles.css` dibiarkan
  identik dengan `main`.
- `2026-12-22-putaran-11-aksesibilitas-dan-linter.md` — putaran 11: audit aksesibilitas peramban
  (nama kontrol & label kolom) 16 temuan -> 0, penjaga statis berkas tampilan, dan linter ringan
  skrip aplikasi; keduanya ikut `npm test` dan CI bertahap.
- `2026-12-22-putaran-10-modernisasi-tampilan.md` — putaran 10: sistem token tampilan v1.7,
  sasaran sentuh 44 px, kontras AA dijaga otomatis, uji browser CI memblokir, versi naik ke 1.7.
- `2026-12-22-putaran-6-7-chip-dan-folder.md` — putaran 6–7: akar masalah ketukan chip filter
  yang hilang di WebView Android, fitur folder kategori stok, kolom Modal/Jual auto-kosong,
  penguatan harness uji emulator, dan sisa celah yang masih terbuka.
- `2026-12-22-putaran-finishing-pr11.md` — putaran 4–6: kontras tema gelap, nama hanya spasi,
  konfirmasi Bersihkan riwayat, tata letak popover tab Cari, sasaran sentuh dasbor, workflow
  `android-emulator.yml` bertahap, dan penggantian Playwright dengan klien CDP sendiri.
