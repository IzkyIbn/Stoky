// Penjaga fitur "Kaca & warna" (issue #35) dan OCR pintar (issue #36) - Stoky.
//
// Berkas ini menjaga berkas-berkas yang boleh diubah lewat dua fitur itu saja, supaya nilai yang
// sudah lolos hitungan kontras tidak diam-diam berubah:
//   1. www/css/neo-v3.css: kurung seimbang, token tingkat kaca dan aksen preset lengkap di tema
//      terang + gelap, contoh warna pada pilihan pengaturan sama persis dengan nilai aksennya,
//      tidak ada spasi akhir baris / tab mentah, dan setiap var() punya definisi di salah satu
//      lapisan css (styles.css -> neo-v2.css -> neo-v3.css).
//      Aturan penting: tingkat bawaan ("sedang") tidak boleh menimpa permukaan kaca atau token
//      --frost/--frost-strong/--glass milik lapisan v2, supaya pada Sedang + Biru tampilan tetap
//      identik dengan main sebelum fitur ini (kriteria penerimaan issue #35).
//   2. www/index.html: lapisan neo-v3 dimuat SESUDAH neo-v2, pilihan awal aman, semua id yang
//      dipakai skrip ada, dan tiap berkas www/js terdaftar tepat sekali.
//   3. www/js/05a-tampilan-v3.js dan www/js/06e-ocr-pintar.js: hanya menulis data-kaca/data-warna
//      dan pengaturan lokal, tanpa kunci rahasia.
//   4. .github/workflows/ci-stages.yml: audit browser kaca & warna ikut dijalankan.
//
// Jalankan dari akar repo: node scripts/lint-tampilan-v3.mjs

import fs from 'node:fs';
import path from 'node:path';

const KACA = [
  { nama: 'tinggi', alpha: '.72', persen: 72, skala: '1.5', buram: 'blur(calc(18px * 1.5))' },
  { nama: 'sedang', alpha: '.8', persen: 80, skala: '1', buram: 'blur(calc(18px * 1))' },
  { nama: 'ringan', alpha: '.92', persen: 92, skala: '.5', buram: 'blur(calc(18px * .5))' },
  { nama: 'mati', alpha: '1', persen: null, skala: '0', buram: 'blur(calc(18px * 0))' },
];
// Angka kekuatan buram milik main yang dipakai sebagai dasar hitungan tiap permukaan kaca.
const BURAM_MAIN = { topbar: '18px', rail: '16px', bottomNav: '22px' };
const KELAS_PERMUKAAN = ['.topbar', '.rail', '.bottom-nav', '.card', '.kpi-tile', '.smart-metric', '.smart-health'];
const TINGKAT_BAWAAN = 'sedang';
const WARNA = [
  { nama: 'emas', terang: '#8a5b00', gelap: '#f0c66b' },
  { nama: 'biru', terang: '#3557d8', gelap: '#7792ff' },
  { nama: 'teal', terang: '#0b6c86', gelap: '#4bd3df' },
  { nama: 'ungu', terang: '#6b3fd2', gelap: '#b99bff' },
  { nama: 'hijau', terang: '#0d7250', gelap: '#5fd6a0' },
];
const KACA_ID = ['kacaTinggiBtn', 'kacaSedangBtn', 'kacaRinganBtn', 'kacaMatiBtn'];
const WARNA_ID = ['warnaEmasBtn', 'warnaBiruBtn', 'warnaTealBtn', 'warnaUnguBtn', 'warnaHijauBtn'];

const blokIsi = (css, awal) => {
  const i = css.indexOf(awal);
  if (i < 0) return null;
  const buka = css.indexOf('{', i);
  const tutup = css.indexOf('}', buka);
  if (buka < 0 || tutup < 0) return null;
  return css.slice(buka + 1, tutup);
};
const nilai = (isi, token) => {
  if (!isi) return null;
  const m = new RegExp(`\\${token}\\s*:\\s*([^;]+)`).exec(isi);
  return m ? m[1].trim() : null;
};

export const periksaTampilanV3 = (opsi = {}) => {
  const akar = opsi.akar || process.cwd();
  const teks = opsi.teks || {};
  const baca = (berkas) => (typeof teks[berkas] === 'string' ? teks[berkas] : fs.readFileSync(path.join(akar, berkas), 'utf8'));
  const temuan = [];
  const periksa = (nama, kondisi, pesan) => { if (!kondisi) temuan.push({ nama, pesan: pesan || 'tidak sesuai' }); };

  const css3 = baca('www/css/neo-v3.css');
  const css1 = baca('www/css/styles.css');
  const css2 = baca('www/css/neo-v2.css');
  const html = baca('www/index.html');
  const js3 = baca('www/js/05a-tampilan-v3.js');
  const jsOcr = baca('www/js/06e-ocr-pintar.js');
  const ci = baca('.github/workflows/ci-stages.yml');

  // 1. Bentuk berkas.
  periksa('kurung neo-v3 seimbang', css3.split('{').length === css3.split('}').length,
    `buka=${css3.split('{').length} tutup=${css3.split('}').length}`);
  periksa('neo-v3 bersih dari tab dan spasi akhir baris',
    !/\t/.test(css3) && !/[ \t]+\n/.test(css3), 'hapus tab mentah dan spasi di akhir baris');

  // 2. Tingkat kaca: token, skala buram, dan contoh warnanya harus sejalan.
  for (const tingkat of KACA) {
    const isi = blokIsi(css3, `html[data-kaca="${tingkat.nama}"]`);
    periksa(`blok kaca "${tingkat.nama}" ada`, isi !== null, `html[data-kaca="${tingkat.nama}"] tidak ditemukan`);
    periksa(`kaca "${tingkat.nama}" memakai alpha ${tingkat.alpha}`,
      nilai(isi, '--kaca-a') === tingkat.alpha, `--kaca-a=${nilai(isi, '--kaca-a')}`);
    periksa(`kaca "${tingkat.nama}" memakai skala buram ${tingkat.skala}`,
      nilai(isi, '--kaca-skala') === tingkat.skala, `--kaca-skala=${nilai(isi, '--kaca-skala')}`);
    periksa(`kaca "${tingkat.nama}" menulis token permukaan`,
      nilai(isi, '--kaca-permukaan') !== null, 'token permukaan belum lengkap');
    if (tingkat.nama === TINGKAT_BAWAAN) {
      periksa('kaca "sedang" (bawaan) tidak menimpa kepekatan kaca lapisan v2',
        ['--frost', '--frost-strong', '--glass'].every((nom) => nilai(isi, nom) === null),
        `sedang menimpa ${['--frost', '--frost-strong', '--glass'].filter((nom) => nilai(isi, nom) !== null).join(', ')}`);
    } else {
      periksa(`kaca "${tingkat.nama}" menulis kepekatan kaca lewat token v2`,
        ['--frost', '--frost-strong', '--glass'].every((nom) => nilai(isi, nom) !== null),
        'token --frost/--frost-strong/--glass belum lengkap');
    }
  }
  // Tingkat bawaan wajib tetap memakai nilai main: tidak ada aturan permukaan yang menyentuhnya.
  const seksiKaca = css3.slice(css3.indexOf('/* ---------- 1. Tingkat kaca'),
    css3.indexOf('/* ---------- 2. Aksen warna')).replace(/\/\*[\s\S]*?\*\//g, '');
  const sentuhBawaan = [...seksiKaca.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim())
    .filter((sel) => KELAS_PERMUKAAN.some((k) => sel.includes(k)))
    .filter((sel) => !/data-kaca="tinggi"|data-kaca="ringan"|data-kaca="mati"|:not\(\[data-kaca="sedang"\]\)/.test(sel));
  periksa('tingkat bawaan "sedang" tidak mengubah permukaan kaca (kriteria issue #35)',
    sentuhBawaan.length === 0, sentuhBawaan.join(' | '));
  periksa('aturan permukaan kaca memakai tingkat non-bawaan',
    /html\[data-kaca\]:not\(\[data-kaca="sedang"\]\) \.topbar\{/.test(css3)
      && /html\[data-kaca\]:not\(\[data-kaca="sedang"\]\) \.rail\{/.test(css3)
      && /html\[data-kaca\]:not\(\[data-kaca="sedang"\]\) \.bottom-nav\{/.test(css3),
    'aturan permukaan kaca untuk tingkat non-bawaan tidak lengkap');
  periksa('kekuatan buram tiap permukaan dihitung dari nilai main',
    ['topbar', 'rail', 'bottomNav'].every((nama) => css3.includes(`calc(${BURAM_MAIN[nama]} * var(--kaca-skala))`)),
    'hitungan buram dari nilai main belum lengkap');
  const contohKaca = (nama) => {
    const baris = new RegExp(`\\.tampilan-contoh-kaca-${nama}\\{background:([^}]+)\\}`).exec(css3);
    return baris ? baris[1].trim() : null;
  };
  for (const tingkat of KACA) {
    const warnaContoh = contohKaca(tingkat.nama);
    const benar = tingkat.persen === null
      ? warnaContoh === 'var(--surface)'
      : warnaContoh === `color-mix(in srgb,var(--surface) ${tingkat.persen}%,var(--bg))`;
    periksa(`contoh kaca "${tingkat.nama}" setara dengan alpha ${tingkat.alpha}`, benar, `nilai contoh: ${warnaContoh}`);
  }
  periksa('kartu biasa ikut tembus kaca hanya pada tingkat tinggi',
    /html\[data-kaca="tinggi"\] \.card:not\(/.test(css3)
      && /Kartu pengaturan/.test(css3), 'aturan kartu tembus kaca belum sesuai lingkup issue #35');

  // 3. Aksen preset: terang + gelap, dan contoh warnanya sama dengan nilai aksen.
  for (const preset of WARNA) {
    const terang = blokIsi(css3, `html[data-warna="${preset.nama}"]`);
    const gelap = blokIsi(css3, `html[data-warna="${preset.nama}"][data-theme="dark"]`);
    periksa(`preset "${preset.nama}" punya blok terang`, terang !== null, 'blok terang tidak ada');
    periksa(`preset "${preset.nama}" punya blok gelap lewat data-theme dan data-theme-effective`,
      blokIsi(css3, `html[data-warna="${preset.nama}"][data-theme-effective="dark"]`) !== null, 'blok gelap tidak lengkap');
    for (const [label, isi, aksenHarap] of [['terang', terang, preset.terang], ['gelap', gelap, preset.gelap]]) {
      periksa(`preset "${preset.nama}" ${label} memakai aksen ${aksenHarap}`,
        nilai(isi, '--accent') === aksenHarap, `--accent=${nilai(isi, '--accent')}`);
      periksa(`preset "${preset.nama}" ${label} lengkap token aksen dan tombol utama`,
        ['--accent', '--accent-strong', '--accent-2', '--accent-contrast', '--btn-primary-bg', '--btn-primary-bg-hover', '--btn-primary-fg']
          .every((t) => nilai(isi, t)), 'token aksen belum lengkap');
      periksa(`preset "${preset.nama}" ${label} menjaga --warna-contoh sejalan dengan aksen`,
        nilai(isi, '--warna-contoh') === nilai(isi, '--accent'), `--warna-contoh=${nilai(isi, '--warna-contoh')}`);
    }
    const barisTerang = new RegExp(`\\.tampilan-contoh-${preset.nama}\\{background:([^}]+)\\}`).exec(css3);
    periksa(`contoh warna "${preset.nama}" terang sama dengan aksen`,
      barisTerang && barisTerang[1].trim() === preset.terang, `nilai contoh: ${barisTerang && barisTerang[1]}`);
    const barisGelap = new RegExp(`html\\[data-theme="dark"\\] \\.tampilan-contoh-${preset.nama}[^}]*\\{background:([^}]+)\\}`).exec(css3);
    periksa(`contoh warna "${preset.nama}" gelap sama dengan aksen gelap`,
      barisGelap && barisGelap[1].trim() === preset.gelap, `nilai contoh: ${barisGelap && barisGelap[1]}`);
  }

  // 4. Setiap var() punya definisi di salah satu lapisan, kecuali yang punya nilai cadangan.
  const didefinisikan = new Set([...(`${css1}${css2}${css3}`).matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const dipakai = [...css3.matchAll(/var\((--[a-z0-9-]+)([^)]*)\)/g)];
  const tanpaDefinisi = [...new Set(dipakai.filter((m) => !didefinisikan.has(m[1]) && !m[2].includes(',')).map((m) => m[1]))];
  periksa('setiap var() di neo-v3 punya definisi atau nilai cadangan', tanpaDefinisi.length === 0, tanpaDefinisi.join(', '));
  periksa('neo-v3 tidak menghapus tanda fokus', !/:focus[^{]*\{[^}]*outline:\s*(none|0)/.test(css3), 'tanda fokus tidak boleh dihapus');
  periksa('neo-v3 tidak memakai gulir halus global', !/scroll-behavior:\s*smooth/.test(css3), 'gulir halus global dilarang');
  periksa('neo-v3 menyediakan aturan cetak dan gerak hemat',
    /@media print/.test(css3) && /@media \(prefers-reduced-motion: reduce\)/.test(css3), 'aturan cetak/gerak belum ada');

  // 5. index.html: urutan lapisan, pilihan awal, dan id yang dipakai skrip.
  const posisiStyles = html.indexOf('css/styles.css');
  const posisiV2 = html.indexOf('css/neo-v2.css');
  const posisiV3 = html.indexOf('css/neo-v3.css');
  periksa('lapisan neo-v3 dimuat sesudah neo-v2', posisiV3 > posisiV2 && posisiV2 > posisiStyles,
    `styles=${posisiStyles} v2=${posisiV2} v3=${posisiV3}`);
  periksa('pilihan awal kaca dan warna aman di index.html',
    /<html[^>]*data-kaca="sedang"/.test(html) && /<html[^>]*data-warna="emas"/.test(html), 'data-kaca/data-warna awal tidak ada');
  const idWajib = ['kacaOptions', 'warnaOptions', 'warnaManualInput', 'warnaManualTerapkanBtn', 'warnaManualResetBtn', 'warnaManualStatus', 'ocrAwanToggle', 'ocrAwanStatus', ...KACA_ID, ...WARNA_ID];
  const idHilang = idWajib.filter((id) => !html.includes(`id="${id}"`));
  periksa('semua id pengaturan kaca & warna ada di index.html', idHilang.length === 0, idHilang.join(', '));
  periksa('sakelar OCR awan berupa role="switch" dengan keadaan awal nonaktif',
    /id="ocrAwanToggle"[^>]*role="switch"[^>]*aria-checked="false"/.test(html), 'sakelar OCR awan belum sesuai');
  const berkasJs = fs.readdirSync(path.join(akar, 'www/js')).filter((f) => f.endsWith('.js'));
  const belumTerdaftar = berkasJs.filter((f) => (html.match(new RegExp(`src="js/${f.replace('.', '\\.')}"`, 'g')) || []).length !== 1);
  periksa('setiap berkas www/js terdaftar tepat sekali di index.html', belumTerdaftar.length === 0, belumTerdaftar.join(', '));
  periksa('kartu pengaturan menyebut perlindungan data nota',
    /ocr-pintar-note/.test(html) && /kuota/i.test(html) && /tanpa internet/i.test(html), 'catatan privasi/biaya belum ada di Pengaturan');

  // 6. Skrip: hanya menulis data-kaca/data-warna, tanpa kunci rahasia.
  periksa('skrip tampilan menulis data-kaca dan data-warna',
    /setAttribute\('data-kaca'/.test(js3) && /setAttribute\('data-warna'/.test(js3), 'skrip tampilan belum menulis atribut');
  periksa('skrip tampilan menyimpan pilihan secara lokal',
    /localStorage\.setItem\(/.test(js3) && /K_KACA/.test(js3) && /K_WARNA/.test(js3), 'penyimpanan lokal belum ada');
  periksa('papan warna manual memuat aturan tema terang dan gelap',
    /papanWarnaManual/.test(js3) && /\[data-theme-effective="dark"\]/.test(js3), 'aturan tema manual belum lengkap');
  periksa('skrip OCR awan nonaktif secara bawaan',
    /=== '1'/.test(jsOcr) && /removeItem/.test(jsOcr), 'bawaan OCR awan harus nonaktif');
  const kunciKeras = [js3, jsOcr].filter((s) => /(token|apikey|api_key|secret|password)\s*[:=]\s*['"][^'"]{8,}/i.test(s));
  periksa('skrip baru tidak menyimpan kunci rahasia', kunciKeras.length === 0, 'ada nilai rahasia yang tertulis di kode');

  // 7. CI menjalankan audit browser fitur ini.
  periksa('CI menjalankan lint tampilan v3', /scripts\/lint-tampilan-v3\.mjs/.test(ci), 'lint belum dipanggil di CI');
  periksa('CI menjalankan audit browser kaca & warna',
    /tests\/e2e\/audit_kaca_warna\.py/.test(ci) && /STOKY_AUDIT_DIR=artifacts\/audit-kaca-warna/.test(ci), 'audit kaca & warna belum di CI');

  return temuan;
};

const langsung = process.argv[1] && path.resolve(process.argv[1]).endsWith('lint-tampilan-v3.mjs');
if (langsung) {
  const temuan = periksaTampilanV3();
  if (temuan.length) {
    for (const t of temuan) console.log(`GAGAL  ${t.nama} -> ${t.pesan}`);
    console.log(`\n${temuan.length} temuan`);
    process.exit(1);
  }
  console.log('LULUS  kesepakatan tampilan kaca & warna dan OCR pintar sesuai');
  console.log('\n0 temuan');
}
