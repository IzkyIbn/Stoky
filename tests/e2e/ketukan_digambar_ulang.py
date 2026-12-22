# Uji browser: ketukan yang tertelan saat elemen digambar ulang (lanjutan Issue #15).
#
# Di WebView Android, satu ketukan menghasilkan pointerdown lalu pointerup. Kalau isi daftar
# digambar ulang tepat di antara keduanya, peristiwa "click" tidak pernah sampai ke tombol yang
# ditekan, sehingga tombolnya tampak nyangkut walaupun jari sudah menekannya. Bug ini mula-mula
# ditemukan pada chip filter di tab Cari, lalu diperbaiki dengan menghitung aksi pada jalur ketukan
# (pasangAksiKetuk di www/js/02-core.js). Uji ini menjaga perbaikan berikutnya untuk elemen yang
# juga digambar ulang setiap satu aksi selesai:
#
#   - tombol +1/-1 dan kasir di baris daftar Stok (#tbody dan #stockFolders),
#   - judul folder kategori di tab Stok (#stockFolders button[data-folder]),
#   - tombol jumlah dan hapus di baris keranjang (#cartList button[data-ca]),
#   - tombol "Kelola Stok" di kartu hasil pencarian (#searchResults [data-search-manage]).
#
# Setiap elemen diuji dengan empat perlakuan: ketukan biasa, ketukan sementara daftarnya digambar
# ulang, ketukan sementara tata letaknya bergeser (papan tuts muncul), dan urutan tekan-ulang-angkat
# yang berhenti di pointerup tanpa click (inilah urutan yang terekam di WebView dan dimasukkan ke
# berkas ini sebagai perlakuan tetap, supaya uji tidak bergantung pada perangkat). Chip filter
# dipakai sebagai kontrol karena perbaikannya sudah lebih dulu ada. Selain itu dipastikan satu ketukan
# hanya dihitung sekali (tidak ada klik susulan yang ikut dijalankan) dan ketukan cepat
# berturut-turut atau aktivasi lewat papan tuts tetap dihitung.
#
# Perlakuan "angkat-tanpa-klik" mengirim pointerdown pada elemen (nilainya dicatat aplikasi),
# menggambar ulang daftar, lalu mengirim pointerup pada elemen yang kini ada di titik yang sama.
# Urutan itu meniru WebView: peristiwa pointer tetap sampai, click tidak pernah datang karena
# sasaran tekan dan sasaran angkat berbeda. Perlakuan ini menentukan, tidak bergantung pada
# perangkat, dan pada salinan situs tanpa perbaikan seluruh pemeriksaan ketukannya gagal.
#
# Dua perlakuan lain memakai masukan tetikus sungguhan. Di Chromium headless rangkaian sentuh
# (Input.dispatchTouchEvent) tetap mengirim click walaupun elemennya diganti di tengah ketukan,
# jadi cacatnya tidak selalu terlihat di sana; masukan tetikus yang menunjuk koordinat yang sama
# lebih sering memperlihatkannya, walau kejadiannya bergantung waktu antrean peristiwa.
#
# Jalankan: python3 -m http.server 8765 --directory www  (dari akar repo), lalu
#           python3 tests/e2e/ketukan_digambar_ulang.py
import os
import sys

from playwright.sync_api import sync_playwright

# STOKY_WEB dipakai untuk mengarahkan uji ke salinan situs lain (mis. versi lama saat memastikan
# uji ini memang bisa gagal), seperti STOKY_CDP pada skenario emulator.
URL = os.environ.get('STOKY_WEB', 'http://127.0.0.1:8765/index.html')
UKURAN = (393, 851)
GERBANG_LEBAR = "stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock')"

# nama, pemilih, penyiapan keadaan, perubahan yang diharapkan, perintah gambar ulang
KASUS = [
    ('tombol +1 di baris tabel Stok',
     '#tbody button[data-act="inc"]',
     "stockViewMode='tabel'; switchView('viewStock'); renderAll()",
     "items.find(x=>x.id===document.querySelector('#tbody button[data-act=\"inc\"]').dataset.id).qty",
     'renderInventory()'),
    ('tombol kasir di kartu folder',
     '#stockFolders button[data-act="cart"]',
     GERBANG_LEBAR + "; renderAll()",
     'cart.map(c=>c.id+":"+c.qty).join(",")',
     'renderInventory()'),
    ('judul folder kategori',
     '#stockFolders button[data-folder]',
     GERBANG_LEBAR + "; renderAll()",
     "document.querySelectorAll('#stockFolders .folder-group.terbuka').length",
     'renderInventory()'),
    ('tombol +1 di baris keranjang',
     '#cartList button[data-ca="inc"]',
     "cart=[]; addToCart(items[0].id); switchView('viewCart'); renderCart()",
     'cart.map(c=>c.id+":"+c.qty).join(",")',
     'renderCart()'),
    ('tombol Kelola Stok di hasil pencarian',
     '#searchResults [data-search-manage]',
     "switchView('viewSearch'); $('qInput').value='LCD'; renderInventory()",
     "document.querySelector('.view.active').id",
     'renderInventory()'),
    ('chip filter kategori (kontrol)',
     '#categoryButtons [data-filter-cat]:not(.active)',
     "switchView('viewSearch'); renderInventory()",
     "$('fCat').value",
     'renderInventory()'),
]

# Urutan tekan-ulang-angkat tanpa click: pointerdown dikirim pada elemen yang ditekan (nilainya
# dicatat aplikasi saat itu), daftar digambar ulang, lalu pointerup dikirim pada elemen yang ada di
# titik yang sama sekarang. Kalau aksi hanya bergantung pada peristiwa click, aksi itu tidak jalan.
TEKAN = """(s)=>{const el=document.querySelector(s); if(!el) return;
  const r=el.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2;
  window.__titikKetuk={x:x,y:y};
  el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,
    clientX:x,clientY:y,button:0,buttons:1,isPrimary:true,pointerId:1,pointerType:'touch'}));}"""
ANGKAT = """()=>{const t=window.__titikKetuk; if(!t) return;
  const sasaran=document.elementFromPoint(t.x,t.y)||document.body;
  sasaran.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,composed:true,
    clientX:t.x,clientY:t.y,button:0,buttons:0,isPrimary:true,pointerId:1,pointerType:'touch'}));}"""

fails = 0
errs = []


def ok(nama, kondisi, info=''):
    global fails
    fails += 0 if kondisi else 1
    print(('PASS' if kondisi else 'FAIL'), nama, '' if kondisi else info)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': UKURAN[0], 'height': UKURAN[1]}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('dialog', lambda d: d.accept())
    page.goto(URL)
    page.wait_for_load_state('load')
    page.evaluate('localStorage.clear()')
    page.goto(URL)
    page.wait_for_load_state('load')
    def ev(js, arg=None):
        return page.evaluate(js) if arg is None else page.evaluate(js, arg)

    def titik(pemilih):
        """Pusat elemen setelah digulir ke tengah layar; None kalau tidak bisa ditunjuk."""
        ev("(s)=>{const e=document.querySelector(s); if(e&&e.scrollIntoView) e.scrollIntoView({block:'center'});}", pemilih)
        page.wait_for_timeout(60)
        return ev("""(s)=>{const e=document.querySelector(s); if(!e) return null;
          const r=e.getBoundingClientRect(); if(!r.width||!r.height) return null;
          const x=r.left+r.width/2, y=r.top+r.height/2;
          return (x<2||y<2||x>innerWidth-2||y>innerHeight-2) ? null : {x:x,y:y};}""", pemilih)

    def siapkan(js):
        ev(js)
        page.wait_for_timeout(80)

    def ketuk(pos, gambar_ulang):
        """Tekan, (opsional) gambar ulang atau geser tata letak, lalu angkat."""
        page.mouse.move(pos['x'], pos['y'])
        page.mouse.down()
        if gambar_ulang == 'gambar-ulang':
            ev('renderInventory()')
        elif gambar_ulang == 'keranjang':
            ev('renderCart()')
        elif gambar_ulang == 'papan-tuts':
            page.set_viewport_size({'width': UKURAN[0], 'height': UKURAN[1] + 300})
        page.wait_for_timeout(90)
        page.mouse.up()
        page.wait_for_timeout(200)
        if gambar_ulang == 'papan-tuts':
            page.set_viewport_size({'width': UKURAN[0], 'height': UKURAN[1]})
            page.wait_for_timeout(80)

    print('Ketukan pada elemen yang digambar ulang')
    for nama, pemilih, js_siap, js_nilai, perintah in KASUS:
        for gambar_ulang in ('tak', 'gambar-ulang', 'papan-tuts', 'angkat-tanpa-klik'):
            siapkan(js_siap)
            pos = titik(pemilih)
            if not pos:
                ok(f'{nama} [{gambar_ulang}]', False, f'elemen {pemilih} tidak bisa ditunjuk')
                continue
            sebelum = ev(js_nilai)
            if gambar_ulang == 'angkat-tanpa-klik':
                ev(TEKAN, pemilih)
                ev(perintah)
                page.wait_for_timeout(90)
                ev(ANGKAT)
                page.wait_for_timeout(200)
            else:
                ketuk(pos, perintah if gambar_ulang == 'gambar-ulang' else gambar_ulang)
            sesudah = ev(js_nilai)
            ok(f'{nama} [{gambar_ulang}]', sebelum != sesudah, f'{js_nilai}: {sebelum!r} tidak berubah setelah ketukan')

    print('\nSatu ketukan tetap satu langkah')
    siapkan("stockViewMode='tabel'; switchView('viewStock'); renderAll()")
    qtyBaris = "items.find(x=>x.id===document.querySelector('#tbody button[data-act=\"inc\"]').dataset.id).qty"
    sebelum = ev(qtyBaris)
    ketuk(titik('#tbody button[data-act="inc"]'), 'tak')
    ok('satu ketukan pada tombol +1 menambah stok tepat satu', ev(qtyBaris) == sebelum + 1, f'{sebelum} -> {ev(qtyBaris)}')

    siapkan("cart=[]; addToCart(items[0].id); switchView('viewCart'); renderCart()")
    sebelum = ev('cart[0].qty')
    ketuk(titik('#cartList button[data-ca="inc"]'), 'keranjang')
    ok('satu ketukan pada baris keranjang menambah satu pcs', ev('cart[0].qty') == sebelum + 1, f'{sebelum} -> {ev("cart[0].qty")}')

    siapkan("stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll()")
    terbuka = "document.querySelectorAll('#stockFolders .folder-group.terbuka').length"
    sebelum = ev(terbuka)
    for _ in range(2):
        ketuk(titik('#stockFolders button[data-folder]'), 'tak')
    ok('dua ketukan cepat pada judul folder tetap membuka lalu menutup lagi', ev(terbuka) == sebelum, f'{sebelum} -> {ev(terbuka)}')

    siapkan("stockViewMode='tabel'; switchView('viewStock'); renderAll()")
    sebelum = ev(qtyBaris)
    for _ in range(2):
        pos = titik('#tbody button[data-act="inc"]')
        page.mouse.move(pos['x'], pos['y'])
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(90)
    page.wait_for_timeout(200)
    ok('dua ketukan cepat pada tombol +1 dihitung dua kali', ev(qtyBaris) == sebelum + 2, f'{sebelum} -> {ev(qtyBaris)}')

    sebelum = ev(qtyBaris)
    ev("document.querySelector('#tbody button[data-act=\"inc\"]').focus()")
    page.keyboard.press('Enter')
    page.wait_for_timeout(250)
    ok('tombol +1 tetap bekerja lewat papan tuts (Enter)', ev(qtyBaris) == sebelum + 1, f'{sebelum} -> {ev(qtyBaris)}')

    for e in errs:
        print('CATATAN galat konsol:', e)

    browser.close()

print(f'\n{fails} gagal')
sys.exit(1 if fails else 0)
