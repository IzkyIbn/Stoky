// Jalankan: node tests/token-desain.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga migrasi token desain (putaran 13, menutup #30):
//  - nilai lepas di www/css/styles.css yang sudah PUNYA token sekeluarga harus memakai var(--token);
//  - token skala (jarak, ukuran huruf, radius, gerak, sasaran sentuh) hanya boleh didefinisikan
//    sekali di :root, karena migrasi ini bertumpu pada nilai yang sama di semua tema (terang,
//    gelap eksplisit, dan gelap otomatis lewat prefers-color-scheme);
//  - jumlah nilai lepas di properti yang bisa memakai token tidak boleh naik dari rekor putaran 13;
//  - penjaganya benar-benar bisa gagal (uji negatif dengan cuplikan CSS buatan).
const fs = require('fs'), path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const root = path.join(__dirname, '..');
const berkas = path.join(root, 'www/css/styles.css');
const css = fs.readFileSync(berkas, 'utf8');

// Rekor putaran 13 (22 Desember 2026). Angka ini boleh turun, tidak boleh naik.
const REKOR = { jarak: 202, huruf: 53, radius: 65 };
const KELUARGA = {
  'font-size': 'fs',
  padding: 'space', 'padding-top': 'space', 'padding-right': 'space', 'padding-bottom': 'space', 'padding-left': 'space',
  'padding-inline': 'space', 'padding-block': 'space', 'padding-inline-start': 'space', 'padding-inline-end': 'space',
  margin: 'space', 'margin-top': 'space', 'margin-right': 'space', 'margin-bottom': 'space', 'margin-left': 'space',
  'margin-inline': 'space', 'margin-block': 'space',
  gap: 'space', 'row-gap': 'space', 'column-gap': 'space', 'grid-gap': 'space',
  'border-radius': 'radius', 'border-top-left-radius': 'radius', 'border-top-right-radius': 'radius',
  'border-bottom-right-radius': 'radius', 'border-bottom-left-radius': 'radius',
  transition: 'dur', 'transition-duration': 'dur', 'animation': 'dur', 'animation-duration': 'dur',
  'transition-delay': 'dur', 'animation-delay': 'dur',
  'min-height': 'tap'
};
const AWALAN_TOKEN = { space: 'space-', fs: 'fs-', radius: 'radius-', dur: 'dur', tap: 'tap-min' };

const TOKENDEF = /--[a-z0-9-]+\s*:\s*[^;{}]+;/g;
// Lookbehind, bukan karakter pemisah yang ikut dimakan: tanpa ini deklarasi berpapasan
// (setiap deklarasi kedua) terlewat, dan itu membuat rekor nilai lepas salah hitung.
const DEKLARASI = /(?<=[;{}])[ \t]*([a-zA-Z][a-zA-Z0-9-]*)\s*:\s*([^;{}]+);/g;
const DURASI = /\.\d+s\b/g;
const UKURAN = /\d+(?:\.\d+)?(?:px|rem)\b/g;

// Nilai token skala yang sebenarnya, dibaca dari berkas (bukan ditulis ulang di uji).
function nilaiToken(sumber) {
  const hasil = {};
  const tanpaToken = sumber.replace(TOKENDEF, (m) => ' ');
  for (const [, nama, nilai] of sumber.matchAll(/(?:^|[;{ \t])--([a-z0-9-]+)\s*:\s*([^;{}]+);/g)) {
    if (/space|fs-|radius|dur|tap-min|ease/.test(nama)) (hasil[nama] = hasil[nama] || []).push(nilai.trim());
  }
  return { hasil, tanpaToken };
}

function kedalaman(teks, sampai) {
  let d = 0;
  for (let i = 0; i < sampai; i++) { const c = teks[i]; if (c === '(') d++; else if (c === ')') d--; }
  return d;
}

// Sisir nilai lepas: nilai panjang di dalam deklarasi, di luar definisi token dan di luar var(...).
function sisir(sumber) {
  const { tanpaToken } = nilaiToken(sumber);
  const hasil = [];
  for (const m of tanpaToken.matchAll(DEKLARASI)) {
    const prop = m[1].toLowerCase(), val = m[2];
    for (const pola of [DURASI, UKURAN]) {
      for (const hit of val.matchAll(pola)) {
        if (kedalaman(val, hit.index) !== 0) continue;
        hasil.push({ prop, nilai: hit[0] });
      }
    }
  }
  return hasil;
}

// Pelanggaran = nilai lepas yang sama persis dengan token SEKELUARGA (mis. font-size:12px vs --fs-sm).
function pelanggaran(sumber) {
  const { hasil } = nilaiToken(sumber);
  const peta = {};
  for (const [nama, nilai] of Object.entries(hasil)) {
    const keluarga = Object.keys(AWALAN_TOKEN).find((k) => nama === AWALAN_TOKEN[k] || nama.startsWith(AWALAN_TOKEN[k]));
    if (!keluarga) continue;
    for (const v of nilai) (peta[keluarga] = peta[keluarga] || {})[v] = nama;
  }
  const temuan = [];
  for (const { prop, nilai } of sisir(sumber)) {
    const keluarga = KELUARGA[prop];
    if (!keluarga) continue;
    const tok = peta[keluarga] && peta[keluarga][nilai];
    if (tok) temuan.push(`${prop}:${nilai} -> var(--${tok})`);
  }
  return temuan;
}

function hitung(sumber) {
  const kategori = { jarak: 0, huruf: 0, radius: 0, lain: 0 };
  for (const { prop } of sisir(sumber)) {
    if (prop === 'font-size') kategori.huruf++;
    else if (/^(padding|margin|gap|row-gap|column-gap|grid-gap)/.test(prop)) kategori.jarak++;
    else if (/border-radius$/.test(prop)) kategori.radius++;
    else kategori.lain++;
  }
  return kategori;
}

(async () => {
  await test('setiap nilai lepas yang punya token sekeluarga sudah memakai var(--token)', () => {
    const temuan = pelanggaran(css);
    assert.deepStrictEqual(temuan, [], `nilai lepas yang seharusnya memakai token: ${temuan.slice(0, 12).join(', ')}`);
  });

  await test('token skala hanya didefinisikan sekali di :root (aman untuk tiga blok tema)', () => {
    const { hasil } = nilaiToken(css);
    const wajib = ['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7',
      '--fs-2xs', '--fs-xs', '--fs-sm', '--fs-md', '--fs-lg', '--fs-xl', '--fs-2xl',
      '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--tap-min'];
    for (const nama of wajib) {
      assert.ok(hasil[nama.replace(/^--/, '')], `token ${nama} wajib ada`);
      assert.equal(hasil[nama.replace(/^--/, '')].length, 1, `${nama} wajib didefinisikan tepat sekali (jangan per tema)`);
    }
    // Cek nilai ulang: token skala harus sama dengan nilai yang dipakai pada rekor putaran 13.
    const nilai = Object.fromEntries(Object.entries(hasil).filter(([n]) => /^(space|fs|radius|tap)/.test(n)).map(([n, v]) => ['--' + n, v[0]]));
    assert.equal(nilai['--space-2'], '8px'); assert.equal(nilai['--space-3'], '12px'); assert.equal(nilai['--space-4'], '16px');
    assert.equal(nilai['--fs-sm'], '12px'); assert.equal(nilai['--fs-md'], '14px'); assert.equal(nilai['--fs-2xs'], '10px');
    assert.equal(nilai['--radius-sm'], '10px'); assert.equal(nilai['--radius-md'], '13px'); assert.equal(nilai['--radius-lg'], '18px');
    assert.equal(nilai['--tap-min'], '44px');
  });

  await test('sasaran sentuh 44 px tidak ditulis lepas lagi (min-height/height/width/min-width)', () => {
    const lepas = sisir(css).filter((x) => ['min-height', 'height', 'width', 'min-width'].includes(x.prop) && x.nilai === '44px');
    assert.deepStrictEqual(lepas, [], 'ukuran sasaran sentuh 44px harus memakai var(--tap-min)');
  });

  await test('jumlah nilai lepas tidak naik dari rekor putaran 13', () => {
    const kini = hitung(css);
    for (const [k, v] of Object.entries(REKOR)) {
      assert.ok(kini[k] <= v, `nilai lepas kategori ${k} naik: ${kini[k]} > rekor ${v}`);
    }
    // Angka nyata juga dicetak supaya penurunan terlihat di log CI.
    console.log(`    nilai lepas kini: jarak ${kini.jarak} (rekor ${REKOR.jarak}), huruf ${kini.huruf} (rekor ${REKOR.huruf}), radius ${kini.radius} (rekor ${REKOR.radius})`);
  });

  await test('penjaga benar-benar bisa gagal (uji negatif)', () => {
    const contoh = '*{box-sizing:border-box}\n.btn{padding:12px 14px;font-size:12px;border-radius:10px;min-height:44px;box-shadow:0 4px 12px rgba(0,0,0,.2);transition:background .15s ease;}\n:root{--space-3: 12px; --fs-sm: 12px; --radius-sm: 10px; --tap-min: 44px; --dur-fast: .15s;}';
    const temuan = pelanggaran(contoh);
    for (const pola of ['padding:12px -> var(--space-3)', 'font-size:12px -> var(--fs-sm)', 'border-radius:10px -> var(--radius-sm)', 'min-height:44px -> var(--tap-min)', 'transition:.15s -> var(--dur-fast)']) {
      assert.ok(temuan.includes(pola), `seharusnya tertangkap: ${pola} (temuan: ${temuan.join(', ')})`);
    }
    assert.ok(!temuan.some((t) => t.startsWith('box-shadow')), 'box-shadow tidak boleh ditandai: tokennya beda per tema');
    assert.ok(!temuan.some((t) => t.startsWith('padding:14px')), 'nilai tanpa token sekeluarga tidak boleh ditandai');
    const probe = css + '\n.probe-token{font-size:12px;padding:12px;}';
    const temuanBerkas = pelanggaran(probe);
    assert.ok(temuanBerkas.includes('font-size:12px -> var(--fs-sm)'), 'nilai lepas baru di berkas nyata harus tertangkap');
    assert.ok(temuanBerkas.includes('padding:12px -> var(--space-3)'), 'nilai jarak lepas baru di berkas nyata harus tertangkap');
    assert.equal(pelanggaran(probe).length, temuanBerkas.length, 'penjaga harus stabil (bukan sekali lulus lalu berubah)');
  });

  console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();
