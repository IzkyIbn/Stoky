# Status pengerjaan — putaran 6–7 (22 Desember 2026)

Cabang: `feat/folder-kategori-stok` ([PR #12](https://github.com/IzkyIbn/Stoky/pull/12)) dan
`fix/ketukan-chip-webview` ([PR #13](https://github.com/IzkyIbn/Stoky/pull/13)) · **belum digabung
ke `main`**, menunggu lampu hijau Aku Kamu setelah tahap Boss menyatakan hasilnya final.
`main` saat catatan ini ditulis: `99e4bf91aef906422302809a87bcf12b2136e8dd`.

## 1. Ringkasan

| Bagian | Status |
|--------|--------|
| Bug "nyangkut": ketukan chip filter 'LCD' hilang di WebView Android | akar masalah ditemukan, diperbaiki di PR #13 |
| Fitur folder kategori stok + kolom Modal/Jual auto-kosong | selesai di PR #12, uji lokal lulus |
| Uji emulator yang rapuh (titik ketuk basi) | diperkuat di PR #12 |
| Buka PR + lampiran bukti | selesai (PR #12, PR #13, catatan ini) |
| Gabung ke `main` + catatan rilis | belum, menunggu keputusan Aku Kamu |

## 2. Bug yang diperbaiki

**Gejala.** Uji emulator Android di `main` gagal pada satu pemeriksaan: ketukan pertama pada chip
'LCD' di tab Cari tidak mengaktifkan chip itu. Jejak peristiwanya berhenti di
`['pointerdown', 'mousedown']` tanpa `pointerup`/`click`.

**Akar masalah.** Chip digambar ulang (`renderChips()`/`renderInventory()`) tepat setelah jari
menekan, dan papan tuts yang menutup ikut menggeser tata letak. Saat jari diangkat, elemen yang
tadi ditekan sudah diganti, jadi peramban tidak lagi mengirim `click` ke chip itu dan chip tampak
tidak bereaksi.

**Perbaikan (PR #13, cabang `fix/ketukan-chip-webview`, commit `b036a0d9`).**

- `pasangAksiKetuk()` di `www/js/02-core.js`: nilai chip dicatat saat jari **menekan**, dijalankan
  saat jari **mengangkat** selama geseran di bawah 14 px, sehingga menggulir baris chip tetap aman.
- `terapkanFilter()` di `www/js/04-cart.js`: satu pintu untuk kategori & merek, dipakai jalur
  ketukan maupun jalur `click` (papan tuts/Enter), dengan penjaga 800 ms agar satu pilihan tidak
  menggambar ulang daftar dua kali.

## 3. Bukti

**Percobaan ulang di `main` (wajib dua kali).**

| Run | Hasil |
|-----|-------|
| [50988048413](https://github.com/IzkyIbn/Stoky/actions/runs/50988048413) | gagal: `FAIL ketukan pertama pada chip 'LCD' ... peristiwa=['pointerdown','mousedown']` (31 pemeriksaan, 1 gagal) |
| [50989358474](https://github.com/IzkyIbn/Stoky/actions/runs/50989358474) | gagal lebih awal: titik tengah `#openAddBtn` selalu tertutup elemen lain (16 pemeriksaan, 4 gagal) |

Dua percobaan berturut-turut gagal, jadi ini bukan kambuhan sesekali. Run kedua gagal di tempat
lain dalam kelas masalah yang sama: ketukan yang mendarat di koordinat basi karena tata letak
masih bergeser. Kegagalan aslinya ada di run `50981795054`.

**Reproduksi lokal (Chromium 393x851, menggambar ulang daftar chip di antara tekan dan angkat):**

| Keadaan | Hasil ketukan |
|---------|---------------|
| `main` tanpa perbaikan | `aktif=['Semua','Semua']`, `fCat=ALL`, peristiwa `['pointerdown','mousedown']` |
| dengan perbaikan | `aktif=['LCD','Semua']`, `fCat=LCD` |

**Uji lokal lain.** `npm test` lulus (268 pemeriksaan, 0 gagal; rangkaian `ui-guards` 18 lulus),
uji browser 105 pemeriksaan lulus (`tab_nyangkut` 16, `all_buttons` 80, `search_cost` 9), dan
skenario emulator yang dijalankan lokal (Chromium + CDP) 45 pemeriksaan lulus.

**CI.** PR #13: tahap CI Bertahap hijau; run Uji Emulator pertamanya gagal karena masalah
infrastruktur (jembatan CDP WebView tidak bisa dihubungi, PID aplikasi kosong), bukan karena
pemeriksaan aplikasi, dan sudah dijalankan ulang. PR #12: uji emulator dijalankan ulang setelah
perbaikan chip dan penguatan harness ikut masuk ke cabangnya.

## 4. Celah yang masih ada

1. **Uji emulator mudah gagal karena ketukan basi.** Dua kegagalan terakhir di `main` bukan soal
   fitur, tapi soal harness: modal masih bergeser sesudah papan tuts menutup ketika titik ketuk
   diukur. PR #12 menguatkan ini: titik diukur setelah tata letak tenang (`tunggu_tenang`),
   ketukan penting diverifikasi efeknya lalu diukur ulang bila belum berefek, dan ketukan Simpan
   pada skenario nama kosong wajib terbukti sampai ke aplikasi.
2. **`versionCode`/`versionName` di `android/app/build.gradle`** masih statis (BUG-13) dan
   sengaja dibiarkan; rilis memakai `VERSION_NAME` dari workflow.
3. **`tests/e2e/backup_restore.py`** masih membutuhkan Capacitor, jadi belum bisa jalan di jalur
   web murni (temuan lama, belum disentuh putaran ini).
4. **Bukti uji emulator untuk fix chip** belum lengkap: run PR #13 yang hijau masih ditunggu
   (percobaan pertama gagal karena infrastruktur).

## 5. Bug yang mungkin (belum terkonfirmasi)

- Ketukan pada elemen mana pun yang digambar ulang tepat setelah jari menekan berpotensi hilang
  dengan pola yang sama (chip filter sudah ditangani; tombol baris Stok, tombol folder, dan
  tombol keranjang belum diuji khusus dengan pola tekan-gambar-ulang-angkat).
- Kegagalan run `50989358474` (`#openAddBtn` tertutup) belum dipastikan apakah murni harness atau
  ada popover yang benar-benar menutupi tombol di WebView; perlu jejak ketukan dari harness baru
  sebelum disimpulkan sebagai bug aplikasi.

## 6. Yang perlu keputusan Aku Kamu

- Urutan penggabungan: sarannya PR #13 dulu (perbaikan kecil dan terfokus), lalu PR #12.
- Catatan rilis untuk perubahan yang masuk `main` putaran ini (fitur folder kategori stok,
  kolom Modal/Jual auto-kosong, perbaikan tab Stok) sudah disiapkan lewat mekanisme rilis
  otomatis saat push ke `main`; bunyinya menunggu keputusan akhir.
