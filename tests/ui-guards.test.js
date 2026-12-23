// Jalankan: node tests/ui-guards.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga regresi bug hunt putaran 4:
//  - pasangan warna kontras tema gelap (teks di atas aksen & tombol hapus) harus lengkap di kedua blok gelap;
//  - formulir barang menolak nama yang hanya berisi spasi (dulu tersimpan sebagai baris tanpa nama);
//  - tombol bersihkan riwayat wajib melewati dialog konfirmasi, seperti "Kosongkan stok";
//  - tahapan uji emulator Android tersedia dan tidak menyentuh build-apk.yml;
//  - rangkaian panjang tahap emulator hidup di scripts/emulator-bridge.sh dan
//    scripts/jalankan-uji-emulator.sh, dan pengulangan hanya dipicu galat transport;
//  - aksi tombol yang digambar ulang dijalankan lewat jalur ketukan, bukan hanya peristiwa click;
//  - jembatan Chrome DevTools hanya dibuka pada build debug dan kedua salinan MainActivity tetap sama.
const fs = require('fs'), path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('www/css/styles.css');
const neoV8 = read('www/css/neo-v8.css');
const neoV7 = read('www/css/neo-v7.css');
const settings = read('www/js/05-export-settings.js');
const mainNative = read('android-native/MainActivity.java');
const workflowEmulator = read('.github/workflows/android-emulator.yml');
const smoke = read('tests/e2e/android_webview_smoke.py');
  const cdp = read('tests/e2e/cdp_ws.py');
const jembatan = read('scripts/emulator-bridge.sh');
const jalankanEmulator = read('scripts/jalankan-uji-emulator.sh');

const blok = (sel) => {
  const mulai = css.indexOf(sel);
  assert.ok(mulai !== -1, `blok CSS ${sel} tidak ditemukan`);
  return css.slice(mulai, css.indexOf('}', mulai));
};

(async () => {
  console.log('Kontras tema gelap');
  await test('tema gelap eksplisit menetapkan --accent-contrast dan --danger-contrast sekaligus', () => {
    const d = blok('html[data-theme="dark"]');
    assert.match(d, /--accent-contrast:\s*#08111e/i);
    assert.match(d, /--danger-contrast:\s*#08111e/i);
  });
  await test('mode otomatis saat sistem gelap memakai pasangan warna yang sama', () => {
    const s = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
    const isi = s.slice(0, s.indexOf('}', s.indexOf('html[data-theme="system"]')));
    assert.match(isi, /--accent-contrast:\s*#08111e/i);
    assert.match(isi, /--danger-contrast:\s*#08111e/i);
    assert.doesNotMatch(isi, /--accent-contrast:\s*#fff/i);
    assert.doesNotMatch(isi, /--danger-contrast:\s*#fff/i);
  });
  await test('di tema gelap tidak ada teks putih di atas aksen gelap-terang (kontras rendah)', () => {
    for (const sel of ['html[data-theme="dark"]', 'html[data-theme="system"]']) {
      const isi = blok(sel).replace(/\s/g, '');
      assert.ok(!/--accent-contrast:#fff/i.test(isi) && !/--danger-contrast:#fff/i.test(isi), `${sel} masih memaksa teks putih`);
    }
  });

  console.log('\nFormulir barang');
  await test('nama hanya spasi ditolak sebelum barang disimpan', () => {
    assert.match(settings, /const name = \$\('cName'\)\.value\.trim\(\);/);
    assert.match(settings, /if \(!name\) \{ toast\('Nama barang wajib diisi[^']*'\); \$\('cName'\)\.focus\(\); return; \}/);
    assert.match(settings, /name, category: \$\('cCat'\)\.value/, 'record barang harus memakai nama yang sudah di-trim');
    assert.ok(!/name: \$\('cName'\)\.value\.trim\(\), category/.test(settings), 'pembacaan nama lama tanpa penjaga masih ada');
  });
  await test('tombol bersihkan riwayat memakai dialog konfirmasi', () => {
    const mulai = settings.indexOf("$('clearLogsBtn').onclick");
    assert.ok(mulai !== -1);
    const isi = settings.slice(mulai, mulai + 500);
    assert.match(isi, /openConfirm\(/);
    assert.match(isi, /localStorage\.removeItem\(K_LOGS\)/);
    assert.match(isi, /Riwayat dibersihkan/);
  });

  console.log('\nTata letak tab Cari & sasaran sentuh');
  await test('daftar saran di tab Cari mengalir di kolom, tidak melayang menutupi chip filter', () => {
    const isi = css.slice(css.indexOf('#viewSearch .popover'), css.indexOf('}', css.indexOf('#viewSearch .popover')));
    assert.match(isi, /position:\s*static/, 'daftar saran harus ikut alur kolom supaya chip filter tetap bisa disentuh');
    assert.match(isi, /max-height:\s*none/, 'daftar saran tidak boleh dipotong agar saran tetap terjangkau');
    assert.match(css, /^#viewSearch \.popover\{/m, 'aturan khusus tab Cari harus ada');
    assert.doesNotMatch(isi, /z-index/, 'tidak perlu menumpuk di atas chip filter lagi');
  });
  await test('empat tombol aksi dasbor memakai sasaran sentuh minimal 44 px', () => {
    assert.match(css, /\.dash-actions \.btn\{min-height:(var\(--tap-min\)|44px)/, 'tombol aksi dasbor pakai --tap-min atau nilai setara');
  });

  console.log('\nTahapan uji emulator Android');
  await test('workflow emulator bertahap: satu rantai tahap dengan dua jalur paralel di tengah', () => {
    assert.match(workflowEmulator, /name: Uji Emulator Android/);
    assert.match(workflowEmulator, /Tahap 1 · /);
    assert.match(workflowEmulator, /Tahap 2 · /);
    assert.match(workflowEmulator, /Tahap 3 · /);
    assert.match(workflowEmulator, /Tahap 4 · /);
    assert.match(workflowEmulator, /Tahap 5 · /);
    assert.match(workflowEmulator, /needs: siapkan/);
    assert.match(workflowEmulator, /needs: \[uji-node, uji-drift-native\]/);
    assert.match(workflowEmulator, /needs: build-apk-debug/);
    assert.match(workflowEmulator, /if: always\(\)/);
  });
  await test('workflow emulator memakai runner emulator, akselerasi KVM, dan CDP', () => {
    assert.match(workflowEmulator, /reactivecircus\/android-emulator-runner@v2\.38\.0/);
    assert.match(workflowEmulator, /api-level: 34/);
    assert.match(workflowEmulator, /kvm/);
    assert.match(workflowEmulator, /actions\/upload-artifact@v7\.0\.0/);
    // Rangkaian adb-nya dipindah ke skrip supaya bisa dibaca dan dijalankan dari lokal.
    assert.match(jembatan, /localabstract:webview_devtools_remote_/);
    assert.match(jalankanEmulator, /tests\/e2e\/android_webview_smoke\.py/);
    assert.match(jalankanEmulator, /adb_batas 20 exec-out screencap -p/);
    assert.match(jalankanEmulator, /logcat -d/);
  });
  await test('skrip runner emulator tetap satu baris, tetapi rangkaiannya hidup di scripts/', () => {
    const blok = workflowEmulator.split('script: |')[1].split('\n\n')[0];
    const baris = blok.split('\n').map((b) => b.trim()).filter((b) => b && !b.startsWith('#'));
    assert.equal(baris.length, 1, 'runner menjalankan tiap baris terpisah, jadi seluruh rangkaian harus satu baris');
    assert.match(blok, /bash scripts\/jalankan-uji-emulator\.sh/);
    for (const skrip of ['scripts/emulator-bridge.sh', 'scripts/jalankan-uji-emulator.sh']) {
      assert.match(read(skrip), /^#!/, `${skrip} perlu baris shebang`);
      assert.match(read(skrip), /set -uo pipefail/, `${skrip} perlu set -uo pipefail`);
    }
    assert.match(jembatan, /sys\.boot_completed/);
    assert.match(jembatan, /pm disable-user --user 0 com\.google\.android\.gms/);
    assert.match(jembatan, /adb_batas\(\)/, 'perintah ADB harus dibungkus timeout');
    assert.match(jembatan, /timeout --signal=TERM --kill-after=5/);
    assert.match(jembatan, /logcat-gagal-start/);
    assert.match(jembatan, /logcat-gagal-devtools/);
    assert.match(jembatan, /local percobaan_pid/);
    assert.match(jembatan, /percobaan_jembatan/);
    assert.match(jembatan, /adb devices -l/);
    assert.match(jalankanEmulator, /logcat-live\.txt/);
    assert.match(jalankanEmulator, /diagnostik-runner-akhir\.txt/);
    assert.match(jalankanEmulator, /memory\.events/);
    assert.match(jalankanEmulator, /emulator-crash/);
    assert.match(workflowEmulator, /ram-size: 2048M/);
    assert.match(workflowEmulator, /cores: 2/);
    assert.match(workflowEmulator, /target: default/);
    assert.match(workflowEmulator, /-memory 2048/);
    assert.match(workflowEmulator, /-gpu off(?:\s|$)/);
    assert.doesNotMatch(workflowEmulator, /-gpu swiftshader(?:_indirect)?/);
    assert.match(jembatan, /webview_devtools_remote_\$\{1\}/);
    assert.match(jembatan, /--hanya-jembatan/);
    assert.match(jalankanEmulator, /"galat_transport": true/);
    assert.match(jalankanEmulator, /exit "\$STATUS"/);
  });
  await test('skrip jembatan emulator bisa diperiksa sintaksnya tanpa emulator', () => {
    const { execFileSync } = require('child_process');
    for (const skrip of ['scripts/emulator-bridge.sh', 'scripts/jalankan-uji-emulator.sh']) {
      execFileSync('bash', ['-n', path.join(root, skrip)], { stdio: 'pipe' });
    }
  });
  await test('workflow emulator tidak mengurus rilis dan tetap read-only untuk isi repo', () => {
    assert.match(workflowEmulator, /permissions:\n  contents: read/);
    assert.doesNotMatch(workflowEmulator, /assembleRelease|generate-release-notes|gh release create/);
    assert.match(workflowEmulator, /Berkas ini tidak menyentuh build-apk\.yml/);
    assert.match(read('.github/workflows/build-apk.yml'), /name: Build Release APK/);
    assert.doesNotMatch(read('.github/workflows/build-apk.yml'), /assembleDebug/);
  });
  await test('rilis APK tidak terbit hanya karena perubahan dokumen, status, atau uji', () => {
    // Dulu setiap push ke main menerbitkan rilis baru, termasuk PR yang hanya menambah catatan
    // status, sehingga rilis terbaru berbunyi soal dokumen dan menutupi update aplikasi sebelumnya.
    const rilis = read('.github/workflows/build-apk.yml');
    const pemicu = rilis.slice(rilis.indexOf('on:'), rilis.indexOf('concurrency:'));
    assert.match(pemicu, /paths-ignore:/);
    for (const pola of ["'**/*.md'", "'docs/**'", "'status/**'", "'tests/**'", "'.github/workflows/build-apk.yml'", "'scripts/emulator-bridge.sh'", "'scripts/jalankan-uji-emulator.sh'"]) {
      assert.ok(pemicu.includes(pola), `paths-ignore harus memuat ${pola}`);
    }
    assert.match(pemicu, /workflow_dispatch:/, 'rilis tetap bisa dijalankan manual kalau memang diperlukan');
    assert.match(pemicu, /branches: \[main, master\]/, 'rilis tetap hanya terbit dari main');
  });
  await test('skrip skenario emulator memakai klien CDP sendiri dan tidak punya jalan pintas SKIP', () => {
    assert.match(smoke, /STOKY_CDP/);
    // Daftar kelas yang diimpor boleh bertambah (mis. GalatSambungan untuk galat transport);
    // yang dijaga adalah kliennya tetap dari cdp_ws, bukan pustaka luar.
    assert.match(smoke, /from cdp_ws import [A-Za-z, ]*KlienCdp/);
    assert.match(smoke, /screencap|tangkapan_layar/);
    // Komentar boleh menjelaskan alasan historisnya, jadi yang diperiksa hanya baris kode.
    const kodeSmoke = smoke.split('\n').filter((baris) => !baris.trim().startsWith('#')).join('\n');
    assert.doesNotMatch(kodeSmoke, /playwright|connect_over_cdp|STOKY_ALLOW_SKIP/,
      'Playwright connect_over_cdp ditolak endpoint WebView Android dan SKIP menutupi kegagalan nyata');
    assert.match(smoke, /daftar saran tidak menutupi chip filter/);
    assert.match(smoke, /minimal 44 px/);
    assert.match(smoke, /if __name__ == '__main__':/);
  });
  await test('pengulangan skenario emulator hanya untuk galat transport, bukan kegagalan aplikasi', () => {
    // Jembatan DevTools di emulator bisa putus sendiri; itu bukan tanda aplikasinya salah. Fakta
    // putus ditandai di bukti, dan hanya penanda itulah yang boleh memicu percobaan kedua.
    assert.match(smoke, /'galat_transport': TRANSPORT\[0\]/);
    assert.match(smoke, /TRANSPORT\[0\] = True/);
    const tahap = workflowEmulator.split('uji-emulator:')[1].split('ringkas:')[0];
    assert.match(jalankanEmulator, /"galat_transport": true/);
    assert.match(jalankanEmulator, /percobaan 1/);
    assert.match(tahap, /ram-size: 2048M/);
    assert.match(jembatan, /pm disable-user --user 0 com\.google\.android\.gms/);
    // Pemeriksaan kesiapan jembatan: boot selesai, soket PID yang benar, forward, daftar target.
    for (const syarat of [/sys\.boot_completed/, /webview_devtools_remote_\$\{1\}/,
      /adb_batas 15 forward "tcp:\$PORT"/, /json\/list/]) {
      assert.match(jembatan, syarat, 'pemeriksaan kesiapan jembatan harus lengkap');
    }
  });
  await test('klien CDP emulator hanya memakai modul bawaan Python', () => {
    assert.match(cdp, /class KlienCdp/);
    assert.match(cdp, /Sec-WebSocket-Accept/);
    assert.match(cdp, /OPCODE_PONG/);
    for (const pustaka of ['playwright', 'websockets', 'requests', 'selenium', 'websocket-client']) {
      assert.doesNotMatch(cdp, new RegExp(`^\s*(import|from)\s+${pustaka}\\b`, 'm'), `klien CDP tidak boleh bergantung pada ${pustaka}`);
    }
    assert.doesNotMatch(workflowEmulator, /STOKY_ALLOW_SKIP/,
      'tahap emulator harus benar-benar menjalankan pemeriksaan, bukan melewatinya');
    const tahapEmulator = workflowEmulator.split('uji-emulator:')[1].split('ringkas:')[0];
    assert.doesNotMatch(tahapEmulator, /pip install/,
      'klien CDP hanya memakai modul bawaan Python, jadi tidak perlu memasang pustaka tambahan');
    assert.match(tahapEmulator, /import cdp_ws/);
  });

  console.log('\nKetahanan unduhan Gradle');
  await test('unduhan dependensi Gradle diulang agar jawaban 429 sementara tidak memerahkan tahap', () => {
    // Maven Central pernah menjawab 429 "Too Many Requests" saat Tahap 3 pada PR #22, padahal
    // dependensinya normal di run lain. Gradle tidak mengulang unduhan repositori sendiri, jadi
    // ketiga workflow yang memanggil gradlew harus menyetel percobaan ulang itu.
    for (const berkas of ['.github/workflows/android-emulator.yml', '.github/workflows/ci-stages.yml',
      '.github/workflows/build-apk.yml']) {
      const isi = read(berkas);
      assert.match(isi, /org\.gradle\.internal\.repository\.max\.retries=5/, `${berkas} perlu percobaan ulang unduhan`);
      assert.match(isi, /org\.gradle\.internal\.repository\.initial\.backoff=1000/, `${berkas} perlu jeda awal percobaan ulang`);
    }
  });

  console.log('\nJembatan DevTools dan salinan native');
  await test('jembatan Chrome DevTools hanya dibuka untuk build debug', () => {
    assert.match(mainNative, /import android\.webkit\.WebView;/);
    assert.match(mainNative, /import android\.content\.pm\.ApplicationInfo;/);
    assert.match(mainNative, /if \(\(getApplicationInfo\(\)\.flags & ApplicationInfo\.FLAG_DEBUGGABLE\) != 0\) \{\s*WebView\.setWebContentsDebuggingEnabled\(true\);\s*\}/);
    // Kelas BuildConfig tidak dibangkitkan modul app; memakainya menggagalkan build debug (tertangkap CI).
    // Komentar boleh menyebut namanya, jadi yang diperiksa hanya baris kode.
    const kodeNative = mainNative.split('\n').filter((baris) => !baris.trim().startsWith('//')).join('\n');
    assert.equal(/BuildConfig/.test(kodeNative), false, 'MainActivity tidak boleh memakai BuildConfig di kode');
  });
  await test('dua salinan MainActivity tetap identik dan kurung kurawalnya seimbang', () => {
    const lain = read('android/app/src/main/java/com/stoky/kyy/MainActivity.java');
    assert.equal(mainNative, lain, 'android-native/MainActivity.java harus sama dengan salinan di android/');
    assert.equal((mainNative.match(/{/g) || []).length, (mainNative.match(/}/g) || []).length);
  });

  console.log('\nPerlindungan data lokal Android');
  await test('Android tidak memasukkan data stok lokal ke Auto Backup sistem', () => {
    const xml = read('android/app/src/main/AndroidManifest.xml');
    assert.match(xml, /android:allowBackup="false"/,
      'data stok WebView tidak boleh ikut Auto Backup Android tanpa kontrol pemilik');
    assert.match(xml, /android:fullBackupContent="@xml\/backup_rules"/);
    assert.match(xml, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
    assert.doesNotMatch(xml, /android:allowBackup="true"/);
    const rules = read('android-native/res/xml/data_extraction_rules.xml');
    const appRules = read('android/app/src/main/res/xml/data_extraction_rules.xml');
    assert.equal(rules, appRules, 'aturan backup native dan Android harus identik');
    assert.doesNotMatch(rules, /domain="device_/,
      'domain device_* tidak didukung oleh resource XML Android yang dipakai lint release');
    assert.equal([...rules.matchAll(/<exclude domain="([^"]+)"/g)].every(([, domain]) =>
      ['root', 'file', 'database', 'sharedpref', 'external'].includes(domain)), true,
      'aturan backup hanya boleh memakai domain XML yang didukung Android lint');
    assert.match(rules, /<cloud-backup>[\s\S]*<exclude domain="root" path="\."\s*\/>[\s\S]*<\/cloud-backup>/);
    assert.match(rules, /<device-transfer>[\s\S]*<exclude domain="root" path="\."\s*\/>[\s\S]*<\/device-transfer>/);
    const legacyRules = read('android-native/res/xml/backup_rules.xml');
    assert.equal(legacyRules, read('android/app/src/main/res/xml/backup_rules.xml'));
    const releaseWorkflow = read('.github/workflows/build-apk.yml');
    assert.match(releaseWorkflow, /android:allowBackup="false"/,
      'pipeline release wajib menolak manifest yang mengaktifkan Auto Backup');
    assert.match(releaseWorkflow, /data_extraction_rules\.xml/);
    assert.match(releaseWorkflow, /backup_rules\.xml/);
    const notes = read('RELEASE-NOTES.md');
    assert.match(notes, /backup JSON manual|Backup JSON manual|backup\/restore JSON/i,
      'jalur pemindahan data yang didukung harus tetap berupa backup/restore JSON yang dipicu pengguna');
  });

  console.log('\nDaftar Stok gaya folder & kolom angka otomatis');
  await test('tab Stok punya tombol Folder/Tabel, wadah folder, dan penanda baris yang sama di kedua tampilan', () => {
    const html = read('www/index.html');
    for (const id of ['stockViewFolder', 'stockViewTable', 'folderToggleAll', 'stockTableWrap', 'stockFolders']) {
      assert.ok(html.includes(`id="${id}"`), `#${id} hilang dari www/index.html`);
    }
    const inv = read('www/js/03-inventory.js');
    assert.ok(inv.includes('data-row-id'), 'baris barang wajib memakai penanda data-row-id di mode folder maupun tabel');
    // Mode folder membawa penanda yang sama, jadi hitungan baris & sorotan tujuan tidak boleh
    // bergantung pada #tbody. Ini yang membuat tab Stok tidak lagi terlihat "nyangkut" di mode folder.
    const e2e = read('tests/e2e/tab_nyangkut.py');
    assert.match(e2e, /#stockFolders \[data-row-id\]/, 'uji tab harus menghitung baris di kedua tampilan');
    assert.ok(!/querySelectorAll\('#tbody tr'\)/.test(e2e), 'uji tab tidak boleh menghitung hanya #tbody');
  });
  await test('kolom angka: 0 dikosongkan saat ditekan dan kembali ke 0 kalau ditinggal kosong', () => {
    const core = read('www/js/02-core.js');
    assert.match(core, /nilaiKolomSaatFokus/);
    assert.match(core, /nilaiKolomSaatBlur/, 'aturan blur wajib ada supaya kolom yang ditinggal kosong tidak jadi kosong/NaN');
    assert.match(core, /aktifkanKolomAngkaOtomatis/);
    const init = read('www/js/09-init.js');
    assert.match(init, /aktifkanKolomAngkaOtomatis\(document\.querySelectorAll\('input\.num\[type="number"\]'\)\)/,
      'pemasangan kolom angka otomatis wajib terjadi saat aplikasi dibuka');
    const html = read('www/index.html');
    assert.match(html, /id="cBuy" class="input num" type="number"[^>]*value="0"/);
  });
  await test('skenario emulator menguji folder kategori dan kolom harga kosong', () => {
    assert.match(smoke, /layar-folder-stok\.png/, 'bukti gambar folder wajib diambil');
    assert.match(smoke, /angka 0 bawaan langsung hilang/, 'skenario kolom Modal wajib diuji di emulator');
    assert.match(smoke, /kembali ke 0/, 'skenario kolom ditinggal kosong wajib diuji di emulator');
  });

  console.log('\nKetukan yang tertelan saat daftar digambar ulang');
  await test('aksi tombol yang digambar ulang dijalankan lewat jalur ketukan, bukan hanya click', () => {
    // Di WebView Android, click tidak sampai kalau elemen yang ditekan sudah diganti saat jari
    // mengangkat; aksi karena itu dijalankan saat jari mengangkat. Penjaga ini memastikan jalur
    // ketukan tetap terpasang untuk semua keluarga tombol yang digambar ulang.
    const core = read('www/js/02-core.js');
    assert.match(core, /const pasangAksiKetuk = \(pemilih, ambilNilai, jalankan\)/);
    assert.match(core, /const tandaiKetukan = \(kunci\)/);
    assert.match(core, /const sudahDitanganiKetukan = \(kunci\)/);
    assert.match(core, /document\.addEventListener\('pointerdown', lupakanKetukan, true\)/);
    assert.match(core, /document\.addEventListener\('keydown', lupakanKetukan, true\)/,
      'penanda harus dilupakan saat masukan baru supaya ketukan cepat dan tombol papan tuts tidak tertahan');
    const setelan = read('www/js/05-export-settings.js');
    for (const pemilih of ["'#tbody button[data-act], #stockFolders button[data-act]'", "'#stockFolders button[data-folder]'", "'#cartList button[data-ca]'"]) {
      assert.ok(setelan.includes(`pasangAksiKetuk(${pemilih}`), `jalur ketukan hilang untuk ${pemilih}`);
    }
    assert.match(read('www/js/04-cart.js'), /pasangAksiKetuk\('#searchResults \[data-search-manage\]'/);
    const saran = read('www/js/11-suggestions.js');
    for (const pemilih of ["'[data-save-suggestion]'", "'[data-remove-suggestion]'"]) {
      assert.ok(saran.includes(`pasangAksiKetuk(${pemilih}`), `jalur ketukan hilang untuk ${pemilih}`);
    }
    assert.match(saran, /sudahDitanganiKetukan\(`saran:\$\{id\}`\)/,
      'satu ketukan pada tombol simpan saran tidak boleh dihitung dua kali oleh jalur click');
  });
  await test('warna tombol buka/tutup semua dan kolom Modal/Jual dijaga di CSS dan markup', () => {
    // Permintaan Aku Kamu (22 Des 2026): "Tutup semua" merah, "Buka semua" hijau, kolom Modal hijau,
    // kolom Jual merah. Penjaga ini memastikan pasangan warnanya tidak tertukar saat dirapikan lagi.
    const css = read('www/css/styles.css');
    assert.match(css, /\.view-chip-ghost\.tutup-semua\{[^}]*background:var\(--danger\)[^}]*color:var\(--danger-contrast\)/);
    assert.match(css, /\.view-chip-ghost\.buka-semua\{[^}]*background:var\(--ok\)[^}]*color:var\(--ok-contrast\)/);
    assert.match(css, /--ok-contrast:/, 'pasangan teks untuk warna hijau harus ada agar kontras tema gelap aman');
    const stok = read('www/js/03-inventory.js');
    assert.match(stok, /tombolSemua\.classList\.toggle\('buka-semua', akanMembuka\)/);
    assert.match(stok, /tombolSemua\.classList\.toggle\('tutup-semua', !akanMembuka\)/);
    const html = read('www/index.html');
    assert.match(html, /class="text-right harga-modal-kepala"[^>]*>Modal</);
    assert.match(html, /class="text-right harga-jual-kepala"[^>]*>Jual</);
    assert.match(html, /class="field harga-modal"><label for="cBuy"[^>]*data-harga="label-modal"/);
    assert.match(html, /class="field harga-jual"><label for="cSell"[^>]*data-harga="label-jual"/);
  });
  await test('uji ketukan digambar ulang jalan di tahap uji browser dan menguji ketukan ganda', () => {
    const stages = read('.github/workflows/ci-stages.yml');
    assert.match(stages, /python3 tests\/e2e\/ketukan_digambar_ulang\.py \|\| STATUS=1/,
      'uji ketukan wajib ikut dijalankan pada tahap uji browser');
    const e2e = read('tests/e2e/ketukan_digambar_ulang.py');
    assert.match(e2e, /angkat-tanpa-klik/, 'perlakuan tekan-ulang-angkat tanpa click wajib ada supaya cacatnya terlihat');
    assert.match(e2e, /satu ketukan pada tombol \+1 menambah stok tepat satu/);
    assert.match(e2e, /dua ketukan cepat/);
  });


  console.log('\nChip, badge, dan judul kategori pada layar sempit');
  await test('badge stok tidak boleh menyusut atau memecah label menjadi huruf vertikal', () => {
    assert.match(neoV8, /\.badge,\.pill\{[\s\S]*?min-width:max-content;[\s\S]*?flex:0 0 auto;[\s\S]*?white-space:nowrap;[\s\S]*?overflow-wrap:normal;/);
    assert.match(neoV8, /\.folder-item-head>\.badge,\.search-result-top>\.badge,\.pop-top>\.badge,\.restock-row>\.badge\{[\s\S]*?flex:0 0 auto;[\s\S]*?white-space:nowrap;/);
    assert.ok(read('www/js/03-inventory.js').includes('class="badge \${statusBadgeClass(s)}">\${statusLabel(s)}</span>'));
  });
  await test('chip metadata inventaris dan saran tetap satu baris, sedangkan kontainer boleh wrap', () => {
    assert.match(neoV8, /\.folder-item-meta \.pill\{[\s\S]*?white-space:nowrap;/);
    assert.match(neoV8, /\.suggest-kind,\.suggest-confidence,\.suggest-count,\.stock-active-filter-label,\.search-live-badge,\.kbd-tag\{[\s\S]*?white-space:nowrap;[\s\S]*?overflow-wrap:normal;/);
    assert.match(neoV7, /\.folder-item-meta\{display:flex;flex-wrap:wrap/);
  });
  await test('judul LCD / Display tidak dipotong di tengah kata dan label kategori tidak terbelah', () => {
    assert.match(neoV8, /#viewSuggestions \.suggest-group-head h2\{[\s\S]*?overflow-wrap:normal;[\s\S]*?word-break:normal;/);
    assert.match(neoV8, /#viewSuggestions \.suggest-group-head \.eyebrow\{[\s\S]*?white-space:nowrap;[\s\S]*?text-overflow:ellipsis;/);
    assert.match(read('www/index.html'), /<h2 id="suggestLcdTitle">LCD \/ Display<\/h2>/);
  });

  console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();
