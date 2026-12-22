# Laporan Bug Hunt — Stoky

Dokumen ini merangkum hasil audit bug, perbaikan, dan pengoptimalan pada aplikasi stok HP (Stoky) di repo ini.

## 1. Ringkasan

- Audit menemukan **13 temuan**: 1 tinggi, 6 sedang, 6 rendah. Tidak ada temuan kritis.
- **13 temuan diperbaiki** dengan perubahan minimal (BUG-01 s.d. BUG-13), masing-masing punya uji regresi.
- BUG-13 semula ditahan; sekarang diperbaiki lewat satu sumber nomor versi `android/version.properties` (isu #17).
- Setelah perbaikan dan pengoptimalan: `npm test` hijau — **137 lulus / 0 gagal** (`tests/run-tests.js`), **26 lulus / 0 gagal** (`tests/sku-utils.test.js`), plus uji release-hardening dan permissions lulus.

## 2. Daftar bug dan status perbaikan

| ID | Tingkat | Temuan (ringkas) | Bukti | Status |
|----|---------|------------------|-------|--------|
| BUG-01 | tinggi | Tombol "Isi SKU Otomatis" memanggil `smartHealthFillSku()` yang belum ada | `www/js/12-smart-stock.js` (pemanggilan ada, fungsi tidak) | diperbaiki |
| BUG-02 | sedang | Impor CSV menerima stok/harga negatif dan menyimpannya | `www/js/08-csv-import.js` `numberCell()` tanpa batas bawah | diperbaiki |
| BUG-03 | sedang | `logs`/`recentQ` dari penyimpanan bisa bukan larik → aplikasi gagal terbuka | `www/js/09-init.js` | diperbaiki |
| BUG-04 | sedang | OCR nota dan analisis AI bisa berjalan bersamaan memakai data bersama | `www/js/06-receipt-ocr.js`, `www/js/07-ai.js` | diperbaiki |
| BUG-05 | sedang | Pesan 401 Worker mengarah ke menu "Pengaturan AI" yang tidak ada, dan tidak menjelaskan cara mencocokkan token | `worker.js`, `www/worker/worker.js` | diperbaiki |
| BUG-06 | sedang | Stok lama bertipe teks ("5") dihitung sebagai teks, bukan angka | data lama pada `K_ITEMS` | diperbaiki |
| BUG-07 | sedang | Filter/pencarian merek part tidak ikut menjangkau kolom merek part | `www/js/03-inventory.js` | diperbaiki |
| BUG-08 | rendah | Konfirmasi "Ekspor CSV Bersih" salah menghitung jumlah baris hasil | `www/js/12-smart-stock.js` | diperbaiki |
| BUG-09 | rendah | Uji keystore gagal di mesin tanpa JDK sehingga seluruh rangkaian uji ikut merah | `tests/release-hardening.test.js` | diperbaiki |
| BUG-10 | rendah | Field merek pada form barang tidak dirapikan spasi sehingga merek ".." kembar | `www/js/05-export-settings.js` | diperbaiki |
| BUG-11 | rendah | Pilihan pemisah kolom CSV tidak punya efek yang terlihat pengguna | `www/js/05-export-settings.js` | diperbaiki |
| BUG-12 | rendah | Field CSV berapit kutip yang diawali spasi terbaca sebagai kolom terpisah | `www/js/csv-utils.js` | diperbaiki |
| BUG-13 | rendah | `versionCode`/`versionName` di `android/app/build.gradle` selalu tertinggal dari nomor rilis | `android/version.properties` jadi satu sumber versi; workflow rilis menimpa berkas itu, bukan menyunting Gradle | diperbaiki |

### Catatan BUG-13

Sebelumnya workflow `Build Release APK` menyunting `versionCode`/`versionName` di dalam `android/app/build.gradle` dengan `sed`, sehingga ada dua tempat menulis versi dan angka di Gradle selalu tertinggal dari nomor rilis. Sekarang nomor versi hanya ada di `android/version.properties`: Gradle membacanya (dan gagal dengan pesan jelas kalau berkas itu hilang atau isinya tidak sah), sementara workflow rilis menuliskan nomor run ke berkas yang sama sebelum `assembleRelease`, lalu memeriksa versi di dalam APK seperti biasa. Tidak ada lagi angka versi di `build.gradle`.

## 3. Hasil pengujian setelah perbaikan

Perintah: `npm test` (menjalankan empat berkas uji berurutan).

- `tests/run-tests.js` — 137 lulus, 0 gagal
- `tests/sku-utils.test.js` — 26 lulus, 0 gagal
- `tests/release-hardening.test.js` — lulus (uji signing keystore dilewati bila JDK tidak ada; tetap wajib di CI)
- `tests/permissions.test.js` — lulus (manifest hanya meminta INTERNET)

Uji regresi baru ditambahkan untuk tiap perbaikan, termasuk penjaga agar `worker.js` di akar repo dan salinannya di `www/worker/worker.js` tidak pernah berbeda isi.

## 4. Pengoptimalan (dilakukan setelah semua perbaikan selesai)

1. `renderAll()` hanya menulis ulang kunci penyimpanan yang isinya benar-benar berubah, dan cache dianggap basi bila data dihapus dari tab lain.
2. Hasil pemetaan merek (`getItemBrands`/`getPartBrands`) disimpan per barang memakai `WeakMap` dengan tanda tangan isi, sehingga tidak menambah kolom ke data barang dan tetap ikut berubah saat nama/catatan/merek diedit.
3. Pola sorotan pencarian disusun sekali per kata kunci, bukan sekali per baris/kolom.

### Bukti sebelum/sesudah (`scripts/bench-render.js`, data contoh buatan sendiri)

| Skenario | Sebelum | Sesudah |
|----------|---------|---------|
| Penulisan penyimpanan saat 200x render tanpa perubahan data (2.000 barang) | 621 | 0 |
| Penulisan penyimpanan saat 100x render tanpa perubahan data (5.000 barang) | 324 | 0 |
| Render daftar penuh 2.000 barang (tercepat dari 9 ronde) | 22,49 ms | 18,60 ms |

Catatan: selisih waktu render untuk pencarian berkata kunci masih dalam kisaran derau antar-ronde, jadi yang bisa dipegang adalah hilangnya penulisan penyimpanan berulang dan perbaikan render daftar penuh di atas.

## 5. Verifikasi dan ketentuan

- Perubahan dikerjakan di branch kerja, bukan langsung di `main`.
- Tidak ada keystore baru; Secrets repo tidak diubah.
- Tidak ada rahasia/berkas kunci yang ikut ke repo.
- README dan dokumen di repo dipertahankan gaya penulisan biasa.

## 6. Status pengiriman

Pengiriman ke GitHub sudah dijalankan untuk putaran 2 (perbaikan "nyangkut" dan CI bertahap):

- Branch kerja `fix/tab-nyangkut-dan-ci-bertahap`, dibuat dari `main` `3ebdbeca`.
- Pull request [#9](https://github.com/IzkyIbn/Stoky/pull/9) — di-merge ke `main` pada 22 Desember 2026 (merge commit `daf714a`).
- Workflow `CI Bertahap` pada PR: run [`50959019830`](https://github.com/IzkyIbn/Stoky/actions/runs/50959019830) hijau; pada `main`: run [`50959512560`](https://github.com/IzkyIbn/Stoky/actions/runs/50959512560) hijau, termasuk tahap build Android.
- Rilis APK: run [`50959512528`](https://github.com/IzkyIbn/Stoky/actions/runs/50959512528) menghasilkan rilis [v1.6.22.1](https://github.com/IzkyIbn/Stoky/releases/tag/v1.6.22.1) dengan aset `StokHP-1.6.22.1.apk`.

Putaran 3 (sisa rujukan id usang dan konsistensi dokumen ini) dikerjakan di branch `chore/rapikan-rujukan-id` dengan pull request [#10](https://github.com/IzkyIbn/Stoky/pull/10). Riwayat commit, hasil CI, dan keputusan merge-nya ada pada tautan PR tersebut, dan ringkasannya dicatat di §8.

## 7. Putaran 2 — keluhan "nyangkut" dari pemakaian di HP (22 Desember 2026)

Keluhan Aku Kamu: aplikasi terasa "nyangkut" pada pemakaian di HP, dengan tangkapan layar halaman Pengaturan, halaman **Cari sparepart**, dan satu contoh tampilan CI bertahap. Audit dilakukan pada salinan repo ini (viewport HP 393x873, DPR 2.75, 75 barang contoh) dengan membandingkan kode, perilaku, dan tangkapan layar.

| Temuan | Tingkat | Status |
| --- | --- | --- |
| BUG-14: pil indikator tab bisa menggantung di antara dua tab bila jari menyentuh lagi di tengah animasi keluar | Tinggi | Diperbaiki |
| BUG-15: tab Stok tampak "kehilangan barang" karena penyaring halaman Cari masih aktif tanpa penjelasan | Tinggi | Diperbaiki |
| BUG-16: tidak ada pemeriksaan kontrak id antara skrip dan `www/index.html`, sehingga id yang diganti bisa lolos ke APK | Sedang | Diperbaiki (penjaga CI) |
| BUG-17: uji browser lama menyentuh `#brandLogoBtn` yang sudah tidak ada di `www/index.html` | Sedang | Diperbaiki (putaran 3) |
| BUG-18: nama repo pada catatan rilis dan dokumen masih tertulis `Stokynew` | Rendah | Diperbaiki |
| BUG-19: seluruh pemeriksaan menumpuk di satu pekerjaan CI, sehingga umpan balik lambat dan build berat ikut jalan untuk perubahan kecil | Sedang | Diperbaiki (CI bertahap) |

### Catatan BUG-14 dan BUG-15

- **BUG-15** bukan kerusakan data: daftar stok memang tersaring oleh kata kunci/chip yang berasal dari halaman Cari. Yang salah adalah tidak ada penjelasan di layar, sehingga 1 baris dari 75 terlihat seperti barang hilang. Perbaikannya membuat sebabnya terlihat (nota filter + tombol **Tampilkan semua**) dan menyorot baris yang dituju, bukan mengubah perilaku penyaring.
- **BUG-14** hanya muncul pada sentuhan sungguhan (tidak pada tetikus): sentuhan susulan di tengah animasi keluar menutup animasi tanpa mengembalikan pil ke tab aktif. Perbaikan menyinkronkan pil ke tab aktif setiap animasi dibatalkan atau ditutup, dan pembatalan klik hanya berlaku untuk geseran yang benar-benar berpindah tab.

### Catatan BUG-17

`tests/e2e/all_buttons.py` menunjuk `#brandLogoBtn`, sedangkan `www/index.html` sekarang memakai `#settingsEditLogoBtn`. Kondisi ini sama pada commit `main` sebelum perbaikan (diperiksa ulang pada salinan bersih), jadi bukan akibat perubahan putaran 2. Putaran 3 memperbaiki seluruh rujukan yang sudah mati dan menambah penjaga otomatis supaya tidak terulang (lihat §8). `tests/e2e/backup_restore.py` masih mencatat satu kegagalan pra-eksisting karena plugin `CsvExport` tidak ada di peramban biasa.

### Perbaikan dan bukti

- Berkas: `www/index.html`, `www/css/styles.css`, `www/js/03-inventory.js`, `www/js/04-cart.js`, `www/js/05-export-settings.js`, `www/js/13-swipe-tabs.js`.
- Uji baru: `tests/swipe-tabs.test.js` (4 tes: pembatalan klik hanya saat geseran berpindah tab, geseran yang batal tidak menelan klik berikutnya, klik navigasi bawah selalu diteruskan, pil tidak menggantung saat disentuh ulang di tengah animasi) dan satu tes alur nota filter di `tests/run-tests.js`.
- Uji browser baru `tests/e2e/tab_nyangkut.py`: 16 pemeriksaan lulus di Chromium headless (viewport HP), termasuk nota filter, tombol **Tampilkan semua**, sorotan baris, pil kembali ke tab aktif, ketukan navigasi bawah, dan tidak ada galat JavaScript.
- `npm test`: 239 lulus, 0 gagal (148 aplikasi, 31 SKU, 26 Worker multi-kunci, 34 geser tab), ditambah rangkaian pemeriksaan release dan izin Android.

### Pemeriksaan baru yang murah

- `scripts/check-dom-contract.py` memastikan semua id yang dipakai skrip benar-benar ada di `www/index.html` (155 id pada putaran ini). Pemeriksaan ini menjadi tahap pertama CI supaya kesalahan seperti BUG-17 tertangkap lebih awal. Sejak putaran 3, pemeriksaan yang sama juga menelusuri rujukan id di `tests/e2e/*.py` dan menolak lima nama id lama yang sudah dihentikan.
- `.github/workflows/ci-stages.yml` membagi pemeriksaan menjadi tahap berurutan dan paralel; lihat `docs/panduan-teknis.md`.

## 8. Putaran 3 — membereskan sisa rujukan id usang (22 Desember 2026)

Putaran ini menutup sisa yang dilaporkan pada §7 tanpa mengubah perilaku aplikasi.

| Temuan | Tingkat | Status |
| --- | --- | --- |
| BUG-17 (lanjutan): empat rujukan id mati di uji browser: `#brandLogoBtn`, `#editStoreBtn`, `#themeBtn`/`#themeMenu`, `#dashExportBtn` | Sedang | Diperbaiki |
| Penjaga id belum memeriksa berkas uji browser, sehingga rujukan mati seperti BUG-17 tidak tertangkap CI | Sedang | Diperbaiki |
| BUG-18 (lanjutan): tautan/status pengiriman di dokumen repo masih menyebut pengiriman belum dijalankan | Rendah | Diperbaiki |

### Yang diubah

- `tests/e2e/all_buttons.py`: tombol logo dan nama toko kini diambil dari `#settingsEditLogoBtn` dan `#settingsEditStoreBtn`; pemeriksaan tema mengikuti pilihan langsung (radiogroup `#themeSystemBtn`, `#themeLightBtn`, `#themeDarkBtn`) termasuk `aria-checked`; baris pemeriksaan pintu ekspor dari Dashboard diganti catatan karena pintu ekspor sekarang ada di tab Stok (`#openExportBtn`, sudah diuji di bagian Stok).
- `scripts/check-dom-contract.py`: menelusuri rujukan id di `tests/e2e/*.py` (melewati id hasil rakitan templat dan rujukan kelas) dan menolak nama id lama `brandLogoBtn`, `editStoreBtn`, `themeBtn`, `themeMenu`, `dashExportBtn` di `www/` maupun `tests/e2e/`.
- `docs/laporan-bug-hunt.md` dan `RELEASE-NOTES.md`: status pengiriman dan catatan rujukan id disesuaikan dengan keadaan setelah putaran 2.

### Bukti

- `tests/e2e/all_buttons.py`: **79 lulus, 0 gagal** pada lebar 1280 dan 393 (sebelumnya berhenti di `#brandLogoBtn`).
- `tests/e2e/tab_nyangkut.py` (16) dan `tests/e2e/search_cost.py` tetap lulus.
- `scripts/check-dom-contract.py`: 155 id skrip lulus, 0 rujukan id mati di `tests/e2e`, 5 nama id lama bersih.
- Uji negatif: menambahkan kembali salah satu id lama atau id mati ke berkas uji browser membuat pemeriksaan ini gagal (kode keluar 1).

### Pengiriman putaran 3

- Branch: `chore/rapikan-rujukan-id` dari `main` `daf714a`; pull request [#10](https://github.com/IzkyIbn/Stoky/pull/10) berisi commit, catatan uji, dan hasil `CI Bertahap`.
- Merge ke `main` menunggu lampu hijau pemilik repo. Setiap push ke `main` memicu `Build Release APK`, jadi merge putaran ini akan menerbitkan rilis tersendiri walau isi aplikasinya sama dengan v1.6.22.1.
- `paths-ignore` pada `Build Release APK` sempat diusulkan di sini dan belum diputuskan; putaran berikutnya menjalankannya (isu #18, PR [#19](https://github.com/IzkyIbn/Stoky/pull/19)) sehingga perubahan dokumen/status/uji tidak lagi menerbitkan APK baru.
