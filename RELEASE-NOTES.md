# Stoky 1.6 — Saran Sparepart profesional

- Android package: `com.stoky.kyy`
- Launcher label: `Stoky`
- Version: `1.6` (`versionCode` 7)
- APK: debug-signed untuk instalasi/pengujian pribadi, bukan tanda tangan Play Store.

## Perubahan

- Merek/nama HP, seri/keluarga, model perangkat, komponen dan kode model baterai dipisahkan dalam field yang mudah dibaca.
- Baterai spesifik A15 EB-BA156ABY, A16 EB-BA166ABY, OPPO A18 BLPA21 dan Redmi Note 10 BN59; A16 menampilkan peringatan perbedaan suffix pada sebagian katalog.
- Urutan kandidat menggunakan sinyal SKU stok lokal yang cocok dan berada di bawah ambang, kemudian jumlah sumber langsung untuk kode/model. Tidak menggunakan atau merekayasa angka penjualan.
- Rekomendasi tetap perlu verifikasi model/label fisik. A18K tidak dianggap resmi atau universal.
- LCD, baterai, dan komponen lain dikelompokkan terpisah. Penyimpanan kandidat memerlukan konfirmasi dan hanya mengubah daftar pengingat lokal.
- Mengikuti tema otomatis/manual aplikasi dan layout responsif.

## Verifikasi

- `npm test`: 104 lulus, 0 gagal.
- Browser smoke test: identitas kartu/kode baterai, sinyal stok, konfirmasi simpan/hapus, tidak ada perubahan qty, tema terang/gelap, portrait/narrow/landscape, tanpa error JS atau overflow horizontal.
- APK debug dibangun dan diverifikasi: package `com.stoky.kyy`, label `Stoky`, version `1.6` / code `7`, signature valid.
- Instalasi fisik pada Xiaomi belum dilakukan.
- **Penting saat mengganti v1.5:** sertifikat debug APK v1.6 berbeda dari v1.5, jadi Android tidak dapat memasangnya sebagai pembaruan langsung. Ekspor backup JSON terlebih dahulu, uninstall versi lama, instal APK v1.6, lalu impor backup. Log aktivitas tidak ikut backup JSON (ambang global ikut sejak perbaikan backup).

Lihat `docs-saran-sparepart.md` untuk sumber, tanggal tinjau 21 Desember 2026 dan batas metodologi.

## Perbaikan Backup/Restore JSON (v1.6)

- Backup JSON di APK kini memakai Storage Access Framework (`CsvExportPlugin` menerima `mimeType` JSON). Sebelumnya memakai unduhan `<a download>` yang tidak bekerja di WebView Android, tetapi tetap mencatat "Backup JSON" ke log.
- Backup menyertakan ambang stok global (`stockSettings`) dan metadata (`schema` 2, jumlah barang); nama berkas memuat tanggal.
- Restore divalidasi dan dibersihkan, meminta konfirmasi sebelum mengganti stok, menolak berkas tanpa barang valid, mengosongkan keranjang, dan memulihkan nama toko serta ambang global.
- Label Restore JSON dapat dioperasikan dengan keyboard (Enter/Spasi).
- Tes: `npm test` 109 lulus. Uji browser (Chromium) menjalankan 24 skenario backup/restore dan 79 (desktop) / 78 (HP) pemeriksaan fungsi tombol, semuanya lulus (`tests/e2e/`).
- Belum diuji: build APK dan penyimpanan nyata di perangkat Android (tidak ada compiler Java/Android SDK di lingkungan ini).

## Pencarian: harga modal + optimasi (v1.6.1)

- Kartu **Hasil Pencarian** kini menampilkan *Harga modal* dan *Harga jual* berdampingan. Saran pencarian Inventaris menampilkan "Modal Rp …". Di Kasir, modal hanya tampil pada mode **Masuk/Restock**; pada mode **Keluar/Jual** tidak ditampilkan agar tidak terlihat pelanggan.
- Pencarian di-*debounce* 110 ms: render penuh (KPI, tabel, kartu) sekali per jeda mengetik, bukan tiap huruf. Kartu hasil dibatasi 80 teratas (teks jumlah tetap menyebut total hasil).
- Berkas: salinan `android/app/src/main/assets/public` dihapus dan di-`.gitignore` (dibuat ulang oleh `cap sync`); PNG pratinjau dikompres ke palet 256 warna (~1,1 MB → ~0,4 MB).
- Tes: `npm test` 109 lulus; e2e browser `search_cost.py` 9 lulus, `backup_restore.py` 24, `all_buttons.py` 79 (desktop) / 78 (HP).
