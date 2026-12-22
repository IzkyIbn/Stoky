# Putaran 9 · Warna aksi folder, kolom Modal/Jual, dan tombol saran yang nyangkut

Tanggal: 2026-12-22 (WITA). Basis: `main` setelah rilis v1.6.31.2.

## Keadaan pekerjaan
- Alur dipakai: **Tahap 0 Bug Hunter awal (sisir semua sistem)** → Research → Task/Planner → Engineering → Designer → Bug Hunter (putaran ketiga) → Finishing. Boss belum menyatakan final, jadi cabang ini belum masuk `main`.
- Yang selesai putaran ini: perbaikan satu bug ketukan yang terbukti, penerapan warna yang diminta Aku Kamu, dan penambahan tabung uji (harness) supaya kedua hal itu tidak mudah rusak lagi.

## Bug diperbaiki (terbukti)
- **BUG-13 · tombol saran restock nyangkut.** Tombol "Simpan" dan "Hapus" pada kartu saran di tab **Saran** memakai `onclick` langsung. Saat daftar saran digambar ulang di antara *tekan* dan *angkat* (persis yang terjadi di WebView Android), tombol lama sudah dilepas dari dokumen sehingga `click` tidak pernah lahir: ketukan tampak "nyangkut" tanpa tanggapan.
  - Perbaikan: kedua tombol dialihkan ke jalur ketukan yang menandai ketukan sudah ditangani (`pasangAksiKetuk` + `tandaiKetukan`/`sudahDitanganiKetukan`), sama seperti tombol lain yang sudah tahan gambar-ulang.
  - Bukti: `tests/e2e/sisir_semua_fitur.py` — 27/27 titik uji tahan gambar-ulang, **0 cacat ketukan**; penjaga baru di `tests/ui-guards.test.js` memastikan kedua tombol tidak kembali ke `onclick` polos.

## Perubahan tampilan diminta (bukan bug)
- Tombol **"Tutup semua" = MERAH**, **"Buka semua" = HIJAU** pada daftar folder Stok; kolom/angka **Modal = HIJAU**, **Jual = MERAH** (daftar tabel, kartu folder, hasil cari, isian formulir, dan ringkasan keranjang).
- Catatan untuk cepat dikoreksi: pasangan ini terbalik dari kebiasaan umum (di banyak aplikasi kasir "Jual" justru hijau). Diterapkan persis sesuai permintaan; kalau mau ditukar, cukup ubah dua kelas di `www/css/styles.css`.
- Kontras teks di atas warna itu diperiksa terprogram: semua pasangan lolos WCAG AA (terendah 5.15:1). Diukur juga di peramban sungguhan dan skenario emulator Android.

## Kemungkinan bug / belum terbukti (belum diubah kodenya)
- Chip filter kategori dan merek sempat dicurigai nyangkut. Setelah diuji dengan satu saringan aktif, keempat chip ("Semua" kategori, kategori tertentu, "Semua" merek, merek tertentu) **berfungsi** baik lewat ketukan nyata maupun lewat pola tekan-gambar-ulang-angkat. Kecurigaan itu ternyata cacat metode uji, bukan cacat aplikasi; tabung ujinya sudah diperbaiki (saringan dipasang dulu sebelum chip diuji).

## Titik penting lain
- `artifacts/` dimasukkan ke `.gitignore` supaya berkas hasil uji tangkapan layar tidak ikut ter-commit.
- Skenario emulator (`tests/e2e/android_webview_smoke.py`) kini juga mengukur warna tombol folder dan kolom Modal/Jual di WebView Android, termasuk kontras tema gelap, agar regresi seperti bug kontras sebelumnya tertangkap di perangkat nyata.
- Sisa risiko: tabung uji browser di CI masih bersifat laporan (tidak memblokir); yang memblokir adalah uji unit (`npm test`) dan skenario emulator.
