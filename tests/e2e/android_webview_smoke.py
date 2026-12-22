# Skenario uji di emulator Android: aplikasi dipasang sebagai APK debug, lalu WebView-nya
# diperiksa lewat jembatan Chrome DevTools (CDP) supaya bug yang hanya muncul di Android
# ikut tertangkap, bukan cuma di peramban headless.
#
# Dijalankan di dalam emulator-runner CI (atau di komputer sendiri yang punya emulator):
#   1) adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof com.stoky.kyy)
#   2) STOKY_CDP=http://127.0.0.1:9222 python3 tests/e2e/android_webview_smoke.py
#
# Catatan kejujuran:
#   - Gagal (exit 1) hanya untuk kerusakan nyata: WebView tidak bisa diperiksa, error JS,
#     tab tidak berpindah, data uji tidak tersimpan, atau kontras tema gelap kembali rendah.
#   - Temuan tampilan yang sudah diketahui (sasaran sentuh 32 px, popover saran menutupi chip
#     filter) dicetak sebagai "CATATAN" dan masuk berkas JSON bukti, bukan menggagalkan tahap.
#   - STOKY_ALLOW_SKIP=1 membuat tahap ini melaporkan "SKIP" (exit 0) bila jembatan CDP belum
#     siap, supaya kerapuhan emulator tidak menutup PR; tanpa variabel itu, SKIP dianggap gagal.
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

CDP = os.environ.get('STOKY_CDP', 'http://127.0.0.1:9222')
ARTIFACT = Path(os.environ.get('STOKY_ARTIFACT_DIR', 'artifacts/emulator'))
ALLOW_SKIP = os.environ.get('STOKY_ALLOW_SKIP') == '1'
SKU_UJI = 'EMU-001'

fails = 0
catatan = []
hasil = []


def ok(name, cond, info=''):
    global fails
    hasil.append({'pemeriksaan': name, 'lulus': bool(cond), 'info': str(info)[:400]})
    if not cond:
        fails += 1
    print(('PASS' if cond else 'FAIL'), name, '' if cond else info)


def masalah(name, info=''):
    catatan.append({'temuan': name, 'info': str(info)[:400]})
    print('CATATAN', name, info)


def lewat(name, info=''):
    print('CATATAN', name, info)


def simpan_bukti(data):
    ARTIFACT.mkdir(parents=True, exist_ok=True)
    (ARTIFACT / 'hasil-skenario.json').write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')


def komponen(warna):
    warna = (warna or '').strip().lower().replace('#', '')
    if len(warna) == 3:
        warna = ''.join(c * 2 for c in warna)
    if len(warna) != 6:
        return None
    try:
        return [int(warna[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    except ValueError:
        return None


def kilau(warna):
    rgb = komponen(warna)
    if not rgb:
        return None
    lini = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lini[0] + 0.7152 * lini[1] + 0.0722 * lini[2]


def rasio(depan, belakang):
    a, b = kilau(depan), kilau(belakang)
    if a is None or b is None:
        return None
    terang, gelap = max(a, b), min(a, b)
    return round((terang + 0.05) / (gelap + 0.05), 2)


with sync_playwright() as pw:
    try:
        browser = pw.chromium.connect_over_cdp(CDP)
    except Exception as exc:  # noqa: BLE001 - jembatan CDP belum siap
        simpan_bukti({'status': 'SKIP', 'alasan': str(exc)[:300]})
        print('SKIP: jembatan CDP WebView belum bisa dihubungi:', exc)
        sys.exit(0 if ALLOW_SKIP else 1)

    errs = []
    halaman = None
    for konteks in browser.contexts:
        for p in konteks.pages:
            if 'index.html' in (p.url or '') and halaman is None:
                halaman = p
    if halaman is None:
        pilihan = [p.url for konteks in browser.contexts for p in konteks.pages]
        simpan_bukti({'status': 'SKIP', 'alasan': 'tidak ada halaman WebView aplikasi', 'target': pilihan})
        print('SKIP: target WebView aplikasi tidak ditemukan. Target yang ada:', pilihan)
        browser.close()
        sys.exit(0 if ALLOW_SKIP else 1)

    halaman.on('pageerror', lambda e: errs.append(str(e)))
    halaman.on('dialog', lambda d: d.accept())
    ev = lambda js: halaman.evaluate(js)  # noqa: E731

    versi = {}
    try:
        sesi = halaman.context.new_cdp_session(halaman)
        versi = sesi.send('Browser.getVersion')
    except Exception:  # noqa: BLE001 - informasi saja, bukan syarat
        versi = {}
    print('Perangkat WebView:', versi.get('product', '-'), '|', versi.get('userAgent', '-'))
    ok('WebView aplikasi dapat diperiksa lewat CDP', halaman.url.endswith('index.html'), halaman.url)
    ok('aplikasi Stoky benar-benar terbuka di WebView', 'Manajemen Stok HP' in ev("document.title"), ev("document.title"))
    ok('data aplikasi siap dipakai skenario', ev("typeof switchView === 'function' && Array.isArray(items)"), ev("typeof switchView"))

    # ---- Tema: warna kontras tidak boleh kembali rendah di Android (regresi bug hunt putaran 4) ----
    terang = ev("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")
    for mode, tombol in (('dark', 'themeDarkBtn'), ('light', 'themeLightBtn'), ('system', 'themeSystemBtn')):
        ev(f"document.getElementById('{tombol}').click()")
        halaman.wait_for_timeout(350)
        nilai = ev("""() => { const s = getComputedStyle(document.documentElement);
          return { mode: document.documentElement.dataset.theme, efektif: document.documentElement.dataset.themeEffective,
                   accent: s.getPropertyValue('--accent').trim(), accentTeks: s.getPropertyValue('--accent-contrast').trim(),
                   danger: s.getPropertyValue('--danger').trim(), dangerTeks: s.getPropertyValue('--danger-contrast').trim() }; }""")
        if nilai['efektif'] == 'dark':
            r_aksen, r_hapus = rasio(nilai['accentTeks'], nilai['accent']), rasio(nilai['dangerTeks'], nilai['danger'])
            ok(f"kontras teks di atas aksen tetap tinggi pada mode {mode} ({r_aksen}:1)",
               r_aksen is not None and r_aksen >= 4.5, nilai)
            ok(f"kontras teks tombol hapus tetap tinggi pada mode {mode} ({r_hapus}:1)",
               r_hapus is not None and r_hapus >= 4.5, nilai)
        else:
            ok(f"mode {mode} memakai tema terang dengan kontras aman",
               (rasio(nilai['accentTeks'], nilai['accent']) or 0) >= 4.5 and (rasio(nilai['dangerTeks'], nilai['danger']) or 0) >= 4.5, nilai)
    ev("document.getElementById('themeDarkBtn').click()")
    halaman.wait_for_timeout(300)

    # ---- Navigasi lima tab ----
    for view, nama in (('viewDashboard', 'Dasbor'), ('viewStock', 'Stok'), ('viewCart', 'Kasir'), ('viewSearch', 'Cari'), ('viewSettings', 'Pengaturan')):
        ev(f"switchView('{view}')")
        halaman.wait_for_timeout(250)
        aktif = ev("(() => { const v = document.querySelector('.view.active'); return v ? v.id : ''; })()")
        ok(f"tab {nama} berpindah tanpa macet", aktif == view, aktif)

    # ---- Tambah barang lewat formulir di WebView ----
    ev("switchView('viewStock')")
    halaman.wait_for_timeout(250)
    sebelum = ev("document.querySelectorAll('#tbody tr').length")
    halaman.click('#openAddBtn')
    halaman.wait_for_timeout(300)
    halaman.fill('#cName', 'Barang Emulator')
    halaman.fill('#cSku', SKU_UJI)
    halaman.fill('#cQty', '4')
    halaman.fill('#cMinQty', '1')
    halaman.fill('#cSafeQty', '3')
    halaman.fill('#cBuy', '11000')
    halaman.fill('#cSell', '15000')
    halaman.click('#crudForm button[type="submit"]')
    halaman.wait_for_timeout(500)
    tersimpan = ev(f"items.some(i => i.sku === '{SKU_UJI}')")
    ok('barang baru tersimpan dari formulir di WebView', tersimpan)
    ok('daftar Stok bertambah satu baris', ev("document.querySelectorAll('#tbody tr').length") == sebelum + 1,
       (sebelum, ev("document.querySelectorAll('#tbody tr').length")))
    ok('baris baru ikut tersimpan di localStorage', ev(f"(localStorage.getItem('stok_hp_v4_items') || '').includes('{SKU_UJI}')"))

    # ---- Nama hanya spasi harus ditolak (regresi putaran 4) ----
    halaman.click('#openAddBtn')
    halaman.wait_for_timeout(300)
    halaman.fill('#cName', '     ')
    halaman.click('#crudForm button[type="submit"]')
    halaman.wait_for_timeout(400)
    ok('nama hanya spasi ditolak dan modal tetap terbuka', ev("document.getElementById('crudModal').classList.contains('open')"))
    ok('tidak ada barang tanpa nama yang masuk daftar', ev("!items.some(i => !String(i.name).trim())"))
    ev("closeModal('crudModal')")

    # ---- Cari sparepart & penanda filter stok ----
    ev("switchView('viewSearch')")
    halaman.wait_for_timeout(250)
    halaman.fill('#qInput', 'Barang Emulator')
    halaman.wait_for_timeout(500)
    ok('hasil pencarian muncul di WebView', ev("document.querySelectorAll('#searchResults .search-result-card').length") >= 1)
    tumpang = ev("""() => {
      const pop = document.getElementById('invPopover');
      const chip = document.querySelector('#chipsRow') || document.querySelector('.chip');
      if (!pop || !chip || getComputedStyle(pop).display === 'none') return null;
      const a = pop.getBoundingClientRect(), b = chip.getBoundingClientRect();
      if (!b.height) return null;
      return { popBawah: Math.round(a.bottom), chipAtas: Math.round(b.top), tumpang: a.bottom > b.top && a.top < b.bottom };
    }""")
    ok('daftar saran tidak menutupi chip filter di tab Cari',
       tumpang is None or not tumpang['tumpang'], tumpang)
    if tumpang and not tumpang['tumpang']:
        halaman.evaluate("document.querySelector('#viewSearch .filter-option').scrollIntoView({block:'center'})")
        halaman.wait_for_timeout(250)
        chip = halaman.evaluate("""() => {
          const c = [...document.querySelectorAll('#viewSearch .filter-option')].find(x => !x.classList.contains('active'));
          if (!c) return null;
          c.scrollIntoView({ block: 'center' });
          const r = c.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { teks: c.textContent.trim(), x: r.left + r.width / 2, y: r.top + r.height / 2,
                   penabrak: hit ? String(hit.className) : '' }; }""")
        if chip:
            halaman.wait_for_timeout(250)
            ok('titik tengah chip filter mengenai chip itu sendiri, bukan daftar saran',
               'filter-option' in chip['penabrak'], chip)
            sebelum = halaman.evaluate("[...document.querySelectorAll('#viewSearch .filter-option.active')].map(c => c.textContent.trim())")
            halaman.mouse.click(chip['x'], chip['y'])
            halaman.wait_for_timeout(400)
            aktif = halaman.evaluate("[...document.querySelectorAll('#viewSearch .filter-option.active')].map(c => c.textContent.trim())")
            ok(f"ketukan pertama pada chip '{chip['teks']}' langsung mengaktifkannya",
               chip['teks'] in aktif and chip['teks'] not in sebelum, (sebelum, aktif))
    ev("document.querySelector('[data-search-manage]') && document.querySelector('[data-search-manage]').click()")
    halaman.wait_for_timeout(400)
    ok('tombol Kelola Stok membuka tab Stok', ev("document.querySelector('.view.active').id") == 'viewStock')
    nota = ev("(() => { const n = document.getElementById('stockFilterNote'); return !!n && !n.classList.contains('hidden'); })()")
    ok('nota filter stok menjelaskan daftar yang tersaring', nota)
    ev("document.getElementById('stockFilterNoteClear').click()")
    halaman.wait_for_timeout(300)

    # ---- Kasir: mode keluar, keranjang, simpan transaksi ----
    ev("switchView('viewCart')")
    halaman.wait_for_timeout(300)
    halaman.click('#modeOutBtn')
    halaman.wait_for_timeout(250)
    halaman.fill('#scanInput', 'Barang Emulator')
    halaman.wait_for_timeout(500)
    halaman.press('#scanInput', 'Enter')
    halaman.wait_for_timeout(400)
    ok('barang masuk ke keranjang kasir', ev("cart.length") >= 1, ev("JSON.stringify(cart)"))
    halaman.click('#checkoutBtn')
    halaman.wait_for_timeout(600)
    ok('transaksi tersimpan sebagai riwayat', ev("logs.some(l => /Keluar|Jual|Transaksi/i.test(l.text))"), ev("JSON.stringify(logs.slice(0, 2))"))

    # ---- Bersihkan riwayat wajib konfirmasi (regresi putaran 4) ----
    ev("switchView('viewLogs')")
    halaman.wait_for_timeout(300)
    jumlah_log = ev("logs.length")
    if jumlah_log:
        halaman.click('#clearLogsBtn')
        halaman.wait_for_timeout(400)
        konfirmasi = ev("document.getElementById('confirmModal').classList.contains('open')")
        ok('membersihkan riwayat meminta konfirmasi lebih dulu', konfirmasi, f'log={jumlah_log}')
        if konfirmasi:
            ev("closeModal('confirmModal')")
            halaman.wait_for_timeout(300)
            ok('membatalkan konfirmasi tidak menghapus riwayat', ev("logs.length") == jumlah_log)

    # ---- Sasaran sentuh tombol aksi dasbor ----
    ev("switchView('viewDashboard')")
    halaman.wait_for_timeout(300)
    kecil_ukur = ev("""() => ['dashCriticalBtn', 'openImportBtn', 'dashKasirBtn', 'openSuggestionsDash']
      .map(id => document.getElementById(id))
      .filter(el => el)
      .map(el => ({ id: el.id, tinggi: Math.round(el.getBoundingClientRect().height), lebar: Math.round(el.getBoundingClientRect().width) }))""")
    kecil = [t for t in kecil_ukur if t['tinggi'] < 44]
    ok('empat tombol aksi dasbor memakai sasaran sentuh minimal 44 px',
       len(kecil_ukur) == 4 and not kecil, kecil_ukur)

    # ---- Rapikan data uji ----
    ev(f"items = items.filter(i => i.sku !== '{SKU_UJI}'); cart = []; save(); renderAll();")
    ok('data uji dibersihkan kembali', not ev(f"items.some(i => i.sku === '{SKU_UJI}')"))
    ok('tidak ada error JS sepanjang skenario WebView', not errs, errs[:3])

    try:
        halaman.screenshot(path=str(ARTIFACT / 'layar-webview.png'))
        print('Screenshot WebView disimpan:', ARTIFACT / 'layar-webview.png')
    except Exception as exc:  # noqa: BLE001 - bukti tambahan saja
        lewat('screenshot WebView gagal diambil', exc)

    simpan_bukti({
        'status': 'GAGAL' if fails else 'LULUS',
        'perangkat': versi.get('userAgent', ''),
        'warna_latar_terang': terang,
        'jumlah_pemeriksaan': len(hasil),
        'jumlah_gagal': fails,
        'pemeriksaan': hasil,
        'catatan': catatan,
        'error_js': errs,
    })
    print(f'Ringkasan: {len(hasil)} pemeriksaan, {fails} gagal, {len(catatan)} catatan.')
    browser.close()

sys.exit(1 if fails else 0)
