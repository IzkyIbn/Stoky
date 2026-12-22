# Putaran 8 — semua temuan lama ditutup, tab emulator diperkuat

**Status: tuntas, tidak ada Issue atau PR yang menggantung.** Putaran 8 mengerjakan empat Issue terbuka sisa putaran 6–7 (#15, #16, #17, #18). Tiap Issue dikerjakan lewat satu PR yang menautkan Issue-nya, digabung hanya setelah CI cabang hijau, lalu ditutup dengan komentar penutup yang menyebut PR dan commit penyelesaiannya. `main` kini `d388f0a0e254076571a71fef16066e21235e97ef`.

| Issue | Isi pekerjaan | PR | Bukti CI |
| --- | --- | --- | --- |
| **#15** | Ketukan tertelan pada elemen yang digambar ulang saat jari menekan (tombol baris Stok, tombol folder, keranjang, Kelola Stok) | #20 `fix/ketukan-digambar-ulang` | CI Bertahap `51011225251` · Uji Emulator `51011225310` (enam job hijau) |
| **#18** | Rilis APK tidak lagi terbit untuk perubahan dokumen/status/uji (`paths-ignore`) | #19 | Rilis hanya terbit saat berkas aplikasi/workflow inti berubah; dibuktikan pada PR #23 (dokumen saja, tanpa run rilis baru) |
| **#17** | Satu sumber nomor versi (`android/version.properties` + Gradle gagal keras kalau hilang) dan audit tombol `backup_restore.py` | #21 | CI Bertahap `51012889670` · Uji Emulator `51012889637` |
| **#16** | Tahap emulator merah karena jembatan DevTools belum siap, soket putus, dan unduhan Gradle dijawab 429 | #22 `fix/emulator-jembatan-bertahap` | Run `51015522409`, `51017010906`, dan `51018588302` tiga-tiganya hijau (45 pemeriksaan, 0 gagal, 0 catatan di Tahap 4) |

## Apa yang berubah di tab emulator (#16)

Tahap 4 dulu menjalankan satu baris `script:` raksasa. Sekarang satu baris itu hanya memanggil dua skrip yang bisa dibaca dan dijalankan dari lokal:

- `scripts/emulator-bridge.sh` — tunggu `sys.boot_completed=1`, nonaktifkan GMS, pasang APK, jalankan aplikasi, tunggu soket `webview_devtools_remote_<PID>` benar-benar muncul di `/proc/net/unix`, arahkan `adb forward` ke PID itu, tunggu daftar target `/json/list` terbaca. Maksimal tiga percobaan, dan penyebab kegagalan ditulis ke `artifacts/emulator/diagnostik-jembatan.txt`. Ada mode `--hanya-jembatan` dan `--mulai-ulang-app`.
- `scripts/jalankan-uji-emulator.sh` — jalankan jembatan, jalankan skenario, ulangi **sekali** hanya kalau berhenti karena galat transport, lalu kumpulkan `screencap`, `logcat`, dan `dumpsys`.
- `tests/e2e/cdp_ws.py` — menjalankan perintah di `STOKY_CDP_REFRESH` sebelum setiap percobaan sambung ulang, mencatatnya, dan menghitungnya sebagai `penyegaran_jembatan` di bukti. Jadi aplikasi yang dijalankan ulang dan berganti PID tidak langsung memerahkan tahap.
- Ketiga workflow yang memanggil `gradlew` (`android-emulator.yml`, `ci-stages.yml`, `build-apk.yml`) kini memakai `-Dorg.gradle.internal.repository.max.retries=5 -Dorg.gradle.internal.repository.initial.backoff=1000`, karena Maven Central pernah menjawab 429 "Too Many Requests" di Tahap 3 run `51014612942` dan Gradle sendiri tidak mengulang unduhan.

## Sisa bug, kemungkinan bug, dan hal penting

- **Tidak ada bug pemakaian yang terbuka.** Semua Issue lama sudah ditutup dengan bukti.
- **Kemungkinan bug yang belum terbukti** (tidak ada kode yang diubah untuk ini, sesuai aturan "jangan ubah kode tanpa bukti"): ketukan yang mendarat di koordinat basi masih mungkin terjadi pada elemen baru yang digambar ulang di luar jalur yang sekarang dijaga (`pasangAksiKetuk` sudah dipakai chip filter, tombol baris Stok, folder, dan keranjang). Kalau muncul lagi, jalur perbaikannya sama: pakai `pasangAksiKetuk`, bukan `addEventListener('click')`.
- **Ketergantungan luar:** unduhan Maven Central dan citra sistem emulator. Maven sudah diulang lima kali; citra emulator diatur `reactivecircus/android-emulator-runner@v2.38.0` dengan cache bawaan.
- **Nomor versi:** rilis otomatis memakai `1.6.<RUN_NUMBER>.<RUN_ATTEMPT>` dan `versionCode = 100005 + RUN_NUMBER` dari `android/version.properties`; tidak ada lagi dua angka yang bisa berbeda.
- **Batas repo:** semua pekerjaan hanya di `IzkyIbn/Stoky`. `IzkyIbn/Stoky-rust` tidak disentuh (tangkapan layar CI di tugas awal hanya contoh tampilan tahapan).
- **Rilis terbaru:** `v1.6.27.1` dan rilis-rilis otomatis sesudahnya dari run `main`; catatan rilis dijaga tetap ringkas dan hanya berisi perubahan nyata.
