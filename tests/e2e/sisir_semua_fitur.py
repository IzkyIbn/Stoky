# Sisir semua sistem dan fungsi Stoky (tahap awal Bug Hunter).
#
# Tujuan: mencari elemen yang ketukannya bisa "nyangkut" di WebView Android, yaitu pola yang sudah
# terbukti pada chip filter dan tombol baris Stok: jari MENEKAN elemen, isi daftar DIGAMBAR ULANG di
# antara tekan dan angkat, lalu peristiwa "click" tidak pernah sampai sehingga tombol tampak mati.
#
# Cara membuktikan satu elemen memang punya cacat itu (tanpa menebak):
#   1. kontrol  : ketuk sungguhan (pointerdown -> pointerup -> click) harus mengubah keadaan aplikasi,
#   2. perlakuan: kirim pointerdown pada elemen, gambarkan ulang daftarnya, lalu kirim pointerup di
#      titik yang sama (urutan yang terekam di WebView). Kalau aksi hanya bergantung pada peristiwa
#      click, keadaannya tidak berubah.
#   Elemen dianggap CACAT hanya kalau kontrol berubah tetapi perlakuan tidak.
#
# Selain itu diperiksa juga kontras warna teks pada warna baru (tombol tutup/buka semua serta kolom
# Modal dan Jual) supaya tidak mengulang bug kontras tema gelap.
#
# Jalankan dari akar repo:
#   python3 -m http.server 8791 --directory www &
#   python3 tests/e2e/sisir_semua_fitur.py
import json
import os
import sys

from playwright.sync_api import sync_playwright

URL = os.environ.get('STOKY_WEB', 'http://127.0.0.1:8791/index.html')
UKURAN = (393, 851)
ARTIFACT = os.environ.get('STOKY_ARTIFACT_DIR', 'artifacts/sisir')

# Keadaan aplikasi yang dipakai sebagai bukti "ada yang berubah atau tidak".
PROBE = """(() => JSON.stringify({
  view: (document.querySelector('.view.active') || {id: ''}).id || '',
  modal: Array.from(document.querySelectorAll('.backdrop.open')).map(m => m.id),
  items: items.map(i => [i.id, i.qty, i.buy_price, i.sell_price, i.name]),
  cart: cart.map(c => [c.id, c.qty]),
  logs: logs.length,
  mode: cartMode,
  tampilan: stockViewMode,
  folder: Array.from(folderTertutup || []),
  tema: document.documentElement.dataset.theme,
  toko: storeName,
  filter: [document.getElementById('fCat').value, document.getElementById('fBrand').value,
           document.getElementById('fStatus').value, document.getElementById('qInput').value],
  recent: recentQ.slice(0, 5),
  pengingat: localStorage.getItem('stok_hp_v4_suggestion_restock_list') || '',
  teks: document.getElementById('toast').textContent
}))()"""

# urutan ketukan asli: jari menekan, lalu mengangkat.
TEKAN = """(sel)=>{const el=document.querySelector(sel); if(!el) return null;
  const r=el.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2;
  window.__titik={x:x,y:y};
  el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,
    clientX:x,clientY:y,button:0,buttons:1,isPrimary:true,pointerId:1,pointerType:'touch'}));
  return {x:x,y:y};}"""
ANGKAT = """()=>{const t=window.__titik; if(!t) return null;
  const sasaran=document.elementFromPoint(t.x,t.y)||document.body;
  sasaran.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,composed:true,
    clientX:t.x,clientY:t.y,button:0,buttons:0,isPrimary:true,pointerId:1,pointerType:'touch'}));
  return sasaran.id || sasaran.className || sasaran.tagName;}"""

# Wadah yang isinya digambar ulang setiap satu aksi selesai: nama, pemilih, perintah gambar ulang,
# keadaan awal yang perlu disiapkan supaya isinya ada, dan jumlah tombol yang disisir.
WADAH = [
    ('tabel Stok (#tbody)', '#tbody', 'renderInventory()',
     "stockViewMode='tabel'; switchView('viewStock'); renderAll()", 4),
    ('folder Stok (#stockFolders)', '#stockFolders', 'renderInventory()',
     "stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll()", 4),
    ('daftar keranjang (#cartList)', '#cartList', 'renderCart()',
     "cart=[]; addToCart(items[0].id); addToCart(items[1].id); switchView('viewCart'); renderCart()", 4),
    ('hasil pencarian (#searchResults)', '#searchResults', 'renderInventory()',
     "switchView('viewSearch'); document.getElementById('qInput').value='a'; renderInventory()", 4),
    # Chip filter diuji dengan satu saringan aktif, karena chip "Semua" pada keadaan bawaan memang
    # tidak punya apa pun untuk diubah (nilai saringannya sudah "ALL") sehingga hasilnya tak terbaca.
    ('chip kategori (#categoryButtons)', '#categoryButtons', 'renderInventory()',
     "switchView('viewSearch'); document.getElementById('fCat').value='Aksesoris'; renderInventory()", 4),
    ('chip merek (#brandButtons)', '#brandButtons', 'renderInventory()',
     "switchView('viewSearch'); document.getElementById('fBrand').value='Sony'; renderInventory()", 4),
    ('chip pencarian terakhir (#chipsRow)', '#chipsRow', 'renderChips()',
     "recentQ=['LCD','Baterai']; renderChips()", 3),
    ('saran pengingat (#suggestionCardsLCD)', '#suggestionCardsLCD', 'suggestionRender()',
     "switchView('viewSuggestions'); suggestionRender()", 3),
    ('pengingat tersimpan (#suggestionSavedList)', '#suggestionSavedList', 'suggestionRenderSaved()',
     "switchView('viewSuggestions'); suggestionRender()", 2),
    ('kesehatan data (#smartStockHealth)', '#smartStockHealth', 'renderSmartStockHealth()',
     "items[1].sku=items[0].sku; renderAll(); switchView('viewStock')", 4),
    ('daftar menipis (#lowList)', '#lowList', 'renderAnalytics()',
     "items.forEach(i => { i.qty = 1; }); renderAll(); switchView('viewDashboard')", 3),
]

# Tombol yang memicu unduhan atau dialog cetak: bukan soal ketukan, diuji di tempat lain.
LEWATI_ID = {'openExportBtn', 'backupJsonBtn', 'printBtn', 'tplBtn', 'downloadCsvBtn',
             'restoreJsonInput', 'chooseReceiptPhotosBtn', 'chooseStoreLogoBtn'}

hasil_sisir = []
cacat = []
fails = 0


def rasio(warna_a, warna_b):
    """Rasio kontras WCAG antara dua warna CSS (mendukung heksadesimal, rgb(), dan color(srgb ...))."""
    def kanal(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    def baca(w):
        w = str(w).strip()
        if w.startswith('#'):
            h = w[1:]
            if len(h) == 3:
                h = ''.join(ch * 2 for ch in h)
            return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
        if w.startswith('rgb'):
            angka = w[w.index('(') + 1:w.index(')')].replace('%', '').split(',')
            return [float(x) for x in angka[:3]]
        if w.startswith('color('):
            angka = w[w.index('(') + 1:w.index(')')].split()
            angka = [x for x in angka if x != 'srgb']
            return [float(x) * 255 for x in angka[:3]]
        return None

    a, b = baca(warna_a), baca(warna_b)
    if not a or not b:
        return None
    la = 0.2126 * kanal(a[0]) + 0.7152 * kanal(a[1]) + 0.0722 * kanal(a[2])
    lb = 0.2126 * kanal(b[0]) + 0.7152 * kanal(b[1]) + 0.0722 * kanal(b[2])
    return round((max(la, lb) + 0.05) / (min(la, lb) + 0.05), 2)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': UKURAN[0], 'height': UKURAN[1]}, has_touch=True,
                              is_mobile=True, accept_downloads=True)
    page = ctx.new_page()
    galat_konsol = []
    page.on('pageerror', lambda e: galat_konsol.append(str(e)))
    page.on('dialog', lambda d: d.accept())
    page.on('download', lambda d: None)
    os.makedirs(ARTIFACT, exist_ok=True)

    def ok(nama, kondisi, info=''):
        global fails
        fails += 0 if kondisi else 1
        hasil_sisir.append((nama, bool(kondisi), '' if kondisi else str(info)))
        print(('PASS' if kondisi else 'FAIL'), nama, '' if kondisi else info)

    def ev(js, arg=None):
        return page.evaluate(js) if arg is None else page.evaluate(js, arg)

    def muat(persiapan=None):
        page.goto(URL)
        page.wait_for_load_state('load')
        page.evaluate('localStorage.clear()')
        page.goto(URL)
        page.wait_for_load_state('load')
        if persiapan:
            ev(persiapan)
            page.wait_for_timeout(120)
        page.wait_for_timeout(90)

    def tandai_tombol(wadah):
        """Beri penanda sementara pada tombol wadah supaya target kontrol dan perlakuan pasti sama."""
        return ev("""(sel)=>{const w=document.querySelector(sel); if(!w) return [];
          const daftar=Array.from(w.querySelectorAll('button'));
          daftar.forEach((b,i)=>{b.setAttribute('data-sisir',''+i);});
          return daftar.map((b,i)=>({sel:'[data-sisir="'+i+'"]', id:b.id||'',
            teks:(b.textContent||'').trim().slice(0,26), nonaktif:!!b.disabled,
            tampak: !!(b.offsetWidth||b.offsetHeight)}));}""", wadah)

    def tengahkan(pemilih):
        ev("(sel)=>{const e=document.querySelector(sel); if(e&&e.scrollIntoView) e.scrollIntoView({block:'center'});}", pemilih)
        page.wait_for_timeout(60)
        return ev("""(sel)=>{const e=document.querySelector(sel); if(!e) return null;
          const r=e.getBoundingClientRect(); if(!r.width||!r.height) return null;
          const x=r.left+r.width/2, y=r.top+r.height/2;
          return (x<2||y<2||x>innerWidth-2||y>innerHeight-2) ? null : {x:x,y:y};}""", pemilih)

    print('== Sisir ketukan pada elemen yang digambar ulang ==')
    kandidat = 0
    for nama_wadah, wadah, gambar_ulang, persiapan, batas in WADAH:
        muat(persiapan)
        tombol = tandai_tombol(wadah)
        if not tombol:
            print(f'SKIP {nama_wadah}: tidak ada tombol pada keadaan uji')
            continue
        for t in tombol[:batas]:
            if t['id'] in LEWATI_ID or t['nonaktif'] or not t['tampak']:
                continue
            # Kontrol: ketukan asli harus mengubah keadaan.
            muat(persiapan)
            tanda2 = tandai_tombol(wadah)
            if not any(x['sel'] == t['sel'] for x in tanda2):
                continue
            sebelum = ev(PROBE)
            pos = tengahkan(t['sel'])
            if not pos:
                continue
            kandidat += 1
            page.mouse.move(pos['x'], pos['y'])
            page.mouse.down()
            page.mouse.up()
            page.wait_for_timeout(200)
            kontrol = ev(PROBE)
            if kontrol == sebelum:
                print(f'  (tak diuji) {nama_wadah} · "{t["teks"]}": ketukan asli pun tidak mengubah keadaan')
                continue
            # Perlakuan: tekan, gambar ulang daftarnya, lalu angkat jari (tanpa click).
            muat(persiapan)
            if not any(x['sel'] == t['sel'] for x in tandai_tombol(wadah)):
                continue
            if not tengahkan(t['sel']):
                continue
            ev(TEKAN, t['sel'])
            ev(gambar_ulang)
            page.wait_for_timeout(90)
            ev(ANGKAT)
            page.wait_for_timeout(200)
            perlakuan = ev(PROBE)
            if perlakuan == sebelum:
                cacat.append((nama_wadah, t['teks'], t['sel']))
                print(f'  CACAT  {nama_wadah} · "{t["teks"]}"')
            else:
                print(f'  aman   {nama_wadah} · "{t["teks"]}"')

    ok('sisir ketukan selesai tanpa menjatuhkan aplikasi', not galat_konsol, galat_konsol[:2])
    ok(f'ketukan pada elemen yang digambar ulang sudah tahan di {kandidat - len(cacat)} dari {kandidat} titik uji',
       len(cacat) == 0, 'cacat: ' + '; '.join(f'{w} · {t}' for w, t, _ in cacat))

    print('\n== Sistem dan fungsi lain ==')
    muat()

    pindah = ev("""(() => {
      const urut = ['viewDashboard', 'viewStock', 'viewCart', 'viewSearch', 'viewSuggestions', 'viewLogs', 'viewSettings'];
      const hasil = [];
      for (const v of urut) { switchView(v); hasil.push((document.querySelector('.view.active') || {id: ''}).id || ''); }
      switchView('viewDashboard');
      return hasil;
    })()""")
    ok('tujuh tab berpindah berurutan tanpa macet',
       pindah == ['viewDashboard', 'viewStock', 'viewCart', 'viewSearch', 'viewSuggestions', 'viewLogs',
                  'viewSettings'], pindah)

    angka = ev("""(() => {
      switchView('viewStock'); document.getElementById('openAddBtn').click();
      const b = document.getElementById('cBuy'), s = document.getElementById('cSell');
      const awal = [b.value, s.value];
      b.focus(); const fokus = b.value; b.value = '11500'; b.blur();
      s.focus(); s.blur();
      const akhir = [b.value, s.value];
      switchView('viewDashboard');
      return { awal, fokus, akhir };
    })()""")
    ok('kolom Modal/Jual: 0 bawaan hilang saat ditekan dan kembali 0 bila ditinggal kosong',
       angka['awal'] == ['0', '0'] and angka['fokus'] == '' and angka['akhir'] == ['11500', '0'], angka)

    lipat = ev("""(() => {
      stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll();
      const t = document.getElementById('folderToggleAll');
      const baca = () => { const g = getComputedStyle(t);
        return { teks: t.textContent.trim(), kelas: t.className, warna: g.color, latar: g.backgroundColor }; };
      const sebelum = baca();
      t.click(); const sesudah = baca();
      t.click(); const kembali = baca();
      return { sebelum, sesudah, kembali };
    })()""")
    print('  tombol tutup/buka semua:', json.dumps(lipat, ensure_ascii=False))
    ok('tombol Tutup semua berwarna merah dan Buka semua berwarna hijau',
       'tutup-semua' in lipat['sebelum']['kelas'] and 'buka-semua' in lipat['sesudah']['kelas']
       and 'tutup-semua' in lipat['kembali']['kelas'], lipat)

    # Kontras warna baru pada ketiga mode tema.
    rincian_kontras = {}
    for mode, tombol in (('terang', 'themeLightBtn'), ('gelap', 'themeDarkBtn'), ('sistem', 'themeSystemBtn')):
        ev(f"document.getElementById('{tombol}').click()")
        page.wait_for_timeout(320)
        mode_efektif = ev("document.documentElement.dataset.themeEffective || document.documentElement.dataset.theme")
        nilai = ev("""(() => {
          const s = getComputedStyle(document.documentElement);
          const latarNyata = (e) => { let n = e;
            while (n && n !== document.documentElement) {
              const c = getComputedStyle(n).backgroundColor;
              if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c;
              n = n.parentElement;
            }
            return getComputedStyle(document.body).backgroundColor; };
          const ambil = (sel) => { const e = document.querySelector(sel); if (!e) return null;
            const g = getComputedStyle(e); return { color: g.color, latar: latarNyata(e) }; };
          stockViewMode='tabel'; switchView('viewStock'); renderAll();
          const hasilBaca = {};
          const ukur = (nama, sel) => { const a = ambil(sel); if (a) hasilBaca[nama] = a; };
          // Kepala dan baris tabel diukur saat mode tabel menyala, sebelum modal dibuka.
          ukur('__KEPALA_MODAL', '[data-harga="kepala-modal"]');
          ukur('__KEPALA_JUAL', '[data-harga="kepala-jual"]');
          ukur('__BARIS_MODAL', '[data-harga="modal-baris"]');
          ukur('__BARIS_JUAL', '[data-harga="jual-baris"]');
          document.getElementById('openAddBtn').click();
          switchView('viewStock');
          const hasil = {
            okVar: s.getPropertyValue('--ok').trim(), okTeks: s.getPropertyValue('--ok-contrast').trim(),
            dangerVar: s.getPropertyValue('--danger').trim(), dangerTeks: s.getPropertyValue('--danger-contrast').trim(),
            tutup: ambil('#folderToggleAll'),
            kolomModal: ambil('[data-harga="modal"]'), kolomJual: ambil('[data-harga="jual"]'),
            labelModal: ambil('[data-harga="label-modal"]'), labelJual: ambil('[data-harga="label-jual"]'),
            kepalaModal: hasilBaca['__KEPALA_MODAL'], kepalaJual: hasilBaca['__KEPALA_JUAL'],
            barisModal: hasilBaca['__BARIS_MODAL'], barisJual: hasilBaca['__BARIS_JUAL'],
            teks: document.getElementById('folderToggleAll').textContent.trim()
          };
          document.querySelectorAll('.backdrop.open').forEach(m => m.classList.remove('open'));
          return hasil;
        })()""")
        rincian_kontras[mode] = {'efektif': mode_efektif, **nilai}
        print(f'  mode {mode} ({mode_efektif}):', json.dumps(nilai, ensure_ascii=False))
        for nama, warna_teks, warna_latar in (
            ('teks tombol tutup semua', (nilai['tutup'] or {}).get('color'), (nilai['tutup'] or {}).get('latar')),
            ('angka di kolom Modal', (nilai['kolomModal'] or {}).get('color'), (nilai['kolomModal'] or {}).get('latar')),
            ('angka di kolom Jual', (nilai['kolomJual'] or {}).get('color'), (nilai['kolomJual'] or {}).get('latar')),
            ('label Modal', (nilai['labelModal'] or {}).get('color'), (nilai['labelModal'] or {}).get('latar')),
            ('label Jual', (nilai['labelJual'] or {}).get('color'), (nilai['labelJual'] or {}).get('latar')),
            ('kepala tabel Modal', (nilai['kepalaModal'] or {}).get('color'), (nilai['kepalaModal'] or {}).get('latar')),
            ('kepala tabel Jual', (nilai['kepalaJual'] or {}).get('color'), (nilai['kepalaJual'] or {}).get('latar')),
            ('angka Modal di baris tabel', (nilai['barisModal'] or {}).get('color'), (nilai['barisModal'] or {}).get('latar')),
            ('angka Jual di baris tabel', (nilai['barisJual'] or {}).get('color'), (nilai['barisJual'] or {}).get('latar')),
        ):
            r = rasio(warna_teks, warna_latar) if warna_teks and warna_latar else None
            ok(f'kontras {nama} pada mode {mode} ({r}:1)', r is not None and r >= 4.5,
               (warna_teks, warna_latar))

    # Tangkapan layar bukti.
    ev("document.getElementById('themeLightBtn').click()")
    page.wait_for_timeout(400)
    ev("stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll()")
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(ARTIFACT, 'warna-tema-terang-tutup-semua.png'))
    ev("document.getElementById('folderToggleAll').click()")
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(ARTIFACT, 'warna-tema-terang-buka-semua.png'))
    ev("document.getElementById('themeDarkBtn').click()")
    page.wait_for_timeout(400)
    ev("stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll()")
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(ARTIFACT, 'warna-tema-gelap-tutup-semua.png'))
    ev("document.getElementById('openAddBtn').click()")
    page.wait_for_timeout(320)
    page.screenshot(path=os.path.join(ARTIFACT, 'warna-tema-gelap-modal-jual.png'))
    ev("document.querySelectorAll('.backdrop.open').forEach(m => m.classList.remove('open'));"
       "document.getElementById('themeLightBtn').click()")
    page.wait_for_timeout(320)
    ev("switchView('viewStock'); renderAll()")
    page.wait_for_timeout(200)
    page.screenshot(path=os.path.join(ARTIFACT, 'warna-tema-terang-tabel.png'))

    for e in galat_konsol[:5]:
        print('CATATAN galat konsol:', e)

    with open(os.path.join(ARTIFACT, 'hasil-sisir.json'), 'w', encoding='utf-8') as f:
        json.dump({'pemeriksaan': hasil_sisir, 'cacat_ketukan': cacat, 'kontras': rincian_kontras}, f,
                  ensure_ascii=False, indent=2)
    browser.close()

print(f'\n{len(cacat)} cacat ketukan · {fails} gagal dari {len(hasil_sisir)} pemeriksaan')
sys.exit(1 if fails else 0)
