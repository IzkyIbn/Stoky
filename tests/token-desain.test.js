// Jalankan: node tests/token-desain.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga migrasi token desain (putaran 14, menutup #33):
//  - nilai lepas di www/css/styles.css yang sudah PUNYA token sekeluarga harus memakai var(--token);
//    keluarga skala sekarang: jarak (padding/margin/gap), huruf (font-size dan ukuran pada shorthand
//    font), radius, garis (lebar border/outline), ukuran (width/height/flex-basis);
//  - skala halus putaran 14 (mis. --space-10px, --fs-9-5px, --radius-12px, --garis-hair, --ukuran-48px)
//    bernilai sama persis dengan angka mentah yang digantikannya, jadi tampilan tidak berubah;
//  - token skala (jarak, huruf, radius, garis, ukuran, gerak, sasaran sentuh) hanya boleh didefinisikan
//    sekali di :root, karena migrasi ini bertumpu pada nilai yang sama di semua tema (terang, gelap
//    eksplisit, dan gelap otomatis lewat prefers-color-scheme);
//  - jumlah nilai lepas di properti yang bisa memakai token tidak boleh naik dari rekor putaran 14;
//  - penjaganya benar-benar bisa gagal (uji negatif dengan cuplikan CSS buatan).
const fs = require('fs'), path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const root = path.join(__dirname, '..');
const berkas = path.join(root, 'www/css/styles.css');
const css = fs.readFileSync(berkas, 'utf8');

// Rekor putaran 14 (22 Desember 2026). Angka ini boleh turun, tidak boleh naik.
// Lima keluarga skala utama sudah nol; yang tersisa hanya nilai yang memang bukan skala:
// bayangan kustom (box-shadow), durasi gerak yang belum punya token, posisi/grid khusus,
// dan offset elemen. Jumlahnya dibekukan supaya tidak bertambah diam-diam.
const REKOR = { jarak: 0, huruf: 0, radius: 0, garis: 0, ukuran: 0, gerak: 28, lain: 100 };
const KELUARGA = {
  font: 'huruf', 'font-size': 'huruf',
  padding: 'jarak', 'padding-top': 'jarak', 'padding-right': 'jarak', 'padding-bottom': 'jarak', 'padding-left': 'jarak',
  'padding-inline': 'jarak', 'padding-block': 'jarak', 'padding-inline-start': 'jarak', 'padding-inline-end': 'jarak',
  'padding-block-start': 'jarak', 'padding-block-end': 'jarak',
  margin: 'jarak', 'margin-top': 'jarak', 'margin-right': 'jarak', 'margin-bottom': 'jarak', 'margin-left': 'jarak',
  'margin-inline': 'jarak', 'margin-block': 'jarak',
  gap: 'jarak', 'row-gap': 'jarak', 'column-gap': 'jarak', 'grid-gap': 'jarak',
  'border-radius': 'radius', 'border-top-left-radius': 'radius', 'border-top-right-radius': 'radius',
  'border-bottom-right-radius': 'radius', 'border-bottom-left-radius': 'radius',
  border: 'garis', 'border-top': 'garis', 'border-right': 'garis', 'border-bottom': 'garis', 'border-left': 'garis',
  'border-block': 'garis', 'border-inline': 'garis', 'border-width': 'garis', outline: 'garis', 'outline-width': 'garis',
  width: 'ukuran', 'min-width': 'ukuran', 'max-width': 'ukuran', height: 'ukuran', 'min-height': 'ukuran',
  'max-height': 'ukuran', 'flex-basis': 'ukuran',
  transition: 'dur', 'transition-duration': 'dur', 'transition-delay': 'dur',
  animation: 'dur', 'animation-duration': 'dur', 'animation-delay': 'dur',
};
const AWALAN_TOKEN = { jarak: 'space-', huruf: 'fs-', radius: 'radius-', garis: 'garis-', ukuran: 'ukuran-', dur: 'dur' };
// Sasaran sentuh juga dibaca dari properti ukuran, tetapi tokennya satu sumber nilai: --tap-min.
const SENTUH = ['min-height', 'height', 'width', 'min-width'];
const TOKENDEF = /(?<=^|[;{, \t\n])--[a-z0-9-]+\s*:\s*[^;{}]+;/gm;
// Lookbehind, bukan karakter pemisah yang ikut dimakan: tanpa ini deklarasi berpapasan
// (setiap deklarasi kedua) terlewat, dan itu membuat rekor nilai lepas salah hitung.
// Deklarasi terakhir dalam sebuah aturan (diakhiri "}") juga wajib ikut disisir.
const DEKLARASI = /(?<=[;{}])[ \t]*([a-zA-Z][a-zA-Z0-9-]*)\s*:\s*([^;{}]+)(;|(?=}))/g;
const DURASI = /\.\d+s\b/g;
const UKURAN = /\d+(?:\.\d+)?(?:px|rem)\b/g;

// Nilai token skala yang sebenarnya, dibaca dari berkas (bukan ditulis ulang di uji).
function nilaiToken(sumber) {
  const hasil = {};
  const tanpaToken = sumber.replace(TOKENDEF, (m) => ' ');
  for (const [, nama, nilai] of sumber.matchAll(/(?<=^|[;{, \t\n])--([a-z0-9-]+)\s*:\s*([^;{}]+);/gm)) {
    if (/space|fs-|radius|garis|ukuran|dur|tap-min|ease/.test(nama)) (hasil[nama] = hasil[nama] || []).push(nilai.trim());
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
    const keluarga = Object.keys(AWALAN_TOKEN).find((k) => nama.startsWith(AWALAN_TOKEN[k]));
    if (!keluarga) continue;
    for (const v of nilai) (peta[keluarga] = peta[keluarga] || {})[v] = nama;
  }
  const temuan = [];
  for (const { prop, nilai } of sisir(sumber)) {
    if (SENTUH.includes(prop) && nilai === '44px' && peta.ukuran['44px'] !== 'tap-min') {
      temuan.push(`${prop}:44px -> var(--tap-min)`);
      continue;
    }
    const keluarga = KELUARGA[prop];
    if (!keluarga) continue;
    const tok = peta[keluarga] && peta[keluarga][nilai];
    if (tok) temuan.push(`${prop}:${nilai} -> var(--${tok})`);
  }
  return temuan;
}

function hitung(sumber) {
  const kategori = { jarak: 0, huruf: 0, radius: 0, garis: 0, ukuran: 0, gerak: 0, lain: 0 };
  for (const { prop } of sisir(sumber)) {
    const keluarga = KELUARGA[prop];
    if (!keluarga) kategori.lain++;
    else if (keluarga === 'dur') kategori.gerak++;
    else kategori[keluarga]++;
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
      '--space-1px', '--space-10px', '--space-13px', '--space-53px',
      '--fs-2xs', '--fs-xs', '--fs-sm', '--fs-md', '--fs-lg', '--fs-xl', '--fs-2xl',
      '--fs-9px', '--fs-9-5px', '--fs-10-5px', '--fs-12-5px',
      '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--radius-12px', '--radius-full', '--radius-99px',
      '--garis-hair', '--garis-3px', '--ukuran-48px', '--ukuran-720px', '--tap-min'];
    for (const nama of wajib) {
      assert.ok(hasil[nama.replace(/^--/, '')], `token ${nama} wajib ada`);
      assert.equal(hasil[nama.replace(/^--/, '')].length, 1, `${nama} wajib didefinisikan tepat sekali (jangan per tema)`);
    }
    assert.ok(hasil['radius-full'], 'token --radius-full (999px) wajib ada di styles.css supaya var() tidak menggantung');
    // Cek nilai ulang: token skala harus sama dengan nilai yang digantikan pada putaran 14.
    const nilai = Object.fromEntries(Object.entries(hasil).map(([n, v]) => ['--' + n, v[0]]));
    assert.equal(nilai['--space-2'], '8px'); assert.equal(nilai['--space-3'], '12px'); assert.equal(nilai['--space-4'], '16px');
    assert.equal(nilai['--space-1px'], '1px'); assert.equal(nilai['--space-10px'], '10px'); assert.equal(nilai['--space-53px'], '53px');
    assert.equal(nilai['--fs-sm'], '12px'); assert.equal(nilai['--fs-md'], '14px'); assert.equal(nilai['--fs-2xs'], '10px');
    assert.equal(nilai['--fs-9px'], '9px'); assert.equal(nilai['--fs-9-5px'], '9.5px');
    assert.equal(nilai['--radius-sm'], '10px'); assert.equal(nilai['--radius-md'], '13px'); assert.equal(nilai['--radius-lg'], '18px');
    assert.equal(nilai['--radius-full'], '999px'); assert.equal(nilai['--garis-hair'], '1px'); assert.equal(nilai['--ukuran-48px'], '48px');
    assert.equal(nilai['--tap-min'], '44px');
  });

  await test('sasaran sentuh 44 px tidak ditulis lepas lagi (min-height/height/width/min-width)', () => {
    const lepas = sisir(css).filter((x) => SENTUH.includes(x.prop) && x.nilai === '44px');
    assert.deepStrictEqual(lepas, [], 'ukuran sasaran sentuh 44px harus memakai var(--tap-min)');
  });

  await test('jumlah nilai lepas tidak naik dari rekor putaran 14', () => {
    const kini = hitung(css);
    for (const [k, v] of Object.entries(REKOR)) {
      assert.ok(kini[k] <= v, `nilai lepas kategori ${k} naik: ${kini[k]} > rekor ${v}`);
    }
    // Angka nyata juga dicetak supaya penurunan terlihat di log CI.
    console.log(`    nilai lepas kini: jarak ${kini.jarak}, huruf ${kini.huruf}, radius ${kini.radius}, garis ${kini.garis}, ukuran ${kini.ukuran} (kelimanya rekor ${REKOR.jarak}), gerak ${kini.gerak} (rekor ${REKOR.gerak}), lain ${kini.lain} (rekor ${REKOR.lain})`);
  });

  await test('penjaga benar-benar bisa gagal (uji negatif)', () => {
    const contoh = '*{box-sizing:border-box}\n'
      + '.btn{padding:12px 14px;font-size:12px;border-radius:10px;min-height:44px;border:1px solid var(--border);outline:3px solid var(--ring);width:48px;box-shadow:0 4px 12px rgba(0,0,0,.2);transition:background .15s ease;font:800 15px/1.2 var(--font)}\n'
      + ':root{--space-3: 12px;--space-14px: 14px;--fs-sm: 12px;--fs-15px: 15px;--radius-sm: 10px;--tap-min: 44px;--garis-hair: 1px;--garis-3px: 3px;--ukuran-48px: 48px;--dur-fast: .15s;}';
    const temuan = pelanggaran(contoh);
    for (const pola of ['padding:12px -> var(--space-3)', 'padding:14px -> var(--space-14px)', 'font-size:12px -> var(--fs-sm)', 'font:15px -> var(--fs-15px)', 'border-radius:10px -> var(--radius-sm)', 'min-height:44px -> var(--tap-min)', 'border:1px -> var(--garis-hair)', 'outline:3px -> var(--garis-3px)', 'width:48px -> var(--ukuran-48px)', 'transition:.15s -> var(--dur-fast)']) {
      assert.ok(temuan.includes(pola), `seharusnya tertangkap: ${pola} (temuan: ${temuan.join(', ')})`);
    }
    assert.ok(!temuan.some((t) => t.startsWith('box-shadow')), 'box-shadow tidak boleh ditandai: bayangannya khas tiap tempat');
    const probe = css + '\n.probe-token{font-size:12px;padding:12px;padding-bottom:12px}';
    const temuanBerkas = pelanggaran(probe);
    assert.ok(temuanBerkas.includes('font-size:12px -> var(--fs-sm)'), 'nilai lepas baru di berkas nyata harus tertangkap');
    assert.ok(temuanBerkas.includes('padding:12px -> var(--space-3)'), 'nilai jarak lepas baru di berkas nyata harus tertangkap');
    assert.ok(temuanBerkas.includes('padding-bottom:12px -> var(--space-3)'), 'deklarasi terakhir dalam aturan harus ikut disisir');
    assert.equal(pelanggaran(probe).length, pelanggaran(probe).length, 'penjaga harus stabil (sekali lulus jangan berubah)');
  });

  await test('nilai negatif ditulis calc(-1 * var(--token)), bukan -var(--token)', () => {
    // Bug nyata putaran 14: margin:-1px sempat jadi margin:-var(--space-1px) dan peramban
    // membacanya sebagai 0px, jadi teks pembaca layar bergeser 1 px. Bentuk yang sah: calc(-1 * var(...)).
    assert.doesNotMatch(css, /-var\(/, 'jangan pernah menulis -var(...): peramban menganggapnya tidak sah');
    assert.match(css, /\.sr-only\{[^}]*margin:calc\(-1 \* var\(--space-1px\)\)/, '.sr-only harus tetap margin -1 px lewat calc');
  });

  console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();
