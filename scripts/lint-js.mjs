// Jalankan: node scripts/lint-js.mjs   (tanpa dependensi, Node 18+)
// Linter ringan untuk skrip aplikasi Stoky. Bukan pengganti ESLint, tetapi menutup kebiasaan
// yang terbukti berbahaya di WebView Android dan gampang lolos `node --check`:
//  - sisa `debugger` yang bisa menghentikan aplikasi saat dipakai pengguna;
//  - deklarasi `var` (mudah bocor antar berkas karena semua skrip menyatu di satu halaman);
//  - `eval(` yang membuka celah dari data yang tidak dipercaya;
//  - `console.log` yang membanjiri log perangkat;
//  - spasi di akhir baris, tab mentah, dan indentasi ganjil;
//  - berkas `www/js/*.js` yang lupa didaftarkan di `www/index.html` (atau sebaliknya).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const AKAR = new URL('..', import.meta.url).pathname;

export function periksaTeks(teks, nama, opsi = {}) {
  const temuan = [];
  const baris = teks.split('\n');
  baris.forEach((isi, i) => {
    const nomor = i + 1;
    if (/\bdebugger\b/.test(isi)) temuan.push({ nama, nomor, pesan: 'debugger tertinggal' });
    if (/^\s*var\s/.test(isi)) temuan.push({ nama, nomor, pesan: 'pakai let/const, bukan var' });
    if (/\beval\s*\(/.test(isi)) temuan.push({ nama, nomor, pesan: 'eval() tidak dipakai' });
    if (!opsi.izinkanConsole && /console\.(log|debug|info)\s*\(/.test(isi)) {
      temuan.push({ nama, nomor, pesan: 'console.log/debug/info tidak dipakai di aplikasi' });
    }
    if (/[ \t]+$/.test(isi)) temuan.push({ nama, nomor, pesan: 'spasi di akhir baris' });
    if (/\t/.test(isi)) temuan.push({ nama, nomor, pesan: 'tab mentah, pakai spasi' });
    if (isi.trim() !== '') {
      const spasiAwal = isi.length - isi.replace(/^ +/, '').length;
      if (spasiAwal % 2 !== 0) temuan.push({ nama, nomor, pesan: 'indentasi ganjil, pakai kelipatan 2 spasi' });
    }
  });
  return temuan;
}

function daftarBerkasJs(dir) {
  const keluar = [];
  for (const entri of readdirSync(join(AKAR, dir))) {
    if (entri.endsWith('.js') && statSync(join(AKAR, dir, entri)).isFile()) keluar.push(`${dir}/${entri}`);
  }
  return keluar.sort();
}

export function periksaRepo() {
  const temuan = [];
  const berkasJs = daftarBerkasJs('www/js');
  for (const berkas of berkasJs) {
    const teks = readFileSync(join(AKAR, berkas), 'utf8');
    temuan.push(...periksaTeks(teks, berkas));
  }
  const index = readFileSync(join(AKAR, 'www/index.html'), 'utf8');
  const dipakai = [...index.matchAll(/<script[^>]*src="js\/([^"]+)"/g)].map(m => `www/js/${m[1]}`);
  for (const berkas of berkasJs) {
    const jumlah = dipakai.filter(d => d === berkas).length;
    if (jumlah === 0) temuan.push({ nama: 'www/index.html', nomor: 0, pesan: `${berkas} belum didaftarkan sebagai <script>` });
    if (jumlah > 1) temuan.push({ nama: 'www/index.html', nomor: 0, pesan: `${berkas} didaftarkan ${jumlah} kali` });
  }
  for (const berkas of dipakai) {
    if (!berkasJs.includes(berkas)) temuan.push({ nama: 'www/index.html', nomor: 0, pesan: `<script src> menunjuk berkas yang tidak ada: ${berkas}` });
  }
  return temuan;
}

const dijalankanLangsung = process.argv[1] && relative(process.cwd(), process.argv[1]).endsWith('lint-js.mjs');
if (dijalankanLangsung) {
  const temuan = periksaRepo();
  for (const t of temuan) console.log(`GAGAL  ${t.nama}:${t.nomor} -> ${t.pesan}`);
  if (temuan.length === 0) console.log('LULUS  mulut skrip aplikasi bersih (debugger, var, eval, console, spasi, indentasi, pendaftaran berkas)');
  console.log(`\n${temuan.length} temuan`);
  process.exit(temuan.length === 0 ? 0 : 1);
}
