# Tangkapan layar bukti untuk warna baru: tombol "Tutup semua" (merah) dan "Buka semua" (hijau),
# serta kolom Modal (hijau) dan Jual (merah) pada tabel, kartu folder, hasil pencarian, dan form.
#
# Gambar disimpan sebagai JPEG agar ringan dipakai sebagai bukti di laporan dan komentar PR.
# Jalankan dari akar repo:
#   python3 -m http.server 8765 --directory www &
#   python3 tests/e2e/tangkapan_warna_ui.py
import os

from playwright.sync_api import sync_playwright

URL = os.environ.get('STOKY_WEB', 'http://127.0.0.1:8765/index.html')
KELUARAN = os.environ.get('STOKY_TANGKAPAN_DIR', 'artifacts/tangkapan-warna')
UKURAN = (393, 851)

# Dua kategori supaya tombol tutup/buka semua punya dua folder untuk dikelola.
DATA = """items=[
  {id:'s1',sku:'SKU-001',name:'LCD Oppo A57',category:'LCD',phone_brand:'Oppo',brand:'Oppo',part_brand:'Black Meetoo',qty:4,min_qty:2,safe_qty:6,buy_price:85000,sell_price:135000,notes:''},
  {id:'s2',sku:'SKU-002',name:'LCD Vivo Y91',category:'LCD',phone_brand:'Vivo',brand:'Vivo',part_brand:'ORI Super',qty:2,min_qty:2,safe_qty:6,buy_price:92000,sell_price:150000,notes:''},
  {id:'s3',sku:'SKU-003',name:'Baterai BN59 Redmi Note 10',category:'Baterai',phone_brand:'Xiaomi',brand:'Xiaomi',part_brand:'Original',qty:7,min_qty:3,safe_qty:8,buy_price:45000,sell_price:78000,notes:''}
];cart=[];save();renderAll()"""

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': UKURAN[0], 'height': UKURAN[1]}, has_touch=True,
                              is_mobile=True, device_scale_factor=2)
    page = ctx.new_page()
    os.makedirs(KELUARAN, exist_ok=True)

    def siapkan(tema, perintah):
        page.goto(URL)
        page.wait_for_load_state('load')
        page.evaluate('localStorage.clear()')
        page.goto(URL)
        page.wait_for_load_state('load')
        page.wait_for_timeout(120)
        page.evaluate(DATA)
        page.evaluate("document.getElementById('%sBtn').click()" % tema)
        page.wait_for_timeout(80)
        if perintah:
            page.evaluate(perintah)
            page.wait_for_timeout(200)

    def gambar(nama):
        jalur = os.path.join(KELUARAN, nama + '.jpg')
        page.screenshot(path=jalur, type='jpeg', quality=80)
        print('  ', jalur, os.path.getsize(jalur) // 1024, 'KB')

    for tema in ('themeLight', 'themeDark'):
        label = 'terang' if tema == 'themeLight' else 'gelap'
        print('Tema', label)
        # 1. daftar Stok gaya folder, tombol masih "Tutup semua" (merah).
        siapkan(tema, "stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll();")
        gambar(f'1-{label}-folder-tutup-semua-merah')
        # 2. setelah ditekan: semua folder tertutup, tombol berubah "Buka semua" (hijau).
        siapkan(tema, "stockViewMode='folder'; folderTertutup=new Set(); switchView('viewStock'); renderAll();"
                      "document.getElementById('folderToggleAll').click();")
        gambar(f'2-{label}-folder-buka-semua-hijau')
        # 3. tabel: kepala dan angka kolom Modal (hijau) serta Jual (merah).
        siapkan(tema, "stockViewMode='tabel'; switchView('viewStock'); renderAll();")
        gambar(f'3-{label}-tabel-modal-hijau-jual-merah')
        # 4. form barang: label dan kolom Modal (hijau) serta Jual (merah). Kolom harga ada di bagian
        # bawah form, jadi digulir dulu supaya benar-benar terlihat di tangkapan layar.
        siapkan(tema, "stockViewMode='tabel'; switchView('viewStock'); renderAll();"
                      "document.getElementById('openAddBtn').click();"
                      "document.getElementById('cSell').scrollIntoView({block:'center'});")
        gambar(f'4-{label}-form-modal-hijau-jual-merah')
    browser.close()
print('Selesai.')
