// Jalankan: node tests/lint-js.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga linter skrip aplikasi (putaran 11): linter ringan dijalankan pada repo (wajib bersih),
// dan pada contoh yang sengaja dibuat cacat (wajib menemukan). Jadi linter ini bukan penjaga kosong.
const path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const pesan = t => t.pesan;

(async () => {
  console.log('Penjaga linter skrip aplikasi');
  const { periksaTeks, periksaRepo } = await import(path.join(__dirname, '..', 'scripts', 'lint-js.mjs'));

  await test('skrip aplikasi di repo bersih dari temuan linter', () => {
    const temuan = periksaRepo();
    assert.deepStrictEqual(temuan, [], temuan.map(t => `${t.nama}:${t.nomor} ${t.pesan}`).join(' | '));
  });

  await test('uji negatif: debugger, var, eval, dan console terdeteksi', () => {
    const contoh = [
      'function a() {',
      '  debugger;',
      '  var x = 1;',
      '  eval("x");',
      '  console.log(x);',
      '}',
    ].join('\n');
    const pesanTemuan = periksaTeks(contoh, 'contoh.js').map(pesan);
    assert.ok(pesanTemuan.some(t => t.includes('debugger')), 'debugger wajib terdeteksi');
    assert.ok(pesanTemuan.some(t => t.includes('var')), 'var wajib terdeteksi');
    assert.ok(pesanTemuan.some(t => t.includes('eval')), 'eval wajib terdeteksi');
    assert.ok(pesanTemuan.some(t => t.includes('console')), 'console wajib terdeteksi');
  });

  await test('uji negatif: spasi di akhir baris, tab, dan indentasi ganjil terdeteksi', () => {
    const contoh = 'function a() {\n   let x = 1; \n\tlet y = 2;\n}\n';
    const pesanTemuan = periksaTeks(contoh, 'contoh.js').map(pesan);
    assert.ok(pesanTemuan.some(t => t.includes('spasi di akhir baris')), 'spasi akhir baris wajib terdeteksi');
    assert.ok(pesanTemuan.some(t => t.includes('tab')), 'tab mentah wajib terdeteksi');
    assert.ok(pesanTemuan.some(t => t.includes('indentasi ganjil')), 'indentasi ganjil wajib terdeteksi');
  });

  await test('kode yang rapi tidak dilaporkan', () => {
    const contoh = 'function a() {\n  const x = 1;\n  return x;\n}\n';
    assert.deepStrictEqual(periksaTeks(contoh, 'bersih.js'), []);
  });

  await test('setiap berkas www/js wajib terdaftar tepat sekali di index.html', () => {
    const fs = require('fs');
    const index = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
    const berkas = fs.readdirSync(path.join(__dirname, '..', 'www', 'js')).filter(f => f.endsWith('.js'));
    for (const f of berkas) {
      const jumlah = (index.match(new RegExp(`src="js/${f.replace('.', '\\.')}"`, 'g')) || []).length;
      assert.strictEqual(jumlah, 1, `${f} wajib didaftarkan tepat sekali (sekarang ${jumlah})`);
    }
  });

  await test('CI Tahap 1 menjalankan linter skrip aplikasi', () => {
    const fs = require('fs');
    const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci-stages.yml'), 'utf8');
    assert.match(workflow, /node scripts\/lint-js\.mjs/, 'linter wajib jadi langkah di Tahap 1 CI');
  });

  console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();
