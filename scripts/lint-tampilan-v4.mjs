// Penjaga perombakan tampilan v4 "Gelap Biru-Teal" - Stoky.
//
// Berkas ini menjaga kesepakatan lapisan baru www/css/neo-v4.css supaya perombakan tidak
// diam-diam merusak nilai yang sudah dikunci uji lain:
//   1. Bentuk berkas: kurung seimbang, tanpa tab mentah, tanpa spasi akhir baris.
//   2. Urutan lapisan: neo-v4 dimuat SESUDAH neo-v3 (dan sesudah styles.css + neo-v2), tepat
//      sekali, dan setiap berkas www/js tetap terdaftar tepat sekali di index.html.
//   3. Nilai terkunci tidak ditulis ulang: token aksen, warna tombol utama, dan kepekatan kaca
//      (--accent, --accent-2, --accent-strong, --btn-primary-bg/-hover/-fg, --frost,
//      --frost-strong, --glass, --kaca-a, --kaca-skala, --kaca-permukaan) hanya boleh dibaca.
//   4. Permukaan terkunci tidak disentuh: .topbar, .rail, dan .bottom-nav memakai kepekatan dan
//      kekuatan buramnya sendiri (audit kaca & warna), jadi lapisan v4 hanya boleh menambah tepi
//      dan bayangan, bukan background atau backdrop-filter.
//   5. Ubin KPI, kartu terbuka, dan kartu hasil pencarian tetap tanpa buram kaca (kriteria
//      penerimaan issue #35).
//   6. Cincin progres distribusi ada: kelas .health-ring di CSS, id healthRing di index.html,
//      dan penulisan --v4-ring-aman (dengan nilai cadangan) di www/js/03-inventory.js.
//   7. Gerak: ada animasi penuh untuk prefers-reduced-motion: no-preference, dimatikan untuk
//      prefers-reduced-motion: reduce, ada penyangga @supports untuk perangkat tanpa buram kaca
//      (WebView lama / minSdk 22), dan ada aturan cetak.
//   8. package.json dan CI benar-benar menjalankan uji serta lint lapisan v4.
//
// Jalankan dari akar repo: node scripts/lint-tampilan-v4.mjs

import fs from 'node:fs';
import path from 'node:path';

// Token dan permukaan yang dikunci uji lain. Lapisan v4 hanya boleh membacanya.
const TOKEN_DIKUNCI = [
  '--accent', '--accent-2', '--accent-strong', '--accent-soft', '--accent-border', '--accent-contrast',
  '--btn-primary-bg', '--btn-primary-bg-hover', '--btn-primary-fg',
  '--frost', '--frost-strong', '--glass', '--kaca-a', '--kaca-skala', '--kaca-permukaan',
];
const PERMUKAAN_DIKUNCI = ['.topbar', '.rail', '.bottom-nav'];
const KARTU_TANPA_BURAM = ['.kpi-tile', '.card-open', '.search-result-card'];
// Permukaan yang memakai kaca pilihan pengguna: warna kacanya wajib dipertahankan.
const PERMUKAAN_KACA = ['.card', '.dash-strip', '.settings-card', '.suggest-group', '.folder-group',
  '.smart-snapshot', '.smart-metric', '.health-bar-card', '.modal'];
const SIFAT_TERKUNCI = /(backdrop-filter|background|background-color)\s*:/;
// Token yang ditulis saat aplikasi jalan (bukan di CSS), jadi nilai cadangannya wajib ada.
const TOKEN_RUNTIME = ['--v4-ring-aman'];

const kumpulanAturan = (css) => {
  const bersih = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const hasil = [];
  const pola = /([^{}]*)\{([^{}]*)\}/g;
  let cocok;
  while ((cocok = pola.exec(bersih)) !== null) {
    const prelude = cocok[1].trim();
    hasil.push({ prelude, selector: prelude.includes('@') ? '' : prelude, body: cocok[2] });
  }
  return hasil;
};

const bagianSelektor = (selector) => selector.split(',').map((b) => b.trim()).filter(Boolean);

// Sasaran terakhir satu selektor: bagian sesudah spasi terakhir di luar tanda kurung, dengan
// seluruh kelas semu (:not(...), :hover, ::before) dibuang.
const sasaranAkhir = (bagian) => {
  let dalam = 0;
  let pisah = -1;
  for (let i = 0; i < bagian.length; i++) {
    const k = bagian[i];
    if (k === '(') dalam++;
    else if (k === ')') dalam--;
    else if (k === ' ' && dalam === 0) pisah = i;
  }
  const akhir = pisah >= 0 ? bagian.slice(pisah + 1) : bagian;
  return akhir.replace(/:[\w-]+(\([^()]*(\([^()]*\))?[^()]*\))?/g, '').trim();
};

const punyaPseudoElemen = (bagian) => /::/.test(bagian);

const temuanPermukaan = (aturan, daftar) => {
  const temuan = [];
  for (const r of aturan) {
    if (!r.selector || !SIFAT_TERKUNCI.test(r.body)) continue;
    for (const bagian of bagianSelektor(r.selector)) {
      if (punyaPseudoElemen(bagian)) continue;
      if (daftar.includes(sasaranAkhir(bagian))) temuan.push(`${bagian} -> ${r.body.trim().slice(0, 60)}`);
    }
  }
  return temuan;
};

export const periksaTampilanV4 = (opsi = {}) => {
  const akar = opsi.akar || process.cwd();
  const teks = opsi.teks || {};
  const baca = (berkas) => (typeof teks[berkas] === 'string' ? teks[berkas] : fs.readFileSync(path.join(akar, berkas), 'utf8'));
  const temuan = [];
  const periksa = (nama, kondisi, pesan) => { if (!kondisi) temuan.push({ nama, pesan: pesan || 'tidak sesuai' }); };

  const css4 = baca('www/css/neo-v4.css');
  const html = baca('www/index.html');
  const inv = baca('www/js/03-inventory.js');
  const paket = baca('package.json');
  const ci = baca('.github/workflows/ci-stages.yml');
  const aturan = kumpulanAturan(css4);

  // 1. Bentuk berkas.
  periksa('kurung neo-v4 seimbang', css4.split('{').length === css4.split('}').length,
    `buka=${css4.split('{').length} tutup=${css4.split('}').length}`);
  periksa('neo-v4 bersih dari tab dan spasi akhir baris',
    !/\t/.test(css4) && !/[ \t]+\n/.test(css4), 'hapus tab mentah dan spasi di akhir baris');

  // 2. Urutan dan jumlah pemuatan lapisan.
  const posisi = {
    css: html.indexOf('css/styles.css'),
    v2: html.indexOf('css/neo-v2.css'),
    v3: html.indexOf('css/neo-v3.css'),
    v4: html.indexOf('css/neo-v4.css'),
  };
  periksa('lapisan neo-v4 dimuat sesudah neo-v3',
    posisi.v4 > posisi.v3 && posisi.v3 > posisi.v2 && posisi.v2 > posisi.css,
    `styles=${posisi.css} v2=${posisi.v2} v3=${posisi.v3} v4=${posisi.v4}`);
  periksa('lapisan neo-v4 dimuat tepat sekali',
    (html.match(/css\/neo-v4\.css/g) || []).length === 1, 'jumlah rujukan neo-v4.css di index.html tidak sama dengan satu');
  const berkasJs = fs.readdirSync(path.join(akar, 'www/js')).filter((f) => f.endsWith('.js'));
  const belumTerdaftar = berkasJs.filter((f) => (html.match(new RegExp(`src="js/${f.replace('.', '\\.')}"`, 'g')) || []).length !== 1);
  periksa('setiap berkas www/js terdaftar tepat sekali di index.html', belumTerdaftar.length === 0, belumTerdaftar.join(', '));

  // 3. Token terkunci hanya dibaca, tidak ditulis ulang.
  const tokenDitulis = TOKEN_DIKUNCI.filter((t) => new RegExp(`\\${t}\\s*:`).test(css4));
  periksa('neo-v4 tidak menulis ulang token aksen/kepekatan kaca yang dikunci',
    tokenDitulis.length === 0, `token ditulis ulang: ${tokenDitulis.join(', ')}`);
  periksa('neo-v4 membaca token gradasi tombol utama untuk tombol tengah',
    /--v4-grad-fab:\s*var\(--btn-primary-bg\)/.test(css4) && /--v4-fab-fg:\s*var\(--btn-primary-fg\)/.test(css4),
    'token gradasi/warna tombol tengah belum mengacu ke nilai yang diuji');

  // 4. Permukaan terkunci (kepala, rel samping, bilah bawah) tidak disentuh.
  const permukaanDisentuh = temuanPermukaan(aturan, PERMUKAAN_DIKUNCI);
  periksa('neo-v4 tidak mengubah background/backdrop-filter kepala, rel, dan bilah bawah',
    permukaanDisentuh.length === 0, permukaanDisentuh.join(' | '));
  periksa('neo-v4 tetap menambah tepi dan bayangan untuk kepala, rel, dan bilah bawah',
    /\{border-radius:var\(--v4-radius-card\)\}/.test(css4)
      && /\.bottom-nav\{[^}]*border-radius:var\(--v4-radius-hero\)[^}]*box-shadow/.test(css4)
      && /\.topbar::after\{/.test(css4),
    'tepi/bayangan kepala, rel, atau bilah bawah belum lengkap');

  // 5. Kartu yang wajib tetap pekat.
  const buramTerlarang = [];
  for (const r of aturan) {
    if (!r.selector || !/backdrop-filter\s*:\s*(?!none)/.test(r.body)) continue;
    for (const bagian of bagianSelektor(r.selector)) {
      const akhir = sasaranAkhir(bagian);
      if (KARTU_TANPA_BURAM.includes(akhir)) buramTerlarang.push(bagian);
    }
  }
  periksa('ubin KPI, kartu terbuka, dan kartu hasil pencarian tetap tanpa buram kaca',
    buramTerlarang.length === 0, buramTerlarang.join(' | '));
  periksa('aturan kartu kaca mengecualikan ubin KPI, kartu terbuka, dan kartu hasil pencarian',
    /\.card:not\(\.kpi-tile\):not\(\.card-open\):not\(\.search-result-card\)/.test(css4),
    'pengucualian kartu kaca belum lengkap');
  periksa('kartu yang tembus kaca tetap memakai token permukaan pilihan pengguna',
    /background:var\(--kaca-permukaan\)/.test(css4), 'kartu kaca tidak memakai --kaca-permukaan');
  periksa('kekuatan buram kartu v4 ikut pengaturan kaca pengguna',
    /backdrop-filter:blur\(calc\(var\(--v4-buram-kartu\) \* var\(--kaca-skala\)\)\)/.test(css4),
    'buram kartu v4 tidak mengikuti --kaca-skala');

  // Singkatan `background` menimpa warna kaca sekaligus. Kartu kaca tidak boleh kehilangannya.
  const kacaHilang = [];
  for (const r of aturan) {
    if (!r.selector || !/(^|;|\s)background\s*:(?![\w-])/.test(r.body)) continue;
    if (/var\(--kaca-permukaan\)/.test(r.body)) continue;
    for (const bagian of bagianSelektor(r.selector)) {
      if (punyaPseudoElemen(bagian)) continue;
      if (PERMUKAAN_KACA.includes(sasaranAkhir(bagian))) kacaHilang.push(bagian);
    }
  }
  periksa('kartu kaca tidak kehilangan warna kaca pilihan pengguna karena singkatan background',
    kacaHilang.length === 0, kacaHilang.join(' | '));
  periksa('strip dasbor memakai warna kaca pilihan pengguna dengan gradasi sebagai lapisan terpisah',
    /background-color:var\(--kaca-permukaan\)/.test(css4) && /background-image:var\(--v4-air\), var\(--v4-grad-hero\)/.test(css4),
    'strip dasbor belum memakai warna kaca + gradasi terpisah');

  // 6. Cincin progres distribusi.
  const aturanCincin = aturan.find((r) => r.selector === '.health-ring');
  periksa('kelas .health-ring ada di neo-v4', aturanCincin !== undefined, 'kelas .health-ring tidak ditemukan');
  periksa('cincin memakai conic-gradient dengan nilai progres runtime',
    aturanCincin !== undefined
      && /conic-gradient/.test(aturanCincin.body)
      && /var\(--v4-ring-aman,\s*0%\)/.test(aturanCincin.body),
    '.health-ring belum memakai conic-gradient dengan --v4-ring-aman bernilai cadangan');
  periksa('cincin punya lubang di tengah lewat mask',
    aturanCincin !== undefined && /-webkit-mask:radial-gradient/.test(aturanCincin.body) && /mask:radial-gradient/.test(aturanCincin.body),
    'mask cincin belum lengkap');
  periksa('kartu kesehatan stok menyusun cincin dan bilah tanpa markup bersarang',
    /\.health-bar-card\{[^}]*grid-template-areas:/.test(css4)
      && /\.health-bar-card \.seg-track\{grid-area:track/.test(css4),
    'tata letak kartu kesehatan stok belum sesuai');
  periksa('id healthRing ada di index.html', /id="healthRing"/.test(html), 'id healthRing tidak ada di index.html');
  periksa('skrip stok menulis nilai cincin ke --v4-ring-aman',
    /setProperty\('--v4-ring-aman'/.test(inv) && /amanPct/.test(inv), 'skrip stok belum menulis --v4-ring-aman');
  periksa('teks "x% aman" tetap ditulis dari nilai yang sama dengan cincin',
    /const amanPct = items\.length \? Math\.round\(\(ok \/ total\) \* 100\) : 0;/.test(inv)
      && /\$\('healthText'\)\.textContent = `\$\{amanPct\}% aman`;/.test(inv),
    'teks persen aman tidak lagi memakai satu hitungan dengan cincin');
  periksa('elemen cincin ditandai hiasan supaya pembaca layar tidak dobel',
    /id="healthRing"[^>]*aria-hidden="true"/.test(html), 'healthRing belum aria-hidden');

  // 7. Gerak, penyangga perangkat lama, dan cetak.
  periksa('animasi penuh dijalankan hanya saat gerak diizinkan',
    /@media \(prefers-reduced-motion: no-preference\)/.test(css4) && /@keyframes v4-pop/.test(css4),
    'blok animasi penuh belum ada');
  periksa('animasi dan transisi dimatikan saat gerak dikurangi',
    /@media \(prefers-reduced-motion: reduce\)/.test(css4) && /animation:none/.test(css4),
    'blok gerak hemat belum ada');
  periksa('ada penyangga permukaan pekat untuk perangkat tanpa buram kaca',
    /@supports not \(\(-webkit-backdrop-filter: blur\(2px\)\) or \(backdrop-filter: blur\(2px\)\)\)/.test(css4)
      && /backdrop-filter:none/.test(css4),
    'penyangga @supports belum ada');
  periksa('aturan cetak mematikan buram dan cahaya',
    /@media print/.test(css4) && /@media print[\s\S]*backdrop-filter:none/.test(css4),
    'aturan cetak belum lengkap');
  periksa('neo-v4 tidak menghapus tanda fokus',
    !/:focus[^{}]*\{[^}]*outline:\s*(none|0)/.test(css4), 'tanda fokus tidak boleh dihapus');
  periksa('neo-v4 tidak memakai gulir halus global',
    !/scroll-behavior:\s*smooth/.test(css4), 'gulir halus global dilarang karena mengganggu uji ketukan');

  // 8. Setiap var() punya definisi atau nilai cadangan.
  const didefinisikan = new Set();
  for (const berkas of ['www/css/styles.css', 'www/css/neo-v2.css', 'www/css/neo-v3.css', 'www/css/neo-v4.css']) {
    for (const m of baca(berkas).matchAll(/(--[a-z0-9-]+)\s*:/g)) didefinisikan.add(m[1]);
  }
  const tanpaDefinisi = [...new Set([...css4.matchAll(/var\((--[a-z0-9-]+)([^)]*)\)/g)]
    .filter((m) => !didefinisikan.has(m[1]) && !m[2].includes(',') && !TOKEN_RUNTIME.includes(m[1]))
    .map((m) => m[1]))];
  periksa('setiap var() di neo-v4 punya definisi atau nilai cadangan',
    tanpaDefinisi.length === 0, tanpaDefinisi.join(', '));
  periksa('token runtime cincin punya nilai cadangan di CSS',
    TOKEN_RUNTIME.every((t) => new RegExp(`var\\(\\${t},\\s*0%\\)`).test(css4)),
    'nilai cadangan cincin tidak ada');

  // 9. Kelas yang dipakai neo-v4 benar-benar ada di sumber aplikasi (tidak ada selektor mati).
  const kelasDipakai = new Set();
  for (const r of aturan) for (const m of r.selector.matchAll(/\.[A-Za-z0-9_-]+/g)) kelasDipakai.add(m[0].slice(1));
  let sumberKelas = html;
  const berkasSumber = ['www/js', 'www/css'].flatMap((folder) => fs.readdirSync(path.join(akar, folder))
    .map((f) => `${folder}/${f}`)
    .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
    .filter((f) => !f.includes('neo-v4')));
  for (const berkas of berkasSumber) sumberKelas += baca(berkas);
  const kelasHilang = [...kelasDipakai].filter((k) => !sumberKelas.includes(k));
  periksa('kelas yang dipakai neo-v4 ada di index.html, skrip, atau lapisan lain',
    kelasHilang.length === 0, kelasHilang.join(', '));

  // 10. Pilihan awal tetap aman, tanpa kunci rahasia.
  periksa('pilihan awal tampilan di index.html tetap sedang + biru + ikut sistem',
    /<html[^>]*data-theme="system"[^>]*data-kaca="sedang"[^>]*data-warna="biru"/.test(html)
      || /<html[^>]*data-kaca="sedang"[^>]*data-warna="biru"/.test(html),
    'pilihan awal kaca/warna/tema tidak sesuai');
  periksa('lapisan v4 tidak menyimpan kunci rahasia',
    !/(token|apikey|api_key|secret|password)\s*[:=]\s*['"][^'"]{8,}/i.test(css4), 'ada nilai rahasia tertulis di CSS');

  // 11. Uji dan lint lapisan v4 benar-benar dijalankan.
  periksa('package.json menjalankan uji tampilan v4',
    /tests\/tampilan-v4\.test\.js/.test(paket), 'uji tampilan v4 belum terdaftar di package.json');
  periksa('package.json menjalankan lint tampilan v4',
    /scripts\/lint-tampilan-v4\.mjs/.test(paket), 'lint tampilan v4 belum terdaftar di package.json');
  periksa('CI menjalankan lint tampilan v4',
    /scripts\/lint-tampilan-v4\.mjs/.test(ci), 'lint tampilan v4 belum dipanggil di CI');

  return temuan;
};

const langsung = process.argv[1] && path.resolve(process.argv[1]).endsWith('lint-tampilan-v4.mjs');
if (langsung) {
  const temuan = periksaTampilanV4();
  if (temuan.length) {
    for (const t of temuan) console.log(`GAGAL  ${t.nama} -> ${t.pesan}`);
    console.log(`\n${temuan.length} temuan`);
    process.exit(1);
  }
  console.log('LULUS  kesepakatan perombakan tampilan v4 "Gelap Biru-Teal" sesuai');
  console.log('\n0 temuan');
}
