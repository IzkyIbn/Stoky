// Jalankan: node tests/ui-tokens.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga modernisasi tampilan v1.7:
//  - token desain wajib ada dan sasaran sentuh tetap 44 px;
//  - warna aksen terang baru (#3557d8) plus --accent-strong untuk teks kecil di kedua tema;
//  - tombol utama memakai token sehingga kontras teks aman di tema terang dan gelap;
//  - tanda fokus tombol tema tidak boleh dihapus lagi (dulu `outline:none` polos);
//  - gulir halus global tidak boleh kembali karena merusak uji ketukan/gulir;
//  - penjaga lint (scripts/lint-www.mjs) ikut npm test, dan penjaganya benar-benar bisa gagal.
// Modernisasi v2.0 "Stoky Neo" menambah penjaga: lapisan neo-v2 dimuat sesudah styles.css,
// token barunya terdefinisi, mark merek (kubus) sama persis di index.html dan skrip logo,
// mark Android sejalan, tidak ada animasi tanpa akhir, tidak ada aset luar dari CSS,
// dan animasi baru mati saat mencetak.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { execFileSync } = require('child_process');
let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('www/css/styles.css');
const stages = read('.github/workflows/ci-stages.yml');
const pkg = JSON.parse(read('package.json'));
const html = read('www/index.html');

(async () => {
  await test('token desain v1.7 tersedia dengan sasaran sentuh 44 px', () => {
    for (const token of ['--tap-min', '--ring', '--accent-strong', '--btn-primary-bg', '--btn-primary-fg', '--space-4', '--fs-sm', '--dur-fast', '--ease']) {
      assert.match(css, new RegExp(`\\${token}\\s*:`), `token ${token} wajib ada`);
    }
    assert.match(css, /--tap-min:\s*44px/, 'sasaran sentuh minimum harus 44 px');
  });

  await test('kontrol utama memakai --tap-min, bukan ukuran kecil lepas', () => {
    const perlu = ['.btn', '.btn-sm', '.btn-ico', '.ico-btn', '.step-btn', '.link-btn', '.view-chip', '.filter-option'];
    for (const sel of perlu) {
      const bersih = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pola = new RegExp(`[^{}]*${bersih}[^{}]*\\{[^}]*(min-height|height):\\s*var\\(--tap-min\\)`);
      assert.match(css, pola, `${sel} harus memakai --tap-min`);
    }
    assert.match(css, /\.stock-quick-filters \.stock-filter\{[^}]*min-height:var\(--tap-min\)/,
      'filter cepat di toolbar stok harus ikut 44 px, bukan 40 px');
  });

  await test('warna aksen terang lolos kontras dan teks kecil memakai --accent-strong', () => {
    assert.match(css, /--accent:\s*#3557d8/, 'aksen tema terang harus #3557d8 (kontras AA di atas latar terang)');
    assert.match(css, /--accent-strong:\s*#3151cf/, 'aksen teks kecil tema terang harus lebih gelap');
    assert.match(css, /--accent-strong:\s*#9db4ff/, 'aksen teks kecil tema gelap harus lebih terang');
    assert.ok((css.match(/--accent-strong:\s*#/g) || []).length >= 3, 'tema gelap eksplisit dan mode sistem gelap dua-duanya butuh token');
    assert.doesNotMatch(css, /#4169f5|rgba\(65,105,245/, 'warna aksen lama yang gagal kontras tidak boleh kembali');
    for (const sel of ['.link-btn', '.eyebrow', '.btn-soft']) {
      const bersih = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      assert.match(css, new RegExp(`${bersih}[^{}]*\\{[^}]*color:var\\(--accent-strong\\)`), `${sel} wajib memakai --accent-strong`);
    }
  });

  await test('tombol utama memakai token sehingga teks tetap terbaca di dua tema', () => {
    assert.match(css, /\.btn-primary\{[^}]*background:var\(--btn-primary-bg\)[^}]*color:var\(--btn-primary-fg\)/);
    assert.match(css, /--btn-primary-bg:\s*linear-gradient/);
    assert.doesNotMatch(css, /\.btn-primary\{[^}]*background:linear-gradient\(115deg,#446cf5/, 'gradien lama punya henti warna yang gagal 4.5:1 dengan teks putih');
  });

  await test('tombol tema punya tanda fokus yang terlihat', () => {
    assert.doesNotMatch(css, /\.theme-option[^{}]*\{[^}]*outline:none(?![^{}]*\})/, 'tanda fokus tombol tema tidak boleh dihapus tanpa pengganti');
    assert.match(css, /\.theme-option:focus-visible\{[^}]*outline:var\(--garis-3px\) solid/, 'tombol tema harus punya ring fokus');
    assert.match(css, /\[tabindex\]:not\(\[tabindex="-1"\]\):focus-visible/, 'ring fokus global juga berlaku untuk elemen ber-tabindex');
  });

  await test('gulir halus global tidak dipakai (pelajaran uji ketukan)', () => {
    const aturan = [...css.matchAll(/([^{}@]+)\{([^}]*scroll-behavior:smooth[^}]*)\}/g)].map(m => m[1].trim());
    assert.deepStrictEqual(aturan, [], `pemilih gulir halus harus kosong, ada: ${aturan.join(', ')}`);
  });

  await test('uji browser dan audit tampilan di CI wajib memblokir', () => {
    assert.match(stages, /python3 tests\/e2e\/ketukan_digambar_ulang\.py \|\| STATUS=1/);
    assert.match(stages, /python3 tests\/e2e\/audit_tampilan\.py \|\| STATUS=1/, 'audit tampilan wajib ikut CI');
    assert.match(stages, /tampilan-e2e:/, 'audit tampilan berdiri sebagai job sejajar supaya hasilnya mudah dibaca');
    assert.match(stages, /node scripts\/lint-www\.mjs/, 'penjaga tampilan ikut tahap 1');
    assert.doesNotMatch(stages, /continue-on-error: true/, 'tidak boleh ada langkah uji yang tetap informasional');
    assert.match(stages, /periksa "Tahap 2 audit tampilan & sentuhan" "\$HASIL_TAMPILAN"/, 'gerbang hasil ikut menilai audit tampilan');
  });

  await test('penjaga lint ikut npm test', () => {
    assert.match(pkg.scripts.test, /node scripts\/lint-www\.mjs/, 'npm test harus menjalankan penjaga tampilan');
  });

  await test('penjaga lint benar-benar bisa gagal (uji negatif)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stoky-lint-'));
    for (const berkas of ['www/css/styles.css', 'www/index.html', 'www/js/05-export-settings.js', '.github/workflows/ci-stages.yml']) {
      fs.mkdirSync(path.join(dir, path.dirname(berkas)), { recursive: true });
      fs.copyFileSync(path.join(root, berkas), path.join(dir, berkas));
    }
    fs.mkdirSync(path.join(dir, 'tests/e2e'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.copyFileSync(path.join(root, 'tests/e2e/audit_tampilan.py'), path.join(dir, 'tests/e2e/audit_tampilan.py'));
    fs.copyFileSync(path.join(root, 'scripts/lint-www.mjs'), path.join(dir, 'scripts/lint-www.mjs'));
    const jalankan = () => { try { execFileSync(process.execPath, ['scripts/lint-www.mjs'], { cwd: dir, stdio: 'pipe' }); return 0; } catch (e) { return e.status || 1; } };
    assert.strictEqual(jalankan(), 0, 'salinan utuh harus lulus');
    fs.writeFileSync(path.join(dir, 'www/css/styles.css'), fs.readFileSync(path.join(dir, 'www/css/styles.css'), 'utf8').replace('--tap-min: 44px', '--tap-min: 30px'));
    assert.strictEqual(jalankan(), 1, 'penjaga harus gagal kalau sasaran sentuh diturunkan');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await test('theme-color tetap sinkron dengan skrip tema', () => {
    assert.match(html, /id="themeColorMeta" name="theme-color" content="#f2f6fb"/);
    assert.match(read('www/js/05-export-settings.js'), /meta\.content = dark \? '#08111e' : '#f2f6fb'/);
  });

  await test('modernisasi v2.0: lapisan neo-v2 terdaftar, token lengkap, mark merek sinkron, dan gerak hemat', () => {
    const neo = read('www/css/neo-v2.css');
    assert.match(html, /<link rel="stylesheet" href="css\/neo-v2\.css">/, 'lapisan neo-v2 wajib dimuat sesudah styles.css');
    const urutan = html.indexOf('css/styles.css');
    assert.ok(urutan > -1 && html.indexOf('css/neo-v2.css') > urutan, 'neo-v2 harus dimuat setelah styles.css supaya menang');
    for (const token of ['--grad-brand', '--hairline', '--frost', '--frost-strong', '--edge-light', '--elev-1', '--elev-2', '--sheen', '--glow-accent', '--ring-soft', '--dur-quick', '--dur-slow', '--ease-out', '--ease-spring', '--radius-pill', '--tap-comfort']) {
      assert.match(neo, new RegExp(`\\${token}\\s*:`), `token ${token} wajib ada di neo-v2.css`);
    }
    assert.match(neo, /min-height:var\(--tap-comfort\)/, 'token --tap-comfort harus benar-benar dipakai');
    const didefinisikan = new Set([...(css + neo).matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
    const dipakai = [...neo.matchAll(/var\((--[a-z0-9-]+)([^)]*)\)/g)];
    const tanpaDefinisi = dipakai.filter((m) => !didefinisikan.has(m[1]) && !m[2].includes(','));
    assert.deepStrictEqual([...new Set(tanpaDefinisi.map((m) => m[1]))], [], 'setiap var() di neo-v2.css harus punya definisi');
    const mark = /<path d="M12 3.1 L20.8 7.6 L12 12.1 L3.2 7.6 Z"[^>]*>[\s\S]*?fill-opacity=".55"/;
    assert.match(html, mark, 'mark merek kubus wajib ada di index.html');
    assert.match(read('www/js/05-export-settings.js'), mark, 'mark bawaan di skrip logo harus sama dengan index.html');
    const berkasAndroid = [
      'android-native/res/drawable/ic_launcher_foreground.xml',
      'android-native/res/drawable-v24/ic_launcher_foreground.xml',
      'android-native/res/drawable/ic_launcher_monochrome.xml',
      'android/app/src/main/res/drawable/ic_launcher_foreground.xml',
      'android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml',
      'android/app/src/main/res/drawable/ic_launcher_monochrome.xml',
    ];
    for (const berkas of berkasAndroid) {
      assert.match(read(berkas), /M54,38 L76,47 L54,56 L32,47 Z/, `${berkas} harus memakai mark kubus v2`);
    }
    assert.ok(!/animation[^;{}]*infinite/.test(neo), 'gerak hemat: tidak boleh ada animasi tanpa akhir');
    assert.ok(!/url\(http|@import/.test(neo), 'tanpa aset luar atau permintaan jaringan baru dari CSS');
    assert.match(neo, /@media print\{[\s\S]*\.toast\.show\{animation:none!important\}/, 'animasi baru harus mati saat mencetak');
  });

  console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();
