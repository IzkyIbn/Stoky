# Status pengerjaan — putaran 6–7 (22 Desember 2026)

Cabang: `fix/ketukan-chip-webview` ([PR #13](https://github.com/IzkyIbn/Stoky/pull/13)) dan
`feat/folder-kategori-stok` ([PR #12](https://github.com/IzkyIbn/Stoky/pull/12)) · **keduanya sudah
digabung ke `main`** dengan lampu hijau Aku Kamu dan urutan #13 → #12.

`main` sesudah penggabungan: `e4c6ed1ec31d6860c8687e4242221b0a81bd2499`.

## 1. Ringkasan

| Bagian | Status |
|--------|--------|
| Bug "nyangkut": ketukan chip filter 'LCD' hilang di WebView Android | selesai di PR #13, terkirim sebagai rilis `v1.6.25.1` |
| Fitur folder kategori stok + kolom Modal/Jual auto-kosong | selesai di PR #12, sudah di `main` |
| Uji emulator rapuh (titik ketuk basi) | diperkuat di PR #12 (ukuran ulang + verifikasi efek ketukan) |
| Uji emulator merah karena kematian proses Google Play services | ditangani di PR #12, dilacak di isu [#16](https://github.com/IzkyIbn/Stoky/issues/16) |
| Penjaga kontrak workflow mengenali klien CDP sendiri | diperbaiki, `npm test` 269 lulus |
| Gabung ke `main` + catatan rilis tiga item | selesai (PR #13 lalu PR #12) |
| Sisa temuan tingkat rendah | dicatat sebagai isu [#15](https://github.com/IzkyIbn/Stoky/issues/15), [#17](https://github.com/IzkyIbn/Stoky/issues/17) |

## 2. Bug yang diperbaiki

**Gejala.** Uji emulator Android di `main` gagal pada satu pemeriksaan: ketukan pertama pada chip
'LCD' di tab Cari tidak mengaktifkan chip itu. Jejak peristiwanya berhenti di
`['pointerdown', 'mousedown']` tanpa `pointerup`/`click`, jadi chip tampak "nyangkut".

**Akar masalah.** Chip digambar ulang (`renderChips()`/`renderInventory()`) tepat setelah jari
menekan, dan papan tuts yang menutup ikut menggeser tata letak. Saat jari diangkat, elemen yang
tadi ditekan sudah diganti, jadi peramban tidak lagi mengirim `click` ke chip itu.

**Perbaikan (PR #13, cabang `fix/ketukan-chip-webview`).**

- `pasangAksiKetuk()` di `www/js/02-core.js`: nilai chip dicatat saat jari **menekan**, dijalankan
  saat jari **mengangkat** selama geseran di bawah 14 px, sehingga menggulir baris chip tetap aman.
- `terapkanFilter()` di `www/js/04-cart.js`: satu pintu untuk kategori & merek, dipakai jalur
  ketukan maupun jalur `click` (papan tuts/Enter), dengan penjaga 800 ms agar satu pilihan tidak
  menggambar ulang daftar dua kali.

Bukti sesudah perbaikan, dari emulator Android sungguhan:

```
PASS ketukan pertama pada chip 'LCD' langsung mengaktifkannya
PASS tekan kolom Modal: angka 0 bawaan langsung hilang tanpa dihapus manual
PASS tombol Kelola Stok membuka tab Stok
PASS nota filter stok menjelaskan daftar yang tersaring
Ringkasan: 45 pemeriksaan, 0 gagal, 0 catatan.
```

## 3. Bukti CI

| Run | Perubahan | Hasil |
|-----|-----------|-------|
| [50988048413](https://github.com/IzkyIbn/Stoky/actions/runs/50988048413) | `main` sebelum perbaikan | gagal: chip 'LCD' tetap `['Semua','Semua']` (31 pemeriksaan, 1 gagal) |
| [50989358474](https://github.com/IzkyIbn/Stoky/actions/runs/50989358474) | `main` sebelum perbaikan | gagal: titik tengah `#openAddBtn` tertutup elemen lain (16 pemeriksaan, 4 gagal) |
| [51001844474](https://github.com/IzkyIbn/Stoky/actions/runs/51001844474) | ujung cabang PR #12 | **hijau**: Tahap 4 `45 pemeriksaan, 0 gagal, 0 catatan` |
| [51001844458](https://github.com/IzkyIbn/Stoky/actions/runs/51001844458) | ujung cabang PR #12 | **hijau**: CI Bertahap 19 lulus |
| [50993623648](https://github.com/IzkyIbn/Stoky/actions/runs/50993623648) | `main` @`410f1de6` | hijau: Build Release APK → rilis `v1.6.25.1` |

Dua kegagalan pertama di `main` terjadi berturut-turut, jadi masalahnya bukan kambuhan sesekali.
Keduanya ada di kelas masalah yang sama: ketukan mendarat di koordinat basi karena tata letak
masih bergeser ketika titik ketuk diukur.

## 4. Yang dirapikan selain bug

1. **Penjaga kontrak workflow** di `tests/ui-guards.test.js` menuntut baris impor yang persis
   (`from cdp_ws import GalatCdp, KlienCdp`), sehingga penambahan `GalatSambungan` untuk galat
   transport ikut menggagalkan "Tahap 2 · Uji logika aplikasi". Penjaga kini memeriksa **asal**
   impornya (tetap dari `cdp_ws`, bukan pustaka luar), lalu ditambah pemeriksaan baru bahwa
   percobaan kedua di tahap emulator hanya boleh dipicu penanda galat transport.
2. **Klien CDP tahan soket putus.** `tests/e2e/cdp_ws.py`: soket hilang jadi `GalatSambungan`
   (bukan `assert`), dan pemilihan target WebView diulang maksimal tiga kali dengan jeda satu
   detik. Galat aplikasi tetap `GalatCdp` tanpa pengulangan.
3. **Penanda jujur di bukti.** `hasil-skenario.json` menyimpan `galat_transport` dan catatan
   `sambungan_dibangun_ulang`, sehingga pengulangan tidak menyembunyikan kegagalan nyata.
4. **Tahap emulator tidak lagi ditekan memori.** Google Play services dinonaktifkan lebih dulu
   (`pm disable-user --user 0 com.google.android.gms`), RAM `4096M`, `cores: 4`, `heap-size: 256M`.

## 5. Celah yang diriset ulang

| Celah | Keadaan sesudah putaran ini |
|-------|------------------------------|
| Ketukan basi di harness emulator | tertutup: pengukuran menunggu tata letak tenang, ketukan penting diverifikasi efeknya lalu diukur ulang |
| Jembatan DevTools putus di tengah skenario | tertutup di harness: sambung ulang maksimal tiga kali, hanya untuk galat transport |
| Kematian proses Google Play services menyeret aplikasi | ditangani (GMS dinonaktifkan), sisa risiko dilacak di isu #16 |
| Ketukan hilang pada elemen lain yang digambar ulang persis setelah jari menekan | belum terkonfirmasi, dilacak di isu #15 |
| `versionCode`/`versionName` statis (BUG-13) | sengaja dibiarkan, dilacak di isu #17 |
| `tests/e2e/backup_restore.py` butuh Capacitor | belum disentuh, dilacak di isu #17 |
| Bukti emulator untuk fix chip | lengkap: run `51001844474` hijau, 45 pemeriksaan 0 gagal |

## 6. Bug yang mungkin (belum terkonfirmasi)

- Ketukan pada elemen mana pun yang digambar ulang tepat setelah jari menekan berpotensi hilang
  dengan pola yang sama (chip filter sudah ditangani; tombol baris Stok, tombol folder, dan
  tombol keranjang belum diuji khusus dengan pola tekan-gambar-ulang-angkat). Isu #15.
- Kegagalan run `50989358474` (`#openAddBtn` tertutup) belum dipastikan apakah murni harness atau
  ada popover yang benar-benar menutupi tombol di WebView.
- Kalau kematian proses GMS masih terjadi pada run-run berikutnya, langkah berikutnya adalah
  mempertimbangkan citra emulator tanpa Google APIs untuk tahap skenario (isu #16).

## 7. Catatan rilis

Pesan gabung PR #12 membawa blok `Catatan rilis:` yang dibaca `scripts/generate-release-notes.sh`,
isinya:

- Daftar Stok punya tampilan folder per kategori: folder bisa dibuka-tutup satu per satu atau
  semua sekaligus, dan pilihan tampilan diingat.
- Kolom Modal dan Jual langsung kosong saat ditekan, jadi angka 0 tidak perlu dihapus manual dan
  angka yang sudah diketik tetap aman.
- Tab Stok tidak lagi terasa kehilangan barang, dan ketukan chip filter di tab Cari langsung aktif
  pada sentuhan pertama.

## 8. Yang perlu keputusan Aku Kamu

- PR [#14](https://github.com/IzkyIbn/Stoky/pull/14) (catatan status ini) menunggu penilaian akhir
  sebelum digabung ke `main`.
- Isu #15, #16, #17 boleh dikerjakan putaran berikutnya atau ditutup kalau memang tidak diprioritaskan.
