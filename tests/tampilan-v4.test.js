// Jalankan: node tests/tampilan-v4.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga perombakan tampilan v4 "Gelap Biru-Teal":
//  - kesepakatan lapisan www/css/neo-v4.css lolos seluruh pemeriksaan scripts/lint-tampilan-v4.mjs;
//  - lapisan v4 dimuat sesudah semua lapisan lama dan hanya sekali, dan setiap berkas www/js tetap
//    terdaftar tepat sekali di index.html;
//  - cincin distribusi kesehatan stok punya jalur hidup lengkap: elemen di index.html, kelas di CSS,
//    dan penulisan --v4-ring-aman di skrip stok, dengan satu hitungan untuk teks dan cincin;
//  - permukaan yang dikunci audit kaca & warna (kepala, rel samping, bilah bawah) serta kartu yang
//    wajib pekat (ubin KPI, kartu terbuka, kartu hasil pencarian) tidak diberi buram kaca;
//  - setiap var() token --v4-* punya definisi di lapisan v4, dan setiap kelas yang dipakai
//    benar-benar ada di index.html, skrip, atau lapisan css lain (tidak ada selektor mati);
//  - gerak penuh tersedia saat diizinkan, dimatikan saat dikurangi, dan ada penyangga perangkat
//    tanpa buram kaca serta aturan cetak.
const fs = require('fs'), path = require('path'), assert = require('assert');
const { execFileSync } = require('child_process');
let pass = 0, fail = 0;
const test = (name, fn) => {
  try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); }
};

const root = path.join(__dirname, '..');
const baca = (berkas) => fs.readFileSync(path.join(root, berkas), 'utf8');
const css4 = baca('www/css/neo-v4.css');
const html = baca('www/index.html');
const inv = baca('www/js/03-inventory.js');
const bersih = css4.replace(/\/\*[\s\S]*?\*\//g, '');

// Aturan css sederhana: prelude -> body, tanpa memperhatikan media/supports yang membungkusnya.
const aturan = (() => {
  const hasil = [];
  const pola = /([^{}]*)\{([^{}]*)\}/g;
  let c;
  while ((c = pola.exec(bersih)) !== null) {
    const pre = c[1].trim();
    hasil.push({ selector: pre.includes('@') ? '' : pre, body: c[2] });
  }
  return hasil;
})();
const bagianSelektor = (selector) => selector.split(',').map((b) => b.trim()).filter(Boolean);

console.log('Perombakan tampilan v4 "Gelap Biru-Teal"');

test('lint-tampilan-v4 lulus tanpa temuan', () => {
  const keluaran = execFileSync(process.execPath, ['scripts/lint-tampilan-v4.mjs'], { cwd: root, encoding: 'utf8' });
  assert.ok(/0 temuan/.test(keluaran), 'lint melaporkan temuan: ' + keluaran.trim());
  assert.ok(/LULUS/.test(keluaran), 'lint tidak melaporkan LULUS');
});

test('lapisan neo-v4 dimuat sesudah neo-v3 dan hanya sekali', () => {
  const pos = ['css/styles.css', 'css/neo-v2.css', 'css/neo-v3.css', 'css/neo-v4.css'].map((b) => html.indexOf(b));
  assert.ok(pos.every((p) => p > -1), 'salah satu lapisan css tidak dirujuk di index.html');
  assert.ok(pos[3] > pos[2] && pos[2] > pos[1] && pos[1] > pos[0], 'urutan lapisan css salah: ' + pos.join(' < '));
  assert.strictEqual((html.match(/css\/neo-v4\.css/g) || []).length, 1, 'neo-v4.css harus dirujuk tepat sekali');
});

test('setiap berkas www/js terdaftar tepat sekali di index.html', () => {
  const berkas = fs.readdirSync(path.join(root, 'www/js')).filter((f) => f.endsWith('.js'));
  const belum = berkas.filter((f) => (html.match(new RegExp(`src="js/${f.replace('.', '\\.')}"`, 'g')) || []).length !== 1);
  assert.deepStrictEqual(belum, [], 'belum terdaftar tepat sekali: ' + belum.join(', '));
});

test('cincin distribusi punya jalur hidup lengkap', () => {
  assert.ok(/id="healthRing"[^>]*aria-hidden="true"/.test(html), 'elemen healthRing hiasan tidak ada di index.html');
  const blok = aturan.find((r) => r.selector === '.health-ring');
  assert.ok(blok, 'kelas .health-ring tidak ada di neo-v4.css');
  assert.ok(/conic-gradient/.test(blok.body), 'cincin tidak memakai conic-gradient');
  assert.ok(/var\(--v4-ring-aman,\s*0%\)/.test(blok.body), 'cincin tidak membaca --v4-ring-aman dengan nilai cadangan');
  assert.ok(/-webkit-mask:radial-gradient/.test(blok.body) && /mask:radial-gradient/.test(blok.body), 'cincin tanpa mask lubang tengah');
  assert.ok(/setProperty\('--v4-ring-aman'/.test(inv), 'skrip stok tidak menulis --v4-ring-aman');
  assert.ok(/\$\('healthRing'\)\.style\.setProperty\('--v4-ring-aman', `\$\{amanPct\}%`\)/.test(inv), 'nilai cincin tidak memakai amanPct');
  assert.ok(/\$\('healthText'\)\.textContent = `\$\{amanPct\}% aman`/.test(inv), 'teks persen aman tidak memakai amanPct');
});

test('ubin KPI, kartu terbuka, dan kartu hasil pencarian tidak diberi buram kaca', () => {
  const terlarang = aturan
    .filter((r) => r.selector && /backdrop-filter\s*:\s*(?!none)/.test(r.body))
    .flatMap((r) => bagianSelektor(r.selector))
    .filter((b) => ['.kpi-tile', '.card-open', '.search-result-card'].includes(b));
  assert.deepStrictEqual(terlarang, [], 'ada buram kaca pada: ' + terlarang.join(', '));
  assert.ok(/\.kpi-tile\{[^}]*box-shadow/.test(bersih), 'ubin KPI harus tetap pekat dengan bayangan sendiri');
});

test('permukaan terkunci tidak diberi background/buram baru', () => {
  const disentuh = aturan
    .filter((r) => r.selector && /(background|backdrop-filter)\s*:/.test(r.body))
    .flatMap((r) => bagianSelektor(r.selector))
    .filter((b) => !/::/.test(b))
    .filter((b) => ['.topbar', '.rail', '.bottom-nav'].includes(b.replace(/:[\w-]+(\([^()]*\))?/g, '').trim()));
  assert.deepStrictEqual(disentuh, [], 'permukaan terkunci berubah: ' + disentuh.join(', '));
});

test('kartu kaca memakai token permukaan pengguna dan buram ikut pengaturan kaca', () => {
  assert.ok(/background:var\(--kaca-permukaan\)/.test(bersih), 'kartu kaca tidak memakai --kaca-permukaan');
  assert.ok(/backdrop-filter:blur\(calc\(var\(--v4-buram-kartu\) \* var\(--kaca-skala\)\)\)/.test(bersih),
    'buram kartu tidak mengikuti --kaca-skala');
  assert.ok(/\.card:not\(\.kpi-tile\):not\(\.card-open\):not\(\.search-result-card\)/.test(bersih),
    'pengucualian kartu kaca belum lengkap');
});

test('kartu kaca tidak kehilangan warna kaca pilihan pengguna', () => {
  const kaca = ['.card', '.dash-strip', '.settings-card', '.suggest-group', '.folder-group',
    '.smart-snapshot', '.smart-metric', '.health-bar-card', '.modal'];
  const sasaran = (b) => b.replace(/:[\w-]+(\([^()]*\))?/g, '').trim();
  const hilang = aturan
    .filter((r) => r.selector && /(^|;|\s)background\s*:(?![\w-])/.test(r.body) && !/var\(--kaca-permukaan\)/.test(r.body))
    .flatMap((r) => bagianSelektor(r.selector))
    .filter((b) => !/::/.test(b) && kaca.includes(sasaran(b)));
  assert.deepStrictEqual(hilang, [], 'kartu kaca kehilangan warna kaca: ' + hilang.join(', '));
  assert.ok(/background-color:var\(--kaca-permukaan\)/.test(bersih), 'strip dasbor tidak memakai warna kaca');
  assert.ok(/background-image:var\(--v4-air\), var\(--v4-grad-hero\)/.test(bersih), 'gradasi strip dasbor bukan lapisan terpisah');
});

test('tombol tengah bulat memakai gradasi tombol utama yang sudah diuji kontrasnya', () => {
  assert.ok(/--v4-grad-fab:\s*var\(--btn-primary-bg\)/.test(bersih), '--v4-grad-fab tidak mengacu ke --btn-primary-bg');
  assert.ok(/--v4-fab-fg:\s*var\(--btn-primary-fg\)/.test(bersih), '--v4-fab-fg tidak mengacu ke --btn-primary-fg');
  assert.ok(/\.bottom-nav \.m-tab\.home-tab[\s\S]*?border-radius:50%/.test(bersih), 'tombol tengah belum bulat');
  assert.ok(/transform:translateY\(-16px\)/.test(bersih), 'tombol tengah tidak terangkat dari bilah bawah');
});

test('angka besar, tepi kartu, dan bayangan memakai token yang konsisten', () => {
  assert.ok(/--v4-radius-hero:\s*28px/.test(bersih) && /--v4-radius-card:\s*24px/.test(bersih) && /--v4-radius-tile:\s*20px/.test(bersih),
    'token sudut membulat belum lengkap');
  assert.ok(/\.kpi-val\{[^}]*var\(--v4-stat\)/.test(bersih) && /--v4-stat:\s*clamp\(/.test(bersih), 'angka besar KPI belum memakai --v4-stat');
  assert.ok(/\.smart-metric strong\{[^}]*var\(--v4-stat-sm\)/.test(bersih), 'angka ringkasan cerdas belum memakai --v4-stat-sm');
});

test('gerak penuh, gerak hemat, penyangga perangkat lama, dan cetak tersedia', () => {
  assert.ok(/@media \(prefers-reduced-motion: no-preference\)/.test(bersih), 'blok gerak penuh tidak ada');
  assert.ok(/@media \(prefers-reduced-motion: reduce\)\{\s*[^}]*animation:none/.test(bersih), 'blok gerak hemat tidak mematikan animasi');
  assert.ok(/@supports not \(\(-webkit-backdrop-filter: blur\(2px\)\) or \(backdrop-filter: blur\(2px\)\)\)/.test(bersih),
    'penyangga perangkat tanpa buram kaca tidak ada');
  assert.ok(/@supports[\s\S]*?backdrop-filter:none/.test(bersih), 'penyangga tidak mematikan buram kaca');
  assert.ok(/@media print\{/.test(bersih), 'aturan cetak tidak ada');
  assert.ok(!/:focus[^{}]*\{[^}]*outline:\s*(none|0)/.test(bersih), 'tanda fokus tidak boleh dihapus');
});

test('setiap var() token --v4-* punya definisi di lapisan v4', () => {
  const definisi = new Set([...css4.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const runtime = ['--v4-ring-aman'];
  const tanpaDefinisi = [...new Set([...css4.matchAll(/var\((--v4-[a-z0-9-]+)([^)]*)\)/g)]
    .filter((m) => !definisi.has(m[1]) && !m[2].includes(',') && !runtime.includes(m[1]))
    .map((m) => m[1]))];
  assert.deepStrictEqual(tanpaDefinisi, [], 'token tanpa definisi/cadangan: ' + tanpaDefinisi.join(', '));
});

test('kelas yang dipakai neo-v4 ada di sumber aplikasi', () => {
  const kelas = new Set(aturan.flatMap((r) => [...r.selector.matchAll(/\.[A-Za-z0-9_-]+/g)].map((m) => m[0].slice(1))));
  let sumber = html;
  for (const b of fs.readdirSync(path.join(root, 'www/js'))) sumber += fs.readFileSync(path.join(root, 'www/js', b), 'utf8');
  for (const b of fs.readdirSync(path.join(root, 'www/css'))) {
    if (b.startsWith('neo-v4')) continue;
    sumber += fs.readFileSync(path.join(root, 'www/css', b), 'utf8');
  }
  const hilang = [...kelas].filter((k) => !sumber.includes(k));
  assert.deepStrictEqual(hilang, [], 'kelas tanpa sumber: ' + hilang.join(', '));
});

test('pilihan awal tampilan tetap aman (ikut sistem, kaca sedang, biru)', () => {
  assert.ok(/<html[^>]*data-theme="system"/.test(html), 'data-theme awal tidak mengikuti sistem');
  assert.ok(/<html[^>]*data-kaca="sedang"/.test(html), 'data-kaca awal bukan sedang');
  assert.ok(/<html[^>]*data-warna="biru"/.test(html), 'data-warna awal bukan biru');
  const kunci = [css4].filter((s) => /(token|apikey|api_key|secret|password)\s*[:=]\s*['"][^'"]{8,}/i.test(s));
  assert.deepStrictEqual(kunci, [], 'ada nilai rahasia tertulis di lapisan v4');
});

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);
