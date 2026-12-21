# Membuat APK StokHP (tanpa Android Studio)

1. Buat akun di github.com, lalu buat repositori baru (private boleh).
2. Unggah SELURUH isi folder ini ke repositori, termasuk folder tersembunyi `.github` dan folder `android-native` (kode plugin/ikon Android).
   - Termudah: pakai GitHub Desktop (File > Add local repository > Publish).
   - Lewat web, unggah seluruh isi proyek termasuk `www`, `android-native` (beserta `res/`), `worker.js`, `package.json`, `capacitor.config.json`, `.gitignore`, dan `.github/workflows/build-apk.yml`.
3. Pastikan semua berkas proyek diunggah, khususnya `android-native/CsvExportPlugin.java`, `android-native/MlOcrPlugin.java`, `android-native/MainActivity.java`, dan seluruh folder `android-native/res/`. Jangan hanya mengunggah `MainActivity.java`.
4. Buka tab **Actions**. Build berjalan otomatis setelah push. Untuk menjalankan ulang: pilih **Build APK** > **Run workflow**; pilih bump `patch`, biarkan `custom_version` kosong agar versi/tag berikutnya dibuat otomatis.
5. Setelah centang hijau, buka prosesnya, turun ke **Artifacts**, unduh artefak versi rilis, ekstrak zip-nya: isinya APK.
6. Kirim ke HP, buka, izinkan "pasang dari sumber tidak dikenal", lalu pasang.

Catatan: ini APK debug (cukup untuk dipakai sendiri); untuk Play Store perlu APK/AAB bertanda tangan. Build terbaru memakai versionCode 7 / versionName 1.6. Karena package ID Stoky berbeda dari aplikasi stok lama, Android memasangnya sebagai aplikasi terpisah dan data tidak pindah otomatis. Ekspor backup JSON dari aplikasi lama, pasang Stoky, impor backup, lalu cek jumlah dan nama barang sebelum menghapus aplikasi lama. Uninstall menghapus data lokal aplikasi yang dihapus.
Identitas Android saat ini: label aplikasi **Stoky**, `appId`/namespace `com.stoky.kyy`. Nama toko di dalam UI tetap **Toko Sparepart**. Package ID ini berbeda dari versi sebelumnya, sehingga Android akan memasang Stoky sebagai aplikasi baru, bukan upgrade. Sebelum memasang, buka aplikasi lama dan ekspor backup JSON ke tempat aman. Setelah memasang Stoky, gunakan menu impor backup JSON. Jangan uninstall aplikasi lama sampai data Stoky baru sudah dicek. Backup JSON menyertakan daftar barang (termasuk ambang per barang), nama toko, dan pengaturan ambang global; log aktivitas tidak ikut dipindahkan otomatis. Simpan aplikasi lama jika perlu mempertahankan riwayat log aktivitas.

## Home, Log, OCR lokal, dan ikon launcher

Home hanya berisi ringkasan stok; riwayat aktivitas lengkap berada di tab **Log**, tanpa panel duplikat di Home. Tidak ada perubahan autentikasi.

Mode **Baca Nota (OCR)** memproses foto di perangkat. Ia mencoba dua versi gambar (grayscale/kontras dan hitam-putih Otsu), membandingkan jumlah barang, harga, subtotal, qty, serta Total nota, lalu memilih parse dengan skor struktur tertinggi. Hasil tetap dapat diedit dan baris yang belum terverifikasi/bermasalah tetap perlu dicek sebelum disimpan. Skor bukan jaminan akurasi. APK menggunakan Google ML Kit bawaan; browser memuat mesin Tesseract dari CDN, tetapi gambar tidak dikirim ke layanan OCR. Tombol **Baca Nota dengan AI** adalah fitur terpisah, mengirim foto ke Worker/Gemini dan membutuhkan internet.

Ikon launcher berwarna, round, monochrome Android 13+ serta PNG fallback semua disertakan. Perhatian: Capacitor membuat `drawable-v24/ic_launcher_foreground.xml` bawaan yang berisi maskot Android, dan Android 7+ memilih versi ber-kualifikasi itu, bukan vector ikon biasa. Paket ini sekarang menimpanya dengan ikon launcher kustom setelah `cap sync`, lalu workflow memeriksa foreground efektif yang benar-benar terkandung di APK. Ikon launcher Android adalah aset terpisah dari logo toko yang bisa diubah dari header aplikasi; keduanya tidak otomatis disinkronkan. Manifest menunjuk ikon adaptive/round dan label launcher **Stoky**.

## OCR di APK
APK memakai Google ML Kit (plugin Java di `android-native/`), model OCR ikut terpasang sehingga tidak perlu internet.
Di browser biasa aplikasi tetap memakai Tesseract.js. Status OCR menampilkan "OCR bawaan Android (ML Kit)" bila aktif.

## Membaca nota: satu tombol, tanpa pengaturan
Tekan **✧ Baca Nota dengan AI**. Alamat Worker AI sudah dipasang tetap di `www/js/01-config.js` (`AI_ENDPOINT`), jadi tidak ada lagi menu "Pengaturan AI", URL, atau token yang perlu diisi. Alurnya:
1. **Memperjelas foto otomatis** (`06c-image-enhance.js`): ketajaman tepi diukur; foto kecil/buram diperbesar, kontrasnya diregangkan, lalu ditajamkan (unsharp mask) dengan kekuatan sesuai tingkat buram (tajam / agak lembut / buram). Hanya operasi deterministik: foto **tidak** digambar ulang oleh AI generatif, karena itu bisa mengarang huruf yang tidak ada di nota. Bila hasil baca dari foto yang dipertajam kosong, foto asli dicoba sekali lagi.
2. **AI membaca nota** (Gemini lewat Worker): nama, qty, harga; angka diperiksa terhadap "Total" yang tercetak.
3. **Memeriksa merek & tipe HP** (`06d-model-verify.js` + aksi `verify` di Worker v8): setiap tipe (A60, Y35, Spark Go 2024, ...) ditanyakan ke Gemini dengan Google Search: benar-benar ada atau tidak. Hasilnya:
   - **ada**: tidak ada perubahan.
   - **tidak ada + usulan hampir sama** (beda paling banyak 1 karakter, mis. `Y2O` -> `Y20`): dikoreksi otomatis dan dicatat di alasan baris.
   - **tidak ada + usulan jauh / tanpa usulan**: tidak diubah, baris **kuning** dengan alasan tertulis di bawah nama ("tipe HP tidak ditemukan: ...").
   - **ragu** (kode pabrik/tipe langka): tidak ditandai, supaya tidak memenuhi layar dengan peringatan palsu.
   - Salah-eja **merek** yang jelas (`OPPQ`, `VLVO`, `REALMF`) dibetulkan lokal, tanpa AI.
4. **Pratinjau**: baris kuning = perlu dicek dengan foto; tombol Impor seperti biasa.

Cadangan: bila internet/Worker tidak terjangkau, OCR di perangkat (ML Kit di APK, Tesseract di browser) dijalankan otomatis. Tombol OCR manual dan "Buat Pratinjau" tetap ada.

Pemeriksaan yang sama berlaku untuk semua jalur:
- Dua model nota dikenali: tabel "Daftar Item" dan daftar "1. nama x1 Rp harga". Pada model daftar, angka Rp adalah **subtotal baris** (x3 Rp 12.000 = 3 pcs, @ Rp 4.000).
- Setiap nota diperiksa sendiri terhadap "Total" dan "Total Kuantitas" yang tercetak. Bila tidak cocok, status menampilkan **PERIKSA** beserta selisihnya. Satu nota yang terbagi di beberapa foto dijumlahkan sampai foto yang memuat Total.
- Setelah kamu mengimpor dan memperbaiki nama sekali, nota berikutnya dari pemasok yang sama otomatis disamakan dengan nama di stok (hanya bila mutu sama, mis. BLACK MEETOO vs ORI SUPER tidak pernah dicampur).

### Batasan yang perlu diketahui
- Penajaman **tidak bisa memulihkan detail yang memang tidak ada** (screenshot ~500 px dengan teks ~6 px tetap bisa salah baca). Karena itu ada langkah 3: tipe yang tidak ada di dunia nyata ketahuan, tetapi tipe yang salah-baca menjadi tipe lain yang **kebetulan juga ada** (mis. `A51` terbaca `A52`) tidak bisa ketahuan oleh pemeriksaan ini. Angka dijaga oleh pemeriksaan Total; **nama tetap perlu dicocokkan dengan foto** pada baris kuning.
- "Ada" berarti Gemini menemukan tipe itu (dengan pencarian bila tersedia). Tipe yang sangat baru/langka bisa dijawab "tidak ditemukan" padahal ada; itu hanya menandai kuning (kecuali usulan beda 1 karakter), tidak pernah menghapus baris.
- Bila alat Google Search ditolak atau kuotanya habis, pemeriksaan berjalan dengan pengetahuan model saja dan status menyebut "tanpa pencarian web".
- Satu analisis memeriksa maksimal 300 tipe unik (5 permintaan x 60).

## AI online (Cloudflare Worker v8 + Gemini)
Paket ini menyertakan Worker **v8** di `worker.js` dan `www/worker/worker.js`; keduanya identik. Untuk mengaktifkan pembacaan nota dan verifikasi merek/tipe HP:
1. Di Cloudflare Dashboard, buka Worker yang alamatnya dikonfigurasi sebagai `AI_ENDPOINT` di `www/js/01-config.js`, lalu ganti kodenya dengan salah satu salinan `worker.js` dari paket ini dan pilih **Deploy**.
2. Pastikan Secret `GEMINI_API_KEY` tersedia di Worker. Binding `AI` bersifat opsional sebagai cadangan. Setelah deploy, tes alamat Worker di browser; respons GET harus menyebut `"version":"8"` dan fitur `read` serta `verify`.
3. `APP_TOKEN` opsional. Jangan mengaktifkannya kecuali nilai yang sama juga dikonfigurasi sebagai `AI_APP_TOKEN` di frontend dan aplikasi dibangun ulang.

Pengaturan opsional Worker: `GEMINI_MODEL` (memaksa model tertentu; kosongkan agar dipilih otomatis), `AI_MODEL` (model Llama cadangan).
Kunci gratis: https://aistudio.google.com/ (Get API key). Pada paket gratis Google, isi permintaan boleh dipakai Google untuk memperbaiki produknya; jangan kirim nota yang rahasia.

Catatan teknis:
- Nama model Gemini sering berganti. Worker mengambil daftar model dari Google, memilih Flash (lalu Flash-Lite), dan otomatis lanjut ke model berikutnya bila satu model tidak ada atau kuotanya habis.
- Pembacaan foto: satu foto per permintaan. Pemeriksaan tipe: `POST {action:"verify", units:[{n, brands, text}]}`, maksimal 80 tipe per permintaan; balasan `{ok, grounded, results:[{n, verdict:"ok"|"no"|"unsure", fix}]}`.
- Cadangan: bila `GEMINI_API_KEY` tidak diisi atau Gemini gagal membaca foto, Worker memakai Workers AI (Llama 3.2 Vision) **jika** binding `AI` dipasang. Llama hanya mengoreksi angka dari hasil OCR, bukan membaca nama, sehingga barisnya ditandai kuning. Pemeriksaan tipe butuh Gemini.
- Worker selalu membalas JSON valid, termasuk saat error. Baris balasan AI yang rusak dibuang dan dilaporkan, tidak pernah ditebak.

## Pengujian
`npm test` (atau `node tests/run-tests.js`) menjalankan 104 uji: parser OCR terhadap 5 foto contoh; Worker dengan Llama tiruan; Worker dengan Gemini tiruan (bentuk permintaan, model 404, kunci salah, kuota habis, server sibuk, baris rusak, token); **aksi verify** (Google Search terpasang, alat ditolak/kuota -> diulang tanpa alat, balasan sampah/bertentangan, masukan tidak valid); analisis hasil AI; **penajaman foto** (ketajaman, kontras, skala, masukan buruk); **verifikasi merek/tipe** (termasuk 31 nama nyata dari fixture agar tidak ada salah-koreksi); **alur tombol AI** dengan DOM, kanvas, dan fetch tiruan (alamat tetap, foto hasil penajaman yang terkirim, Worker lama v7, cadangan OCR saat offline, klik ganda, pemecahan paket 60 tipe); dan pemuatan seluruh skrip aplikasi.
Fixture `tests/fixtures/ai-*.txt` adalah balasan AI yang **disimulasikan** dari pembacaan foto contoh, dan Gemini/Google Search ditiru; uji ini membuktikan alur dan logika, bukan akurasi model Gemini yang sebenarnya, kualitas penajaman pada foto kamera nyata, atau jawaban pencarian nyata. Akurasi nyata hanya bisa dinilai dengan mencoba foto Anda sendiri setelah Worker v8 terpasang.

## Tema otomatis dan logo toko

Tema awal **Otomatis** mengikuti mode terang/gelap perangkat dan langsung berubah saat pengaturan sistem berubah. Dari tombol tema di header, pilih **Otomatis**, **Terang**, atau **Gelap**; hanya pilihan manual yang disimpan. Preferensi tema lama dari versi sebelumnya dibersihkan saat pembaruan agar tidak mengunci tampilan ke mode lama. Warna status bar dan navigation bar pada APK Android juga diselaraskan dengan tema aktif.

Logo toko di header bisa diketuk untuk membuka editor. Pilih PNG/JPG/WebP hingga 5 MB; file divalidasi, dipotong ke tengah agar persegi, dikecilkan menjadi 512×512, lalu dipratinjau sebelum disimpan lokal. Tombol **Kembalikan logo bawaan** menghapus logo kustom setelah disimpan. Logo ini khusus untuk header aplikasi dan tidak mengubah ikon launcher Android. Penyimpanan logo ada di perangkat/browser itu saja, tidak ikut backup JSON.

## Redesign UI (Nexus Stock)

Antarmuka memakai layout responsif untuk HP/desktop dan landscape, tema **Otomatis** (mengikuti pengaturan terang/gelap sistem dan merespons perubahan langsung) dengan opsi manual **Terang**/**Gelap**, navigasi bawah di layar kecil, dan sidebar di layar lebar. Pada tab Stok, aksi Export CSV, Backup JSON, Restore JSON, Label/Barcode, Reset, dan Kosongkan memakai tombol konsisten; pada layar sempit tombol tersusun dalam dua kolom dan teks tidak terbelah. Perubahan ini hanya merapikan tampilan Restore JSON, tidak mengubah proses pemulihan berkas. Tab dipisah menjadi **Dashboard**, **Pencarian**, **Stok**, **Kasir**, dan **Log**. Analitik ditempatkan di Dashboard: kesehatan stok, prioritas restock, estimasi modal agar stok melewati batas minimum, modal/margin per kategori, dan ringkasan stok tanpa log duplikat. Semua hitungan memakai stok, ambang per barang, harga modal/jual, dan log yang tersimpan; aplikasi tidak mengarang tren permintaan atau ramalan penjualan. Pencarian/filter, pengelolaan stok, kasir/restock, audit log, ekspor/impor CSV/JSON, label, dan impor nota tetap memakai penyimpanan lokal serta alur yang ada. Logo toko tampil di samping nama toko pada header. Ketuk logonya untuk memilih PNG/JPG/WebP (maksimal 5 MB), melihat pratinjau, dan menyimpan logo lokal; gambar otomatis di-crop persegi 512×512 agar pas. Logo dapat dikembalikan ke bawaan dan tidak mengubah favicon maupun ikon launcher Android. Fitur CSV memakai template dengan header import yang selaras, parser yang mendukung koma/titik koma, tanda kutip dan baris baru, serta nama file export yang dapat ditentukan dan disanitasi. Di APK Android, ekspor CSV/template membuka pemilih lokasi Android dan menulis UTF-8 tanpa izin penyimpanan luas. Build APK tetap dijalankan lewat GitHub Actions sesuai langkah di atas.

### Worker yang disertakan

Worker v8 dari proyek disimpan di `www/worker/worker.js`, dan salinan `worker.js` di folder utama disediakan agar file Worker yang dikirim bersama proyek mudah ditemukan dan langsung disalin ke Cloudflare. Keduanya harus identik; bila memperbarui salah satunya, salin versi terbaru ke lokasi lainnya sebelum membuat arsip rilis. Worker menggunakan Secret `GEMINI_API_KEY` (bila ingin fitur AI nota/verifikasi tipe) dan binding Workers AI hanya untuk fallback opsional. Jangan menaruh API key di kode frontend.

Tes regresi: `npm test`.


## Ambang stok aman dan menipis

Di tab **Stok**, tekan **Atur ambang** untuk mengubah default barang baru. Centang **Terapkan juga ke semua barang** bila ingin memperbarui seluruh barang yang sudah tersimpan; tanpa centang, ambang tiap barang lama tidak berubah. Saat tambah/edit barang, batas dapat disetel per barang. Status: **Habis** = 0, **Menipis** = sampai batas menipis (inklusif), **Belum aman** = di antara batas menipis dan batas aman, **Aman** = sudah mencapai batas aman (inklusif). Nilai harus bilangan bulat non-negatif dan batas aman wajib lebih tinggi. Pengaturan dan ambang per barang disimpan lokal, ikut backup JSON dan kolom CSV ekspor/impor.

## CSV dan ikon APK

- Tombol **Unduh Template CSV** menghasilkan kolom SKU, nama, kategori, merek, stok, ambang menipis, ambang aman, modal, dan harga jual; baris data kosong aman diabaikan. Isi baris di bawah header, simpan sebagai CSV UTF-8, lalu impor melalui tab CSV/TXT.
- Ekspor CSV: isi **Nama File** (akhiran `.csv` ditambahkan otomatis), pilih pemisah/preset, lalu unduh. Nama ilegal/path separator dibersihkan.
- Di web, berkas diunduh lewat browser. Di APK Capacitor, pemilih dokumen Android dipakai supaya nama file dan lokasi simpan dapat dipilih. Kode plugin ada di `android-native/CsvExportPlugin.java`, dan ikon adaptif di `android-native/res/`.
- Perubahan ini memperbarui sumber dan workflow APK; APK baru perlu dibangun lewat GitHub Actions.

### Jika build gagal dengan `cannot find symbol CsvExportPlugin`

`MainActivity.java` mendaftarkan plugin ekspor CSV, jadi `CsvExportPlugin.java` harus ikut disalin ke folder Java Android dengan package `com.stoky.kyy`. Workflow pada paket ini menyalin seluruh `.java` di `android-native/`, memvalidasi bahwa setiap plugin yang diregistrasi tersedia, lalu menyalin ikon Android. Perbarui berkas proyek/workflow dari paket ini dan push; jangan hanya mengganti `MainActivity.java`. Jika sumber plugin masih tidak ada, workflow sekarang berhenti lebih awal dengan pesan yang menyebut berkas yang kurang, bukan menampilkan error Java yang membingungkan.

Jika error menyebut `cannot find symbol ActivityResult` di `CsvExportPlugin.java`, pastikan berkas itu menggunakan `import androidx.activity.result.ActivityResult;` (API callback Capacitor 6), bukan `com.getcapacitor.ActivityResult`. Pakai `android-native/CsvExportPlugin.java` dari paket revisi terbaru, commit/push, lalu jalankan workflow lagi.

## Saran Sparepart (fitur baru)

Fitur Saran Sparepart memisahkan LCD/Display dari sparepart lain, menampilkan alasan, tingkat keyakinan kualitatif, tautan sumber, tanggal riset (21 Desember 2026), dan peringatan kompatibilitas. Ini shortlist dari katalog publik, bukan ranking penjualan nasional. “A18K” diperlakukan sebagai istilah listing yang belum tervalidasi, bukan kompatibilitas universal. Simpan kandidat restock memerlukan konfirmasi dan hanya membuat daftar pengingat lokal, tidak mengubah stok/SKU. Rincian sumber dan logika ada di `docs-saran-sparepart.md`.


## Saran Sparepart v1.6: identitas HP dan model baterai

Kartu rekomendasi kini memisahkan merek/nama HP, seri, kode model perangkat, komponen, dan kode model baterai. Ada empat kartu baterai dengan kode referensi EB-BA156ABY (Galaxy A15), EB-BA166ABY (Galaxy A16), BLPA21 (OPPO A18), dan BN59 (Redmi Note 10); kode serta batas kompatibilitas ditampilkan bersama sumber dan catatan pemeriksaan fisik. LCD, baterai, dan komponen lain memiliki kelompok terpisah.

Urutan memanfaatkan SKU kategori/model yang cocok dan di bawah ambang stok lokal, lalu jumlah sumber yang langsung menyebut kode/model. Ini bukan prediksi penjualan. Kandidat restock tetap memerlukan konfirmasi dan tidak mengubah stok. Lihat `docs-saran-sparepart.md` untuk sumber, batas bukti, dan metode ranking.


**Catatan upgrade APK debug v1.6:** tanda tangan debug berbeda dari build v1.5, jadi Android mungkin meminta aplikasi lama dihapus lebih dulu. Ekspor backup JSON sebelum uninstall, pasang APK baru, lalu impor backup; backup membawa barang, nama toko, dan ambang global, tetapi tidak membawa log aktivitas.

## Backup & Restore JSON
- **Backup JSON** (tab Stok): di APK membuka pemilih lokasi Android (Storage Access Framework) dan menyimpan `backup-<nama-toko>-<tanggal>.json`; di browser berkas diunduh biasa. Pesan sukses dan catatan log hanya muncul bila berkas benar-benar tersimpan; membatalkan pemilih lokasi tidak mencatat apa pun.
- **Restore JSON**: berkas dibaca dan divalidasi dulu (nama wajib ada, jumlah/harga dibersihkan, ID ganda diperbaiki, ambang tidak valid diganti default), lalu aplikasi menampilkan konfirmasi berisi jumlah barang saat ini dan jumlah barang dalam backup. **Stok baru menggantikan stok lama hanya setelah Anda menekan Lanjutkan.** Berkas rusak, kosong, atau tanpa barang yang valid ditolak dengan pesan jelas dan stok tidak berubah. Keranjang Kasir dikosongkan setelah restore karena isinya merujuk barang lama. Log aktivitas tidak diganti.
- Format lama (`{meta, items}` atau array polos) tetap dapat dipulihkan.
