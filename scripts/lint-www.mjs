// Penjaga tampilan Stoky (lint-www): memastikan kesepakatan desain v1.7 tetap utuh.
//
// Yang dijaga berkas ini:
//   1. token desain wajib ada (jarak, tipe, gerak, radius, garis, ukuran, sasaran sentuh, warna tombol utama),
//      termasuk skala halus putaran 14 (mis. --space-10px, --fs-9-5px, --radius-12px, --garis-hair,
//      --ukuran-48px) yang membuat semua nilai lepas punya token.
//   2. sasaran sentuh minimal 44 px dipakai satu sumber nilai (--tap-min),
//   3. setiap var(--x) yang dipakai punya definisinya (menangkap salah ketik nama token),
//   4. warna aksen lama yang gagal kontras tidak boleh kembali,
//   5. tanda fokus tidak boleh dihapus tanpa pengganti yang terlihat,
//   6. gulir halus global tidak dipakai karena membuat lompatan gulir tak terduga dan
//      merusak uji ketukan/gulir (pelajaran dari putaran modernisasi),
//   7. uji browser di CI wajib memblokir (bukan lagi bersifat informasi),
//   8. warna tema di index.html dan skripnya harus sinkron.
//
// Jalankan dari akar repo: node scripts/lint-www.mjs
import fs from 'node:fs';
import path from 'node:path';

const baca = (berkas) => fs.readFileSync(path.join(process.cwd(), berkas), 'utf8');
const ada = (berkas) => fs.existsSync(path.join(process.cwd(), berkas));
let gagal = 0;
let lulus = 0;
const periksa = (nama, kondisi, pesan) => {
  if (kondisi) {
    lulus += 1;
    console.log(`LULUS  ${nama}`);
  } else {
    gagal += 1;
    console.log(`GAGAL  ${nama}${pesan ? ' -> ' + pesan : ''}`);
  }
};

const css = baca('www/css/styles.css');
const html = baca('www/index.html');
const temaJs = baca('www/js/05-export-settings.js');
const ci = baca('.github/workflows/ci-stages.yml');

// 1. Keseimbangan kurung sebagai pemeriksaan bentuk paling dasar.
periksa('kurung CSS seimbang', css.split('{').length === css.split('}').length,
  `buka=${css.split('{').length} tutup=${css.split('}').length}`);

// 2. Token wajib.
const tokenWajib = [
  '--tap-min', '--ring', '--accent-strong', '--btn-primary-bg', '--btn-primary-fg',
  '--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7',
  '--fs-2xs', '--fs-xs', '--fs-sm', '--fs-md', '--fs-lg', '--fs-xl', '--fs-2xl',
  '--dur-fast', '--dur', '--ease', '--radius-sm', '--radius-lg', '--radius-xl', '--radius-full',
  '--space-1px', '--space-10px', '--space-13px', '--space-53px',
  '--fs-9px', '--fs-9-5px', '--fs-10-5px', '--fs-12-5px',
  '--radius-12px', '--radius-99px', '--garis-hair', '--garis-3px', '--ukuran-48px',
];
const hilang = tokenWajib.filter((t) => !new RegExp(`\\${t}\\s*:`).test(css));
periksa('token desain lengkap', hilang.length === 0, hilang.join(', '));

// 3. Sasaran sentuh.
periksa('sasaran sentuh minimal 44 px', /--tap-min:\s*44px/.test(css), 'nilai --tap-min harus 44px');
const kontrolWajibSentuh = ['.btn', '.btn-sm', '.btn-ico', '.ico-btn', '.step-btn', '.filter-option', '.view-chip', '.link-btn'];
const belumSentuh = kontrolWajibSentuh.filter((sel) => {
  const gabungan = new RegExp(`[^{}]*\\${sel}[^{}]*\\{[^}]*min-height:\\s*var\\(--tap-min\\)`);
  const tinggi = new RegExp(`[^{}]*\\${sel}[^{}]*\\{[^}]*height:\\s*var\\(--tap-min\\)`);
  return !gabungan.test(css) && !tinggi.test(css);
});
periksa('kontrol utama memakai --tap-min', belumSentuh.length === 0, belumSentuh.join(', '));

// 4. Semua var() punya definisi (tanpa fallback) supaya salah ketik token cepat ketahuan.
const didefinisikan = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const dipakai = [...css.matchAll(/var\((--[a-z0-9-]+)([^)]*)\)/g)];
const tanpaDefinisi = dipakai.filter((m) => !didefinisikan.has(m[1]) && !m[2].includes(','));
const tanpaDefinisiUnik = [...new Set(tanpaDefinisi.map((m) => m[1]))];
periksa('setiap var() punya definisi', tanpaDefinisiUnik.length === 0, tanpaDefinisiUnik.join(', '));

// 5. Warna aksen lama tidak boleh kembali (gagal ambang kontras WCAG AA).
periksa('warna aksen lama tidak dipakai', !/#4169f5|#446cf5|#3861eb|#259aca|rgba\(65,105,245/.test(css),
  'warna biru lama muncul lagi; aksen terang sekarang #3557d8 dengan --accent-strong #3151cf');
periksa('token aksen terang dan gelap punya nilai kontras aman',
  (css.match(/--accent-strong:\s*#/g) || []).length >= 3 && /--accent:\s*#3557d8/.test(css),
  '--accent-strong wajib ada di tema terang dan dua blok tema gelap');

// 6. Tanda fokus tidak dihapus tanpa pengganti.
const aturanOutline = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];
const hilangFokus = [];
for (const [, selektor, isi] of aturanOutline) {
  if (!/outline:\s*(0|none)/.test(isi)) continue;
  const punyaRing = /box-shadow/.test(isi);
  const dasar = selektor.trim().split(',')[0].trim().replace(/\s*\S+$/, '');
  const adaFocus = new RegExp(`\\${selektor.trim().split(',')[0].trim()}[^{}]*:focus-(visible|within)|\\${dasar}\\s*:focus-(visible|within)`).test(css)
    || new RegExp(`${dasar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:focus-(visible|within)`).test(css);
  if (!punyaRing && !adaFocus) hilangFokus.push(selektor.trim().split(',')[0].trim());
}
periksa('tanda fokus tidak dihapus tanpa pengganti', hilangFokus.length === 0, hilangFokus.join(', '));

// 7. Gulir halus global dilarang (menyebabkan lompatan tak terduga pada uji dan HP).
const gulirHalusGlobal = [...css.matchAll(/(^|\})\s*([^{}@]*)\{[^}]*scroll-behavior:\s*smooth[^}]*\}/g)]
  .map((m) => m[2].trim())
  .filter((selektor) => !/prefers-reduced-motion|auto!important/.test(selektor));
periksa('tidak ada gulir halus global', gulirHalusGlobal.length === 0,
  gulirHalusGlobal.join(' | ') || 'scroll-behavior:smooth hanya diizinkan di blok gerak minimal');

// 8. Uji browser wajib memblokir dan audit tampilan ikut dijalankan.
const jalurE2e = (ci.match(/python3 tests\/e2e\/[a-z_]+\.py/g) || []);
periksa('audit tampilan ikut dijalankan di CI', jalurE2e.includes('python3 tests/e2e/audit_tampilan.py'), jalurE2e.join(', '));
const langkahUji = [...ci.matchAll(/-\s*name:\s*([^\n]+)\n\s*continue-on-error:\s*true/g)].map((m) => m[1].trim());
const langkahUjiBrowser = langkahUji.filter((n) => /uji browser|audit|ketukan|playwright/i.test(n));
periksa('tahap uji browser di CI memblokir', langkahUjiBrowser.length === 0,
  `langkah masih informasional: ${langkahUjiBrowser.join(', ')}`);

// 9. Warna tema sinkron antara index.html dan skripnya.
periksa('meta theme-color sinkron', /id="themeColorMeta"/.test(html) && /themeColorMeta/.test(temaJs));

// 10. Berkas wajib ada supaya laporan bukti tetap bisa dibuat.
periksa('skrip audit tampilan tersedia', ada('tests/e2e/audit_tampilan.py'));

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
