// Jalankan: node tests/ocr-pintar.test.js   (butuh Node 18+, tanpa dependensi)
// Penjaga "OCR pintar" (issue #36):
//  - kebijakan jaringan Android hanya mengizinkan HTTPS (tanpa sertifikat pengguna) dan manifest
//    benar-benar menyambungkannya;
//  - bantuan awan BAWAAN NONAKTIF: tanpa dinyalakan pemiliknya, tidak ada foto yang dikirim ke
//    Worker, dan seluruh pembacaan tetap terjadi di perangkat;
//  - bantuan awan hanya dicoba saat hasil perangkat kurang yakin, dan hasilnya dipakai hanya bila
//    jumlah barisnya lebih banyak; kegagalan jaringan tidak pernah menghapus hasil perangkat;
//  - kiriman ke Worker hanya memuat foto yang sedang dibaca (tanpa data stok/keranjang);
//  - tidak ada kunci rahasia di dalam kode aplikasi.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
let pass = 0, fail = 0;
const test = (name, fn) => {
  try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); }
};
const testAsync = async (name, fn) => {
  try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); }
};

const root = path.join(__dirname, '..');
const baca = (berkas) => fs.readFileSync(path.join(root, berkas), 'utf8');
const xmlNative = baca('android-native/res/xml/network_security_config.xml');
const xmlApp = baca('android/app/src/main/res/xml/network_security_config.xml');
const manifest = baca('android/app/src/main/AndroidManifest.xml');
const sumberOcr = baca('www/js/06e-ocr-pintar.js');
const sumberConfig = baca('www/js/01-config.js');
const sumberAi = baca('www/js/07-ai.js');
const sumberMlOcr = baca('android-native/MlOcrPlugin.java');
const sumberMlOcrApp = baca('android/app/src/main/java/com/stoky/kyy/MlOcrPlugin.java');

// ---------- DOM palsu secukupnya ----------
const buatRuang = (aiAda, simpanAwal) => {
  const simpul = {};
  const simpanan = new Map(Object.entries(simpanAwal || {}));
  const panggilan = [];
  const pesan = [];
  const buatSimpul = (id) => ({
    id, textContent: '', value: '', onclick: null, attrs: {}, _h: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener(t, cb) { this._h[t] = cb; },
    querySelectorAll: () => [], querySelector: () => null, focus() {}, click() {}
  });
  simpul.ocrAwanToggle = buatSimpul('ocrAwanToggle');
  simpul.ocrAwanStatus = buatSimpul('ocrAwanStatus');
  for (const id of ['kacaOptions', 'warnaOptions', 'warnaManualStatus']) simpul[id] = buatSimpul(id);

  const ctx = {
    console,
    document: {
      documentElement: buatSimpul('html'),
      getElementById: (id) => simpul[id] || null,
      createElement: () => buatSimpul(''),
      head: { appendChild() {} }
    },
    localStorage: {
      getItem: (k) => (simpanan.has(k) ? simpanan.get(k) : null),
      setItem: (k, v) => { simpanan.set(k, String(v)); },
      removeItem: (k) => { simpanan.delete(k); }
    },
    window: {},
    $: (id) => simpul[id] || null,
    toast: (teks) => pesan.push(teks),
    photoOcrTexts: ['NOTA UJI\nbarang a 1 x 1000'],
    prepareForAi: async (berkas) => 'GAMBAR:' + berkas,
    detectReceiptItems: () => [{ name: 'barang a', category: 'lain', qty: 1, buy_price: 1000, verified: true }],
    getKnownReceiptNames: () => ['barang a'],
    alignReceiptItemsToStock: (items) => items.map((it) => ({ ...it, cocok: true })),
    aiHeaders: () => ({ 'content-type': 'application/json' })
  };
  // Jalur AI hanya ada kalau diminta: dipakai untuk menguji keadaan "Worker belum siap".
  if (aiAda) {
    ctx.callWorker = async (opsi) => { panggilan.push(opsi); return ctx.balasanAwan; };
    ctx.analyzeAiPhotos = () => ({ items: (ctx.itemAwan || []).map((n, i) => ({ name: n || `awan ${i}`, qty: 1 })), summary: 'ringkas' });
  }
  vm.createContext(ctx);
  vm.runInContext(sumberConfig + sumberOcr +
    '\nthis.API={ocrAwanNaikkanHasil,ocrAwanAktif,ocrHasilLemah,ocrAwanStatusTeks,ocrAwanSiap,OCR_AWAN_SIMPAN_KUNCI};', ctx);

  return {
    ctx, simpul, simpanan, panggilan, pesan,
    api: () => ctx.API,
    // Balasan Worker yang dipakai: satu foto dengan sejumlah baris barang.
    setBalasan(jumlah) {
      ctx.itemAwan = Array.from({ length: jumlah }, (_, i) => `awan ${i}`);
      ctx.balasanAwan = { photos: [{ printedTotal: 0, printedQty: 0, items: ctx.itemAwan.map((n) => ({ name: n, qty: 1 })) }] };
    },
    setGagal(pesanGagal) {
      ctx.callWorker = async (opsi) => { panggilan.push(opsi); throw new Error(pesanGagal); };
    }
  };
};

// ---------- 1. Kebijakan jaringan Android ----------
test('kebijakan jaringan Android ada di dua lokasi dan isinya sama', () => {
  assert.equal(xmlApp, xmlNative, 'salinan network security config di android/app dan android-native wajib sama');
});

test('kebijakan jaringan hanya mengizinkan HTTPS dengan sertifikat sistem', () => {
  assert.match(xmlApp, /<base-config cleartextTrafficPermitted="false">/, 'http:// biasa wajib diblokir');
  assert.match(xmlApp, /<certificates src="system" \/>/, 'sertifikat sistem wajib dipercaya');
  assert.doesNotMatch(xmlApp, /<certificates src="user"/, 'sertifikat yang dipasang pengguna tidak boleh dipercaya');
  assert.doesNotMatch(xmlApp, /cleartextTrafficPermitted="true"/, 'tidak boleh ada pengecualian teks terbuka');
  assert.match(xmlApp, /<domain-config cleartextTrafficPermitted="false">[\s\S]*divine-river-db90\.ibnusholeh152\.workers\.dev[\s\S]*<\/domain-config>/,
    'domain Worker wajib didaftarkan dengan aturan HTTPS tegas');
});

test('manifest menyambungkan kebijakan jaringan tanpa izin tambahan', () => {
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/, 'manifest wajib memakai kebijakan jaringan itu');
  assert.doesNotMatch(manifest, /usesCleartextTraffic/, 'manifest tidak boleh memaksa teks terbuka');
  const izin = [...manifest.matchAll(/<uses-permission[^>]*android:name="android\.permission\.([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(izin, ['INTERNET'], 'hanya izin internet yang boleh diminta');
});

// ---------- 2. Sakelar bantuan awan ----------
test('bantuan awan bawaan nonaktif dan tidak menyimpan apa pun', () => {
  const ruang = buatRuang(true, {});
  assert.equal(ruang.api().ocrAwanAktif(), false, 'bantuan awan wajib mati secara bawaan');
  assert.equal(ruang.simpanan.get('stok_hp_v4_ocr_awan'), undefined, 'tidak ada pilihan tersimpan sebelum dinyalakan');
  assert.equal(ruang.simpul.ocrAwanToggle.getAttribute('aria-checked'), 'false', 'sakelar wajib terbaca mati');
  assert.match(ruang.simpul.ocrAwanToggle.textContent, /nonaktif/, 'label sakelar wajib menyebut nonaktif');
  const status = ruang.api().ocrAwanStatusTeks();
  assert.match(status, /perangkat/, 'status wajib menyebut pembacaan di perangkat');
  assert.match(status, /Worker/, 'status wajib menyebut Worker tidak dipakai saat mati');
});

test('sakelar tidak bisa dinyalakan bila jalur Worker belum dimuat', () => {
  const ruang = buatRuang(false, {});
  assert.equal(ruang.api().ocrAwanSiap(), false, 'jalur AI wajib terbaca belum siap');
  ruang.simpul.ocrAwanToggle.onclick();
  assert.equal(ruang.api().ocrAwanAktif(), false, 'sakelar tidak boleh menyala tanpa jalur AI');
  assert.equal(ruang.simpanan.get('stok_hp_v4_ocr_awan'), undefined, 'tidak ada pilihan tersimpan');
  assert.match(ruang.pesan.join(' '), /belum tersedia/, 'pengguna wajib diberi tahu alasannya');
});

test('sakelar menyalakan dan mematikan bantuan awan beserta catatannya', () => {
  const ruang = buatRuang(true, {});
  ruang.simpul.ocrAwanToggle.onclick();
  assert.equal(ruang.api().ocrAwanAktif(), true, 'sekali tekan wajib menyalakan bantuan awan');
  assert.equal(ruang.simpanan.get('stok_hp_v4_ocr_awan'), '1', 'pilihan wajib tersimpan lokal');
  assert.equal(ruang.simpul.ocrAwanToggle.getAttribute('aria-checked'), 'true', 'sakelar wajib terbaca menyala');
  assert.match(ruang.api().ocrAwanStatusTeks(), /kuota/, 'catatan wajib menyebut biaya kuota saat menyala');
  ruang.simpul.ocrAwanToggle.onclick();
  assert.equal(ruang.api().ocrAwanAktif(), false, 'tekan kedua wajib mematikan lagi');
  assert.equal(ruang.simpanan.get('stok_hp_v4_ocr_awan'), undefined, 'pilihan wajib dibersihkan saat mati');
});

// ---------- 3. Perilaku pengiriman foto ----------
(async () => {
  await testAsync('saat bantuan awan mati, tidak ada foto yang dikirim ke Worker', async () => {
    const ruang = buatRuang(true, {});
    ruang.setBalasan(3);
    const hasil = await ruang.api().ocrAwanNaikkanHasil(['foto1'], 0, 0, () => {});
    assert.equal(hasil, null, 'bantuan awan mati wajib tidak menghasilkan apa pun');
    assert.equal(ruang.panggilan.length, 0, 'Worker tidak boleh dihubungi saat bantuan awan mati');
  });

  await testAsync('hasil perangkat yang sudah yakin tidak dikirim ke Worker', async () => {
    const ruang = buatRuang(true, {});
    ruang.setBalasan(9);
    const hasil = await ruang.api().ocrAwanNaikkanHasil(['foto1'], 3, 0, () => {});
    assert.equal(hasil, null, 'hasil kuat tidak boleh diganggu bantuan awan');
    assert.equal(ruang.panggilan.length, 0, 'Worker tidak boleh dihubungi saat hasil perangkat sudah yakin');
    assert.equal(ruang.api().ocrHasilLemah(3, 0), false, 'tiga baris tanpa gagal wajib terbaca yakin');
    assert.equal(ruang.api().ocrHasilLemah(0, 0), true, 'nol baris wajib terbaca lemah');
    assert.equal(ruang.api().ocrHasilLemah(3, 1), true, 'satu foto gagal wajib terbaca lemah');
  });

  await testAsync('bantuan awan dipakai saat hasil perangkat lemah dan hasilnya lebih banyak', async () => {
    const ruang = buatRuang(true, { 'stok_hp_v4_ocr_awan': '1' });
    ruang.setBalasan(3);
    const pesan = [];
    const hasil = await ruang.api().ocrAwanNaikkanHasil(['foto1'], 0, 0, (t) => pesan.push(t));
    assert.ok(hasil, 'bantuan awan wajib menghasilkan baris baru saat hasil perangkat lemah');
    assert.equal(hasil.items.length, 3, 'baris dari Worker wajib dipakai');
    assert.equal(hasil.jumlahFoto, 1, 'jumlah foto yang dibaca wajib dilaporkan');
    assert.match(pesan.join(' '), /mencoba bantuan awan/, 'status wajib menyebut percobaan bantuan awan');
    assert.equal(ruang.panggilan.length, 1, 'Worker hanya dihubungi sekali untuk satu foto');
  });

  await testAsync('kiriman ke Worker hanya memuat foto yang sedang dibaca', async () => {
    const ruang = buatRuang(true, { 'stok_hp_v4_ocr_awan': '1' });
    ruang.setBalasan(2);
    await ruang.api().ocrAwanNaikkanHasil(['foto1'], 0, 0, () => {});
    assert.equal(ruang.panggilan.length, 1, 'satu kiriman untuk satu foto');
    const badan = JSON.parse(ruang.panggilan[0].body);
    assert.deepEqual(Object.keys(badan).sort(), ['imageCandidates', 'imageData', 'imageOcrTexts'],
      'kiriman wajib hanya memuat data foto yang sedang dibaca, tanpa data stok/keranjang');
    assert.deepEqual(badan.imageData, ['GAMBAR:foto1'], 'gambar yang dikirim wajib foto yang sedang dibaca');
    assert.equal(typeof ruang.panggilan[0].headers['content-type'], 'string', 'tajuk kiriman wajib disertakan');
  });

  await testAsync('hasil awan yang tidak menambah baris diabaikan', async () => {
    const ruang = buatRuang(true, { 'stok_hp_v4_ocr_awan': '1' });
    ruang.setBalasan(5);
    const pesan = [];
    // Lima baris terbaca tetapi satu foto gagal, jadi hasil perangkat masih dianggap kurang yakin.
    const hasil = await ruang.api().ocrAwanNaikkanHasil(['foto1'], 5, 1, (t) => pesan.push(t));
    assert.equal(hasil, null, 'baris yang sama banyaknya tidak boleh menimpa hasil perangkat');
    assert.match(pesan.join(' '), /tidak menambah baris baru/, 'status wajib menjelaskan kenapa tetap memakai hasil perangkat');
  });

  await testAsync('kegagalan jaringan tidak menghapus hasil perangkat', async () => {
    const ruang = buatRuang(true, { 'stok_hp_v4_ocr_awan': '1' });
    ruang.setGagal('Worker sedang tidak bisa dihubungi');
    const pesan = [];
    const hasil = await ruang.api().ocrAwanNaikkanHasil(['foto1'], 0, 0, (t) => pesan.push(t));
    assert.equal(hasil, null, 'kegagalan wajib dibalas null, bukan melempar galat');
    assert.match(pesan.join(' '), /tidak terpakai/, 'status wajib menyebut bantuan awan tidak terpakai');
    assert.match(pesan.join(' '), /Hasil perangkat tetap dipakai/, 'status wajib menegaskan hasil perangkat tetap dipakai');
  });

  await testAsync('tanpa foto yang dikirim, bantuan awan tidak dipanggil', async () => {
    const ruang = buatRuang(true, { 'stok_hp_v4_ocr_awan': '1' });
    ruang.setBalasan(4);
    assert.equal(await ruang.api().ocrAwanNaikkanHasil([], 0, 0, () => {}), null, 'tanpa foto wajib tidak ada kiriman');
    assert.equal(ruang.panggilan.length, 0, 'Worker tidak boleh dihubungi tanpa foto');
  });

  // ---------- 4. Batas waktu AI dan pelepasan memori OCR ----------
  await testAsync('permintaan Worker AI dibatalkan setelah batas waktu klien dan membersihkan timer', async () => {
    let callbackBatas = null, durasiBatas = 0, sinyal = null, timerDibersihkan = 0;
    const nodes = {};
    const ctx = {
      AI_ENDPOINT: 'https://worker.example/ai',
      AI_APP_TOKEN: '',
      AbortController,
      localStorage: { removeItem() {} },
      window: {},
      document: {},
      $: (id) => (nodes[id] ||= { onclick: null, disabled: false, textContent: '', value: '' }),
      setTimeout: (fn, ms) => { callbackBatas = fn; durasiBatas = ms; return 17; },
      clearTimeout: (id) => { if (id === 17) timerDibersihkan++; },
      fetch: async (_url, init) => {
        sinyal = init.signal;
        return await new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          }, { once: true });
        });
      }
    };
    vm.createContext(ctx);
    vm.runInContext(sumberAi, ctx);
    const janji = vm.runInContext('callWorker({ method: "POST" })', ctx);
    assert.equal(durasiBatas, 85000, 'timeout klien harus lebih panjang dari timeout Worker 70 detik');
    assert.ok(sinyal && !sinyal.aborted, 'AbortSignal harus diteruskan ke fetch');
    callbackBatas();
    await assert.rejects(janji, /85 detik/, 'timeout harus menghasilkan pesan yang dapat ditindaklanjuti');
    assert.equal(sinyal.aborted, true, 'request harus benar-benar dibatalkan');
    assert.equal(timerDibersihkan, 1, 'timer harus dibersihkan setelah request selesai');
  });

  test('bitmap ML Kit dibebaskan setelah callback sukses maupun gagal', () => {
    assert.equal(sumberMlOcr, sumberMlOcrApp, 'dua salinan plugin native harus identik');
    assert.match(sumberMlOcr, /private static void releaseOcrResources/);
    assert.match(sumberMlOcr, /bitmap != null && !bitmap\.isRecycled\(\)/);
    assert.match(sumberMlOcr, /bitmap\.recycle\(\)/);
    assert.match(sumberMlOcr, /finally\s*\{\s*releaseOcrResources\(recognizer, bmp\);/);
    assert.match(sumberMlOcr, /addOnFailureListener/);
  });

  // ---------- 5. Tidak ada kunci rahasia ----------
  test('tidak ada kunci rahasia di dalam kode aplikasi', () => {
    assert.match(sumberConfig, /const AI_APP_TOKEN = '';/, 'token aplikasi wajib kosong di repo (diisi saat build, bukan disimpan)');
    assert.doesNotMatch(sumberOcr, /Bearer|api_key|apiKey|secret|password/i, 'modul OCR tidak boleh memuat kunci rahasia');
    assert.match(sumberOcr, /token yang sudah disuntikkan saat build/, 'alasan token disuntikkan wajib dijelaskan di komentar');
  });

  console.log(`\n${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();
