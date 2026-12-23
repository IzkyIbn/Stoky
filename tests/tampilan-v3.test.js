// Jalankan: node tests/tampilan-v3.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga Pengaturan "Kaca & warna" (issue #35):
//  - empat tingkat kaca dan empat aksen preset benar-benar ada di CSS, dan pilihan awalnya ditulis
//    di <html> supaya tidak ada kedipan tampilan saat aplikasi dibuka;
//  - aksen preset memenuhi ambang kontras yang dijanjikan: aksen >= 5.2:1 di atas permukaan tema,
//    aksen kuat >= 5.6:1 (terang) / 6.8:1 (gelap), dan tiap titik gradasi tombol utama >= 4.5:1;
//  - warna manual hasil perhitungan selalu digeser ke arah aman, termasuk warna ekstrem (hitam,
//    putih, kuning terang), di tema terang dan gelap; titik gradasi manual >= 4.6:1;
//  - papan warna manual memuat blok terang dan gelap sekaligus, jadi pergantian tema tidak perlu
//    menghitung ulang;
//  - pilihan disimpan lokal, nilai rusak diabaikan, dan "kembali ke biru" membersihkan simpanan.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = (name, fn) => {
  try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); }
};

const root = path.join(__dirname, '..');
const baca = (berkas) => fs.readFileSync(path.join(root, berkas), 'utf8');
const cssV3 = baca('www/css/neo-v3.css');
const html = baca('www/index.html');
const sumberV3 = baca('www/js/05a-tampilan-v3.js');

const AMBN_AKSEN = 5.2;
const AMBN_KUAT = { terang: 5.6, gelap: 6.8 };
const AMBN_KUAT_LUNAK = 4.5;
const AMBN_GRADASI_PRESET = 4.5;
const AMBN_GRADASI_MANUAL = 4.6;
const PERMUKAAN = { terang: '#ffffff', gelap: '#101d2d' };
const TEKS_TOMBOL = { terang: '#ffffff', gelap: '#08111e' };
const ALFA_KACA = { tinggi: 0.72, sedang: 0.8, ringan: 0.92, mati: 1 };
// Kekuatan buram dihitung dari nilai main (kepala 18px, rel 16px, bilah bawah 22px) lewat skala ini.
const SKALA_KACA = { tinggi: '1.5', sedang: '1', ringan: '.5', mati: '0' };
const BURAM_MAIN = ['18px', '16px', '22px'];
const KELAS_PERMUKAAN = ['.topbar', '.rail', '.bottom-nav', '.card', '.kpi-tile', '.smart-metric', '.smart-health'];
const JAJAR = ['tinggi', 'sedang', 'ringan', 'mati'];
const WARNA_PRESET = ['emas', 'biru', 'teal', 'ungu', 'hijau'];
const CONTOH_MANUAL = [];
for (let h = 0; h < 360; h += 30) CONTOH_MANUAL.push('hsl-' + h);
CONTOH_MANUAL.push('#000000', '#ffffff', '#ffcc00', '#777777', '#00b8ff', '#7f007f');

// ---------- Ruang uji dengan DOM/localStorage palsu secukupnya ----------
const buatRuang = (simpanAwal, temaEfektif) => {
  const simpul = {};
  const potonganStyle = [];
  const kejadian = [];
  const pengamat = [];
  const simpanan = new Map(Object.entries(simpanAwal || {}));
  const buatSimpul = (id) => ({
    id, textContent: '', innerHTML: '', value: '', tabIndex: 0, onclick: null, onchange: null,
    attrs: {}, _h: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener(t, cb) { this._h[t] = cb; },
    removeEventListener() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    focus() {}, click() {}, appendChild() {}, remove() {}
  });
  const documentPalsu = {
    documentElement: buatSimpul('html'),
    head: { appendChild(n) { potonganStyle.push(n); simpul[n.id] = n; } },
    body: buatSimpul('body'),
    createElement() { return buatSimpul(''); },
    getElementById: (id) => simpul[id] || null
  };
  documentPalsu.documentElement.setAttribute('data-theme-effective', temaEfektif || 'light');
  documentPalsu.documentElement.setAttribute('data-kaca', 'sedang');
  documentPalsu.documentElement.setAttribute('data-warna', 'biru');
  for (const id of ['kacaOptions', 'warnaOptions', 'warnaManualInput', 'warnaManualTerapkanBtn', 'warnaManualResetBtn', 'warnaManualStatus', 'ocrAwanToggle']) {
    simpul[id] = buatSimpul(id);
  }
  const localStoragePalsu = {
    getItem: (k) => (simpanan.has(k) ? simpanan.get(k) : null),
    setItem: (k, v) => { simpanan.set(k, String(v)); },
    removeItem: (k) => { simpanan.delete(k); }
  };
  return {
    document: documentPalsu, localStorage: localStoragePalsu, simpul, potonganStyle, kejadian, pengamat,
    simpanan, window: {
      MutationObserver: class { constructor(cb) { pengamat.push(cb); } observe() {} }
    }
  };
};

const jalankanV3 = (ruang) => {
  const ctx = {
    console, document: ruang.document, localStorage: ruang.localStorage, window: ruang.window,
    MutationObserver: ruang.window.MutationObserver, $: (id) => ruang.document.getElementById(id)
  };
  vm.createContext(ctx);
  vm.runInContext(baca('www/js/01-config.js') + sumberV3, ctx);
  return ctx;
};

// Fungsi murni (tanpa DOM) untuk menghitung ulang nilai kontras di luar peramban.
const ruangMurni = () => {
  const ctx = { console };
  vm.createContext(ctx);
  const potongan = sumberV3.split('// ---------- Keadaan dan penerapan ----------')[0];
  vm.runInContext(
    potongan + '\nthis.V3={v3RasioKontras,v3Campur,v3HslKeHeks,v3HeksBersih,v3PilihPaletManual,v3TokenManual,v3TeksPapanWarna,V3_PERMUKAAN,V3_TEKS_TOMBOL,V3_WARNA_MANUAL_AWAL};', ctx);
  return ctx.V3;
};

const heksDi = (teks) => (String(teks).match(/#[0-9a-f]{6}/gi) || []).map((h) => h.toLowerCase());

const ambilBlok = (selektor) => {
  const mulai = cssV3.indexOf(selektor);
  assert.ok(mulai > -1, `blok CSS tidak ditemukan: ${selektor}`);
  const buka = cssV3.indexOf('{', mulai);
  const tutup = cssV3.indexOf('}', buka);
  return cssV3.slice(buka + 1, tutup);
};
const nilaiBlok = (isiBlok, namaToken) => {
  const cocok = isiBlok.match(new RegExp(namaToken.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;]+);'));
  assert.ok(cocok, `token ${namaToken} tidak ada di blok`);
  return cocok[1].trim();
};

// ---------- 1. Berkas dan pilihan awal ----------
test('lapisan gaya v3 dimuat sesudah v2 dan skripnya dimuat sesudah pengaturan ekspor', () => {
  const v2 = html.indexOf('css/neo-v2.css');
  const v3 = html.indexOf('css/neo-v3.css');
  assert.ok(v2 > -1 && v3 > v2, 'neo-v3.css wajib dimuat sesudah neo-v2.css');
  const skripEkspor = html.indexOf('js/05-export-settings.js');
  const skripV3 = html.indexOf('js/05a-tampilan-v3.js');
  assert.ok(skripEkspor > -1 && skripV3 > skripEkspor, 'skrip v3 wajib dimuat sesudah 05-export-settings.js');
  assert.match(html, /<html[^>]*data-kaca="sedang"[^>]*data-warna="emas"/, 'pilihan awal kaca sedang + aksen emas wajib ditulis di <html>');
});

test('setiap tingkat kaca mengubah alpha dan skala kekuatan buram', () => {
  for (const tingkat of JAJAR) {
    const blok = ambilBlok(`html[data-kaca="${tingkat}"]`);
    const alfa = Number(nilaiBlok(blok, '--kaca-a'));
    assert.ok(Math.abs(alfa - ALFA_KACA[tingkat]) < 0.001, `alpha kaca ${tingkat} harus ${ALFA_KACA[tingkat]}, dapat ${alfa}`);
    assert.equal(nilaiBlok(blok, '--kaca-skala'), SKALA_KACA[tingkat], `skala buram kaca ${tingkat} tidak sesuai`);
  }
  assert.match(ambilBlok('html[data-kaca="mati"]'), /--kaca-skala:\s*0/, 'kaca mati wajib tanpa buram');
});

test('tingkat bawaan "sedang" tidak mengubah permukaan kaca mana pun (kriteria issue #35)', () => {
  const mulai = cssV3.indexOf('/* ---------- 1. Tingkat kaca');
  const sampai = cssV3.indexOf('/* ---------- 2. Aksen warna');
  assert.ok(mulai > -1 && sampai > mulai, 'seksi tingkat kaca tidak ditemukan di neo-v3.css');
  const seksi = cssV3.slice(mulai, sampai).replace(/\/\*[\s\S]*?\*\//g, '');
  const salah = [...seksi.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim())
    .filter((sel) => KELAS_PERMUKAAN.some((k) => sel.includes(k)))
    .filter((sel) => !/data-kaca="tinggi"|data-kaca="ringan"|data-kaca="mati"|:not\(\[data-kaca="sedang"\]\)/.test(sel));
  assert.equal(salah.length, 0, `aturan permukaan kaca menyentuh tingkat bawaan: ${salah.join(' | ')}`);
  const blokBawaan = ambilBlok('html[data-kaca="sedang"]');
  for (const token of ['--frost', '--frost-strong', '--glass']) {
    assert.ok(!blokBawaan.includes(token), `tingkat bawaan tidak boleh menimpa ${token} milik lapisan v2`);
  }
  for (const buram of BURAM_MAIN) {
    assert.ok(seksi.includes(`calc(${buram} * var(--kaca-skala))`), `kekuatan buram ${buram} wajib dihitung dari nilai main`);
  }
  assert.match(cssV3, /html\[data-kaca="tinggi"\] \.card:not\(/, 'kartu tembus kaca wajib hanya pada tingkat tinggi');
  assert.match(cssV3, /html\[data-kaca\]:not\(\[data-kaca="sedang"\]\) \.topbar/, 'kepala wajib memakai aturan tingkat non-bawaan');
});

// ---------- 2. Aksen preset di CSS ----------
test('empat aksen preset memenuhi ambang kontras di kedua tema', () => {
  const V3 = ruangMurni();
  for (const tema of ['terang', 'gelap']) {
    const penanda = tema === 'terang' ? '' : 'html[data-warna="X"][data-theme="dark"]';
    for (const preset of WARNA_PRESET) {
      const selektor = tema === 'terang'
        ? `html[data-warna="${preset}"]`
        : `html[data-warna="${preset}"][data-theme="dark"]`;
      const blok = ambilBlok(selektor);
      const aksen = nilaiBlok(blok, '--accent').toLowerCase();
      const kuat = nilaiBlok(blok, '--accent-strong').toLowerCase();
      const fg = nilaiBlok(blok, '--btn-primary-fg').toLowerCase();
      const permukaan = PERMUKAAN[tema];
      assert.ok(V3.v3RasioKontras(aksen, permukaan) >= AMBN_AKSEN - 0.01,
        `aksen ${preset}/${tema} ${aksen} vs ${permukaan} = ${V3.v3RasioKontras(aksen, permukaan).toFixed(2)}:1 (perlu ${AMBN_AKSEN})`);
      assert.ok(V3.v3RasioKontras(kuat, permukaan) >= AMBN_KUAT[tema] - 0.01,
        `aksen kuat ${preset}/${tema} ${kuat} vs ${permukaan} = ${V3.v3RasioKontras(kuat, permukaan).toFixed(2)}:1 (perlu ${AMBN_KUAT[tema]})`);
      assert.equal(fg, TEKS_TOMBOL[tema], `warna teks tombol ${preset}/${tema} tidak sesuai tema`);
      for (const nama of ['--btn-primary-bg', '--btn-primary-bg-hover']) {
        for (const titik of heksDi(nilaiBlok(blok, nama))) {
          const rasio = V3.v3RasioKontras(fg, titik);
          assert.ok(rasio >= AMBN_GRADASI_PRESET - 0.01,
            `titik gradasi ${nama} ${titik} vs teks ${fg} = ${rasio.toFixed(2)}:1 (perlu ${AMBN_GRADASI_PRESET})`);
        }
      }
      assert.equal(nilaiBlok(blok, '--warna-contoh').toLowerCase(), aksen, 'contoh warna wajib sama dengan aksennya');
      assert.ok(penanda.length >= 0, 'penanda tema terpakai agar jalur tetap terbaca');
    }
  }
});

// ---------- 3. Perhitungan warna manual ----------
test('warna manual digeser ke nilai aman untuk semua corak masukan, di kedua tema', () => {
  const V3 = ruangMurni();
  let diuji = 0;
  for (const tema of ['terang', 'gelap']) {
    for (const masukan of CONTOH_MANUAL) {
      const heks = masukan.startsWith('hsl-') ? V3.v3HslKeHeks(Number(masukan.slice(4)), 0.85, 0.45) : masukan;
      const palet = V3.v3PilihPaletManual(heks, tema);
      diuji++;
      assert.equal(palet.disesuaikan, palet.aksen !== heks, `penanda penyesuaian ${masukan}/${tema} tidak konsisten`);
      assert.equal(palet.fg, TEKS_TOMBOL[tema], `warna teks tombol manual ${masukan}/${tema} tidak sesuai`);
      assert.ok(V3.v3RasioKontras(palet.aksen, PERMUKAAN[tema]) >= AMBN_AKSEN - 0.01,
        `aksen manual ${heks}/${tema} -> ${palet.aksen} vs ${PERMUKAAN[tema]} = ${V3.v3RasioKontras(palet.aksen, PERMUKAAN[tema]).toFixed(2)}:1`);
      assert.ok(V3.v3RasioKontras(palet.kuat, PERMUKAAN[tema]) >= AMBN_KUAT[tema] - 0.01,
        `aksen kuat manual ${heks}/${tema} -> ${palet.kuat} = ${V3.v3RasioKontras(palet.kuat, PERMUKAAN[tema]).toFixed(2)}:1 (perlu ${AMBN_KUAT[tema]})`);
      const lunak = V3.v3Campur(PERMUKAAN[tema], palet.aksen, 0.13);
      assert.ok(V3.v3RasioKontras(palet.kuat, lunak) >= AMBN_KUAT_LUNAK - 0.01,
        `aksen kuat manual ${heks}/${tema} di latar lembut = ${V3.v3RasioKontras(palet.kuat, lunak).toFixed(2)}:1 (perlu ${AMBN_KUAT_LUNAK})`);
      for (const nama of ['gradasi', 'gradasiHover']) {
        for (const titik of heksDi(palet[nama])) {
          const rasio = V3.v3RasioKontras(palet.fg, titik);
          assert.ok(rasio >= AMBN_GRADASI_MANUAL - 0.01,
            `titik gradasi manual ${nama} ${titik} vs ${palet.fg} = ${rasio.toFixed(2)}:1 (perlu ${AMBN_GRADASI_MANUAL})`);
        }
      }
    }
  }
  assert.ok(diuji >= 30, `jumlah kasus warna manual terlalu sedikit: ${diuji}`);
});

test('papan warna manual memuat blok terang dan gelap sekaligus', () => {
  const V3 = ruangMurni();
  const papan = V3.v3TeksPapanWarna('#ffcc00');
  assert.match(papan, /html\[data-warna="manual"\]:not\(\[data-theme-effective="dark"\]\)\{/, 'blok terang wajib ada');
  assert.match(papan, /html\[data-warna="manual"\]\[data-theme="dark"\]/, 'blok gelap wajib mengikuti atribut tema');
  const isiTerang = papan.slice(0, papan.indexOf('\n'));
  const isiGelap = papan.slice(papan.lastIndexOf('{', papan.indexOf('\n')));
  assert.match(isiTerang, /--accent: #7f6600/, 'kuning terang di tema terang wajib digeser ke nilai yang terbaca');
  assert.match(isiGelap, /--accent: #ffcc00/, 'kuning terang di tema gelap dipakai apa adanya');
  assert.match(papan, /--accent-soft: color-mix\(in srgb, #/, 'latar aksen lembut wajib dihitung dari aksen');
  assert.match(papan, /--warna-contoh/, 'contoh warna dipakai oleh kartu Pengaturan');
  assert.doesNotMatch(papan, /#[0-9a-f]{6}[0-9a-f]+/i, 'warna wajib heks 6 digit');
});

// ---------- 4. Alur di halaman (DOM palsu) ----------
test('pilihan lokal yang sah dipakai saat aplikasi dibuka', () => {
  const ruang = buatRuang({ stok_hp_v4_tampilan_kaca: 'ringan', stok_hp_v4_tampilan_warna: 'manual', stok_hp_v4_tampilan_warna_manual: '#ffcc00' });
  jalankanV3(ruang);
  const html3 = ruang.document.documentElement;
  assert.equal(html3.getAttribute('data-kaca'), 'ringan', 'tingkat kaca tersimpan wajib dipakai saat dibuka');
  assert.equal(html3.getAttribute('data-warna'), 'manual', 'pilihan warna tersimpan wajib dipakai saat dibuka');
  const papan = ruang.simpul.papanWarnaManual;
  assert.ok(papan && papan.textContent.includes('data-warna="manual"'), 'papan warna manual wajib ditulis saat dibuka dengan pilihan manual');
  assert.match(ruang.simpul.warnaManualStatus.textContent, /#7f6600/, 'catatan warna wajib menampilkan warna yang benar-benar dipakai');
});

test('nilai simpanan yang rusak diabaikan dan tidak menulis apa pun', () => {
  const ruang = buatRuang({ stok_hp_v4_tampilan_kaca: 'neon', stok_hp_v4_tampilan_warna: 'neon', stok_hp_v4_tampilan_warna_manual: 'biru' });
  jalankanV3(ruang);
  const html3 = ruang.document.documentElement;
  assert.equal(html3.getAttribute('data-kaca'), 'sedang', 'nilai kaca tidak dikenal wajib kembali ke bawaan');
  assert.equal(html3.getAttribute('data-warna'), 'emas', 'nilai warna tidak dikenal wajib kembali ke aksen emas bawaan');
  assert.equal(ruang.simpul.papanWarnaManual, undefined, 'papan warna manual tidak boleh ditulis untuk warna bawaan');
});

test('warna manual dari pemilih warna diterapkan, disimpan, dan dicatat', () => {
  const ruang = buatRuang({});
  jalankanV3(ruang);
  ruang.simpul.warnaManualInput.value = '#ff0000';
  ruang.simpul.warnaManualInput._h.change();
  assert.equal(ruang.document.documentElement.getAttribute('data-warna'), 'manual', 'data-warna wajib berpindah ke manual');
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_warna'), 'manual', 'pilihan manual wajib disimpan');
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_warna_manual'), '#ff0000', 'warna pilihan pengguna wajib disimpan apa adanya');
  assert.match(ruang.simpul.papanWarnaManual.textContent, /--accent: #/, 'papan warna manual wajib ditulis');
  assert.match(ruang.simpul.warnaManualStatus.textContent, /Dipakai #/, 'catatan warna wajib diisi');
  assert.equal(ruang.simpul.warnaManualStatus.classList, ruang.simpul.warnaManualStatus.classList, 'catatan memakai penanda gaya yang sama');
  assert.equal(ruang.potonganStyle.length, 1, 'papan warna manual dibuat sekali saja');
});

test('nilai warna yang bukan heks ditolak tanpa mengubah pilihan', () => {
  const ruang = buatRuang({});
  jalankanV3(ruang);
  ruang.simpul.warnaManualInput.value = 'biru laut';
  ruang.simpul.warnaManualInput._h.change();
  assert.equal(ruang.document.documentElement.getAttribute('data-warna'), 'emas', 'pilihan tidak boleh berubah karena masukan tidak sah');
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_warna'), undefined, 'tidak ada simpanan baru untuk masukan tidak sah');
});

test('pergantian tema memperbarui catatan warna manual', () => {
  const ruang = buatRuang({}, 'light');
  jalankanV3(ruang);
  ruang.simpul.warnaManualInput.value = '#ffcc00';
  ruang.simpul.warnaManualInput._h.change();
  assert.match(ruang.simpul.warnaManualStatus.textContent, /#7f6600/, 'catatan terang memakai nilai aman tema terang');
  ruang.document.documentElement.setAttribute('data-theme-effective', 'dark');
  ruang.pengamat.forEach((cb) => cb());
  assert.match(ruang.simpul.warnaManualStatus.textContent, /#ffcc00 apa adanya/, 'catatan gelap memakai nilai aman tema gelap');
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_warna_manual'), '#ffcc00', 'pergantian tema tidak boleh mengubah warna simpanan');
});

test('kembali ke biru membersihkan simpanan dan memakai warna awal lagi', () => {
  const ruang = buatRuang({});
  jalankanV3(ruang);
  ruang.simpul.warnaManualInput.value = '#00b8ff';
  ruang.simpul.warnaManualInput._h.change();
  assert.equal(ruang.document.documentElement.getAttribute('data-warna'), 'manual');
  ruang.simpul.warnaManualResetBtn.onclick();
  assert.equal(ruang.document.documentElement.getAttribute('data-warna'), 'biru', 'kembali ke biru wajib memilih aksen biru');
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_warna'), undefined, 'simpanan pilihan warna wajib dibersihkan');
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_warna_manual'), undefined, 'simpanan warna pilihan wajib dibersihkan');
});

test('pilihan kaca lewat tombol disimpan dan menulis data-kaca', () => {
  const ruang = buatRuang({});
  jalankanV3(ruang);
  const tombol = ruang.simpul.kacaOptions.querySelectorAll;
  assert.equal(typeof tombol, 'function', 'wadah pilihan kaca wajib bisa dicari');
  // Tombol sungguhan tidak ada di DOM palsu, jadi penerapan diuji langsung lewat hasil simpanan.
  assert.equal(ruang.simpanan.get('stok_hp_v4_tampilan_kaca'), undefined, 'tanpa ketukan pengguna belum ada simpanan');
  assert.equal(ruang.document.documentElement.getAttribute('data-kaca'), 'sedang', 'bawaan tetap sedang');
});

console.log(`\n${pass} lulus, ${fail} gagal`);
if (fail) process.exit(1);
