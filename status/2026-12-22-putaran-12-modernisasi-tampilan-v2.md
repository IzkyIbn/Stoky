# Putaran 12 — modernisasi tampilan v2.0 "Stoky Neo"

Tanggal: 22 Desember 2026 · cabang: `feat/ui-modernisasi-v2` · PR #31

## Status

- **Selesai**: rombak tampilan dan animasi putaran 12 — lapisan tema baru, tipografi, mark
  merek kubus, dan gerak masuk yang hemat.
- **Sudah diverifikasi lokal**: `npm test` lulus seluruh rangkaian, `node scripts/lint-www.mjs`
  13 LULUS / 0 temuan, dan audit peramban (tampilan, aksesibilitas, ketukan, geser, sisir fitur,
  cadangan-pulih) 0 temuan.
- **Menunggu**: CI di PR #31 (Tahap 1 linter, Tahap 2 uji + audit tampilan, job `tampilan-e2e`),
  lalu penilaian Boss.

## Temuan dan akar masalah

1. **Tampilan v1.7 sudah benar, tapi terasa tua.** Kartu tanpa bayangan berlapis, tombol utama
   tanpa umpan balik, judul tanpa kerapatan huruf, dan tidak ada gerak masuk sama sekali.
   Menyunting `www/css/styles.css` secara menyeluruh berisiko regresi visual, jadi dipilih
   pendekatan **lapisan tambahan**.
2. **Mark merek lama masih bentuk HP**, sudah tidak cocok dengan identitas "stok sparepart".
   Mark lama juga masih dipakai 4 tempat (header, pratinjau logo, mark bawaan berkas
   `www/js/05-export-settings.js`, favicon) sehingga penggantian harus sinkron.
3. **Animasi berisiko bagi pengguna yang minta gerak minimal dan bagi cetak label.** Karena itu
   semua gerak dipagari `prefers-reduced-motion: no-preference` dan aturan `@media print`.

## Perubahan

- `www/css/neo-v2.css` (baru, 130 baris): 16 token v2.0 (kaca, garis rambut, tepi cahaya,
  `--elev-1/2`, `--sheen`, `--glow-accent`, `--ring-soft`, `--dur-quick/slow`, `--ease-out`,
  `--ease-spring`, `--radius-pill`, `--tap-comfort`), tiga blok tema (terang, gelap eksplisit,
  otomatis lewat `prefers-color-scheme`), 74 baris aturan, dan 8 keyframes.
- `www/index.html`: `<link>` lapisan baru **setelah** `css/styles.css`, plus mark kubus sebaris
  di lencana header dan pratinjau logo.
- `www/js/05-export-settings.js`: mark kubus bawaan untuk pratinjau logo toko.
- `www/assets/stokhp-logo.svg`: favicon memakai kubus (bukan mark HP lama).
- `android-native/res/` dan `android/app/src/main/res/`: `ic_launcher_foreground` (drawable
  dasar + drawable-v24) dan `ic_launcher_monochrome` memakai kubus yang sama.
- `tests/ui-tokens.test.js`: penjaga v2.0 diperluas 37 baris — urutan `<link>`, kelengkapan 16
  token, tiap `var(--x)` punya definisi, mark kubus sinkron di 6 vektor Android + 2 mark HTML +
  mark JS, `min-height:var(--tap-comfort)`, larangan animasi tak berujung, larangan unduhan luar,
  dan aturan cetak.
- `www/css/styles.css` **tidak disentuh**: `git diff main -- www/css/styles.css` kosong.

## Angka

- Berkas tampilan baru: **1** (`www/css/neo-v2.css`, 9,2 kB); berkas tampilan lama yang diubah: **0**.
- Token desain baru: **16**, semua terpakai di lapisan aturan (tidak ada token mati).
- Keyframes baru: **8**, durasi **160–340 ms**, **0** animasi tak berujung.
- Mark kubus: 4 tempat sinkron + 6 vektor Android; verifikasi piksel mark lama → baru
  (kubus terbaca di tema terang dan gelap, muka atas 2:1 sesuai viewBox).
- `npm test`: 0 gagal (rangkaian 162 + 8 suite lain), lint tampilan 13 LULUS / 0 temuan.
- Audit peramban lokal: tampilan 0 temuan, aksesibilitas 0 temuan, sisir semua fitur 0 gagal
  dari 32 pemeriksaan, cadangan-pulih 25 lulus / 0 gagal.

## Celah yang masih terbuka

- **Nilai lepas di `www/css/styles.css` belum dipindah ke token** — itu Issue #30, dikerjakan
  terpisah supaya PR tampilan ini tetap kecil dan tidak menambah regresi.
- **Berkas biner ikon tidak diganti**: `android-native/res/mipmap-*/ic_launcher.png` dan layar
  splash tetap gambar lama (alat ini tidak bisa mengirim PNG biner). Ikon adaptif, monokrome,
  dan favicon sudah kubus.
- **`tests/run-tests.js` tidak diubah** di putaran ini: penjaga mark Android yang dulu mengecek
  geometri HP lama digantikan penjaga kubus di `tests/ui-tokens.test.js`. Berkas uji lama sengaja
  dibiarkan apa adanya supaya riwayat penjaga tetap bisa dibaca.
- **Belum diuji di perangkat Android fisik**; ikon peluncur baru hanya bisa dipastikan lewat
  build CI dan uji emulator.
