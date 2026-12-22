// Jalankan: node tests/aksesibilitas.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga aksesibilitas berkas tampilan (putaran 11):
//  - setiap kolom isian (input/select/textarea) yang terlihat punya nama: aria-label,
//    aria-labelledby, <label for>, atau dibungkus <label>;
//  - setiap gambar punya alternatif teks atau memang ditandai hiasan;
//  - bahasa halaman terisi dan tidak ada tabindex bernilai positif;
//  - pemindainya sendiri diuji dengan contoh yang sengaja dibuat cacat, supaya penjaga ini
//    bukan penjaga kosong;
//  - CI wajib menjalankan audit aksesibilitas di peramban pada pelabuhan yang sama dengan
//    pelabuhan runner (8765).
const fs = require('fs'), path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('www/index.html');
const workflow = read('.github/workflows/ci-stages.yml');
const skrip = read('tests/e2e/audit_aksesibilitas.py');

// Pemindai sederhana untuk berkas HTML statis: cukup untuk menangkap kolom/gambar yang kehilangan
// nama. Pemindai yang sesungguhnya (memperhitungkan unsur yang benar-benar terlihat dan urutan
// judul) berjalan di peramban lewat tests/e2e/audit_aksesibilitas.py.
function sisirHtml(teks) {
  const temuan = { tanpaNama: [], tanpaAlt: [], dasar: [] };
  const tag = /<(input|select|textarea)\b[^>]*>/gi;
  let m;
  while ((m = tag.exec(teks))) {
    const t = m[0];
    if (/type\s*=\s*["']hidden["']/i.test(t)) continue;
    const kelas = (t.match(/class\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    if (kelas.split(/\s+/).includes('hidden')) continue; // tersembunyi, tidak perlu nama
    if (/aria-label\s*=/i.test(t) || /aria-labelledby\s*=/i.test(t)) continue;
    const id = (t.match(/id\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (id && new RegExp(`<label\\b[^>]*for\\s*=\\s*["']${id}["']`, 'i').test(teks)) continue;
    const sebelum = teks.slice(0, m.index);
    const buka = sebelum.lastIndexOf('<label');
    if (buka !== -1 && sebelum.indexOf('</label>', buka) === -1) continue; // dibungkus label
    temuan.tanpaNama.push(id || t.slice(0, 60));
  }
  const img = /<img\b[^>]*>/gi;
  while ((m = img.exec(teks))) {
    const t = m[0];
    const alt = t.match(/alt\s*=\s*["']([^"']*)["']/i);
    const hiasan = /aria-hidden\s*=\s*["']true["']/i.test(t) || /role\s*=\s*["']presentation["']/i.test(t);
    if (!hiasan && (!alt || !alt[1].trim())) temuan.tanpaAlt.push(t.slice(0, 70));
  }
  const lang = (teks.match(/<html\b[^>]*\blang\s*=\s*["']([^"']*)["']/i) || [])[1];
  if (!lang || !lang.trim()) temuan.dasar.push('html lang kosong');
  const tab = /tabindex\s*=\s*["'](\d+)["']/gi;
  while ((m = tab.exec(teks))) {
    if (Number(m[1]) > 0) temuan.dasar.push(`tabindex ${m[1]}`);
  }
  return temuan;
}

console.log('Penjaga aksesibilitas berkas tampilan');
const hasil = sisirHtml(html);

test('setiap kolom isian di www/index.html punya nama yang terbaca', () => {
  assert.deepStrictEqual(hasil.tanpaNama, [], `kolom tanpa nama: ${hasil.tanpaNama.join(', ')}`);
});

test('setiap gambar punya alternatif teks atau ditandai hiasan', () => {
  assert.deepStrictEqual(hasil.tanpaAlt, [], `gambar tanpa alt: ${hasil.tanpaAlt.join(', ')}`);
});

test('bahasa halaman terisi dan tidak ada tabindex bernilai positif', () => {
  assert.deepStrictEqual(hasil.dasar, [], hasil.dasar.join(', '));
});

test('kontrol yang pernah tanpa nama tetap punya aria-label', () => {
  for (const id of ['qInput', 'scanInput', 'cartPick', 'logSearch', 'logFilter']) {
    const pola = new RegExp(`<[^>]*id\\s*=\\s*["']${id}["'][^>]*aria-label`, 'i');
    assert.ok(pola.test(html), `${id} wajib punya aria-label`);
  }
});

test('uji negatif: pemindai melaporkan contoh yang sengaja dibuat cacat', () => {
  const cacat = sisirHtml('<html><body><input id="tanpa"><select id="pilih"></select>'
    + '<img src="x.png"><img src="y.png" alt="">'
    + '<div tabindex="3"></div></body></html>');
  assert.strictEqual(cacat.tanpaNama.length, 2, 'dua kolom tanpa nama wajib terdeteksi');
  assert.strictEqual(cacat.tanpaAlt.length, 2, 'dua gambar tanpa alt wajib terdeteksi');
  assert.ok(cacat.dasar.some(t => t.indexOf('lang') !== -1), 'lang kosong wajib terdeteksi');
  assert.ok(cacat.dasar.some(t => t.indexOf('tabindex') !== -1), 'tabindex positif wajib terdeteksi');
  const benar = sisirHtml('<html lang="id"><body><label for="a">Nama</label><input id="a">'
    + '<img src="z.png" alt="Contoh"></body></html>');
  assert.deepStrictEqual(benar.tanpaNama, [], 'label for harus diterima sebagai nama');
  assert.deepStrictEqual(benar.tanpaAlt, [], 'alt terisi harus diterima');
});

test('skrip audit aksesibilitas memakai pelabuhan yang sama dengan CI', () => {
  assert.match(skrip, /STOKY_WEB/, 'skrip audit wajib membaca STOKY_WEB');
  assert.match(skrip, /127\.0\.0\.1:8765/, 'pelabuhan bawaan skrip audit wajib 8765');
  assert.match(skrip, /aria-label/, 'skrip audit wajib memeriksa nama aksesibel');
});

test('CI menjalankan audit aksesibilitas di peramban', () => {
  assert.match(workflow, /audit_aksesibilitas\.py/, 'CI wajib menjalankan audit aksesibilitas');
  assert.match(workflow, /aksesibilitas-e2e/, 'job audit aksesibilitas wajib ada');
  assert.match(workflow, /HASIL_AKSESIBILITAS/, 'gerbang hasil wajib menilai audit aksesibilitas');
});

console.log(`\n${pass} lulus, ${fail} gagal`);
if (fail) process.exit(1);
