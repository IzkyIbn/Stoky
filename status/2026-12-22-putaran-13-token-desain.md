# Putaran 13 — nilai lepas dipindah ke token desain

Tanggal: 22 Desember 2026 · cabang: `fix/token-desain-30` · isu: #30

## Status

- **Selesai**: nilai mentah di `www/css/styles.css` yang sudah punya token bernilai sama dipindah
  memakai token. **168 penggantian**, tanpa satu pun perubahan tampilan.
- **Sudah diverifikasi lokal**: `npm test` (12 rangkaian) 0 gagal, `node scripts/lint-www.mjs`
  13 LULUS / 0 temuan, uji peramban (audit tampilan, aksesibilitas, ketukan, sisir fitur,
  cadangan-pulih) 0 temuan, dan banding piksel/gaya **identik**.
- **Menunggu**: CI di PR.

## Temuan dan akar masalah

1. **Rekor awal salah hitung.** Alat inventarisasi versi pertama memakai pola pencari deklarasi
   yang ikut memakan karakter pemisah (`;` atau `{`), jadi setiap deklarasi kedua terlewat.
   Karena itu angka "436 nilai lepas" yang dilaporkan sebelumnya tidak sah. Setelah polanya
   diperbaiki (lookbehind), angka sebenarnya: **750 nilai lepas** sebelum, **582** sesudah.
   Penjaga di `tests/token-desain.test.js` memakai pola lookbehind yang sama supaya kesalahan
   ini tidak terulang.
2. **Alat tulis pernah merusak berkas.** Penanda `;` yang dipakai supaya deklarasi pertama ikut
   terbaca sempat ikut tertulis ke berkas keluaran. Satu `;` liar di awal `styles.css` membuat
   peramban membuang seluruh blok `:root` beserta tokennya, sehingga aplikasi tampil tanpa gaya.
   Ketahuan justru karena banding piksel meledak (120.213 perbedaan sifat). Sekarang alat wajib
   memeriksa awal dan akhir berkas tetap sama sebelum keluaran ditulis.
3. **Dua uji lama mematok ejaan nilai mentah** (`tests/run-tests.js`, `tests/ui-guards.test.js`),
   jadi gagal setelah nilainya ditulis sebagai token. Keduanya dibuat sadar-token: menerima
   ejaan lepas maupun token, dan sifat yang dijaga tetap sama, bukan dilonggarkan.
4. **Sisa 582 nilai lepas tidak bisa dituntaskan tanpa keputusan desain.** Nilainya tidak punya
   token bernilai sama (`padding:11px`, `border-radius:12px`, `font-size:8px`, garis rambut
   `1px` 94×, dan lain-lain). Menambah token baru berarti memperluas skala desain, jadi hal ini
   dicatat sebagai usulan keputusan, bukan dikerjakan diam-diam.

## Perubahan

- `www/css/styles.css`: 168 nilai → `var(--token)`, semuanya bernilai sama persis.

Jumlah: **168 nilai** dipindah ke token.

- **jarak** — 87 nilai: `padding:12px` → `var(--space-3)` (18×), `padding:8px` → `var(--space-2)`
  (16×), `gap:8px` → `var(--space-2)` (14×), `padding:4px` → `var(--space-1)` (6×),
  `gap:12px` → `var(--space-3)` (5×), `margin-top:4px` → `var(--space-1)` (5×), dan 15 pola lain
- **ukuran huruf** — 62 nilai: `font-size:10px` → `var(--fs-2xs)` (25×), `font-size:11px` →
  `var(--fs-xs)` (17×), `font-size:12px` → `var(--fs-sm)` (12×), `font-size:14px` →
  `var(--fs-md)` (6×), `font-size:21px` → `var(--fs-xl)` (1×), `font-size:17px` →
  `var(--fs-lg)` (1×)
- **radius** — 10 nilai: `border-radius:10px` → `var(--radius-sm)` (5×),
  `border-radius:13px` → `var(--radius-md)` (4×), `border-radius:18px` → `var(--radius-lg)` (1×)
- **sasaran sentuh** — 6 nilai: `min-height:44px` → `var(--tap-min)` (3×), `height:44px`,
  `min-width:44px`, dan `width:44px` (masing-masing 1×)
- **gerak** — 3 nilai: `transition:.15s` → `var(--dur-fast)` (3×)

Berkas lain:

- `tests/token-desain.test.js` (baru, 5 penjaga): (a) nilai lepas yang punya token sekeluarga
  harus memakai token, (b) token skala hanya didefinisikan sekali di `:root` sehingga aman untuk
  tiga blok tema, (c) ukuran sasaran sentuh 44 px tidak ditulis lepas lagi, (d) rekor nilai
  lepas tidak boleh naik (jarak 202, huruf 53, radius 65), (e) penjaganya benar-benar bisa gagal
  lewat uji negatif dengan cuplikan CSS buatan.
- `package.json`: uji baru ikut rangkaian `npm test`.
- `tests/run-tests.js`, `tests/ui-guards.test.js`: dua penegasan jadi sadar-token.

## Bukti

- Rekor nilai lepas: **750 → 582** (jarak 289→202, ukuran huruf 115→53, radius 75→65,
  sasaran sentuh 124→119, gerak 3→0).
- Banding dua pohon tampilan (sebelum vs sesudah migrasi): **22.016 elemen, 56 sifat,
  0 perbedaan**; **16 tangkapan layar, 54.576.696 piksel, 0 gambar berbeda**.
- Alat banding diuji dulu terhadap dirinya sendiri (pohon sebelum dijalankan dua kali: identik),
  supaya "0 beda" benar-benar bukti dan bukan kebetulan.
- `npm test` exit 0: 162/0, 31/0, 26/0, 34/0, 25/0, 11/0, 7/0, 6/0, lint tampilan 13/0,
  lint skrip aplikasi lulus.
- Catatan kejujuran: 582 nilai lepas sisa dan 3 kelompok properti yang sengaja tidak dipindah
  karena nilai sama tapi beda maksud (`gap:10px` ↔ `--fs-2xs`, `border-radius:12px` ↔
  `--fs-sm`, `padding:11px` ↔ `--fs-xs`) masih terbuka, dan **tidak** diklaim selesai.

## Yang masih terbuka

- 582 nilai lepas sisa menunggu keputusan Kyy soal perluasan skala token (diusulkan jadi isu
  terpisah, bukan dipaksa dengan token yang salah maksud).
- `IzkyIbn/Stoky-rust`: 15 cabang + isu #1 masih menunggu akses Cloudflare dashboard dari Kyy.
