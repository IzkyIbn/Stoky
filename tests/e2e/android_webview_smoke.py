# Skenario uji di emulator Android: aplikasi dipasang sebagai APK debug, lalu WebView-nya
# diperiksa lewat jembatan Chrome DevTools (CDP) supaya bug yang hanya muncul di Android
# ikut tertangkap, bukan cuma di peramban headless.
#
# Dijalankan di dalam emulator-runner CI (atau di komputer sendiri yang punya emulator):
#   1) adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof com.stoky.kyy)
#   2) STOKY_CDP=http://127.0.0.1:9222 python3 tests/e2e/android_webview_smoke.py
#
# Penghubungnya klien CDP sendiri (tests/e2e/cdp_ws.py, hanya modul bawaan Python). Playwright
# `connect_over_cdp` tidak dipakai karena endpoint WebView Android menolak pengelolaan konteks
# peramban: "Browser.setDownloadBehavior: Browser context management is not supported". Karena
# itu pula tahap ini tidak lagi punya jalan pintas SKIP: seluruh pemeriksaan wajib benar-benar
# jalan, dan kegagalan apa pun membuat tahap ini gagal.
#
# Catatan kejujuran:
#   - Gagal (exit 1) hanya untuk kerusakan nyata: WebView tidak bisa diperiksa, error JS,
#     tab tidak berpindah, data uji tidak tersimpan, atau kontras tema gelap kembali rendah.
#   - Temuan tampilan yang sudah diketahui (sasaran sentuh 32 px, popover saran menutupi chip
#     filter) dicetak sebagai "CATATAN" dan masuk berkas JSON bukti, bukan menggagalkan tahap.
import json
import os
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cdp_ws import GalatCdp, GalatSambungan, KlienCdp  # noqa: E402 - butuh sys.path di atas

CDP = os.environ.get('STOKY_CDP', 'http://127.0.0.1:9222')
ARTIFACT = Path(os.environ.get('STOKY_ARTIFACT_DIR', 'artifacts/emulator'))
SKU_UJI = 'EMU-001'
SKU_HARGA = 'EMU-002'

# Daftar Stok punya dua tampilan: folder per kategori (bawaan) dan tabel datar. Keduanya memakai
# penanda data-row-id yang sama, jadi hitungan baris tidak bergantung tampilan yang sedang aktif.
BARIS_STOK = "document.querySelectorAll('#tbody tr[data-row-id], #stockFolders [data-row-id]').length"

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


def keadaan_modal(klien, jumlah_jejak=8):
    """Cuplikan keadaan formulir barang + jejak ketukan terakhir.

    Dipakai sebagai keterangan saat pemeriksaan gagal, supaya kelihatan apakah ketukannya yang
    tertelan (formulir tetap terisi tapi belum tersimpan) atau memang formulirnya yang menolak.
    """
    try:
        keadaan = klien.nilai(
            '(() => ({'
            "  terbuka: document.getElementById('crudModal').classList.contains('open'),"
            "  nama: document.getElementById('cName').value,"
            "  sku: document.getElementById('cSku').value,"
            "  min: document.getElementById('cMinQty').value,"
            "  aman: document.getElementById('cSafeQty').value,"
            "  qty: document.getElementById('cQty').value,"
            "  jejak: (window.__jejakKetuk || []).slice(-" + str(int(jumlah_jejak)) + '),'
            "  jumlahBarang: (typeof items !== 'undefined' && items.length) || 0"
            '}))()'
        )
    except GalatCdp as exc:  # noqa: BLE001 - keterangan tambahan saja
        return f'keadaan formulir tidak terbaca: {exc}'
    return keadaan


def simpan_bukti(data):
    ARTIFACT.mkdir(parents=True, exist_ok=True)
    (ARTIFACT / 'hasil-skenario.json').write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')


def komponen(warna):
    """Baca warna CSS dari heksadesimal 3 digit, heksadesimal 6 digit, rgb()/rgba(), atau color(srgb ...).

    getComputedStyle di WebView mengembalikan bentuk rgb(), sedangkan berkas CSS memakai heksadesimal
    enam digit; keduanya perlu bisa dibaca supaya pemeriksaan kontras berlaku di dua tempat.
    """
    warna = (warna or '').strip().lower()
    if warna.startswith('color('):
        angka = [x for x in warna[warna.index('(') + 1:warna.index(')')].split() if x != 'srgb']
        try:
            return [max(0.0, min(1.0, float(x))) for x in angka[:3]]
        except ValueError:
            return None
    if warna.startswith('rgb'):
        angka = warna[warna.index('(') + 1:warna.index(')')].replace('%', '').split(',')
        try:
            return [max(0.0, min(1.0, float(x) / 255)) for x in angka[:3]]
        except ValueError:
            return None
    warna = warna.replace('#', '')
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


def jalankan(klien, versi, halaman_url):
    """Seluruh pemeriksaan skenario; dipisah supaya kegagalan tetap menyimpan bukti."""
    global fails
    ev = klien.nilai

    # WebView Android menyajikan berkas aplikasi sebagai https://localhost/, bukan file:// dengan
    # nama index.html, jadi keduanya diterima selama bukan target perangkat DevTools itu sendiri.
    alamat_dikenal = halaman_url.endswith('index.html') or halaman_url.rstrip('/') in (
        'https://localhost', 'http://localhost', 'file:///android_asset/www')
    ok('WebView aplikasi dapat diperiksa lewat CDP',
       alamat_dikenal and 'devtools://' not in halaman_url, halaman_url)
    ok('aplikasi Stoky benar-benar terbuka di WebView', 'manajemen stok hp' in str(ev('document.title')).lower(), ev('document.title'))
    ok('data aplikasi siap dipakai skenario', ev("typeof switchView === 'function' && Array.isArray(items)"), ev("typeof switchView"))

    # ---- Tema: warna kontras tidak boleh kembali rendah di Android (regresi bug hunt putaran 4) ----
    terang = ev("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")
    for mode, tombol in (('dark', 'themeDarkBtn'), ('light', 'themeLightBtn'), ('system', 'themeSystemBtn')):
        ev(f"document.getElementById('{tombol}').click()")
        klien.tunggu(350)
        nilai = ev("""(() => { const s = getComputedStyle(document.documentElement);
          return { mode: document.documentElement.dataset.theme, efektif: document.documentElement.dataset.themeEffective,
                   accent: s.getPropertyValue('--accent').trim(), accentTeks: s.getPropertyValue('--accent-contrast').trim(),
                   danger: s.getPropertyValue('--danger').trim(), dangerTeks: s.getPropertyValue('--danger-contrast').trim() }; })()""")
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
    klien.tunggu(300)

    # ---- Navigasi lima tab ----
    for view, nama in (('viewDashboard', 'Dasbor'), ('viewStock', 'Stok'), ('viewCart', 'Kasir'), ('viewSearch', 'Cari'), ('viewSettings', 'Pengaturan')):
        ev(f"switchView('{view}')")
        klien.tunggu(250)
        aktif = ev("(() => { const v = document.querySelector('.view.active'); return v ? v.id : ''; })()")
        ok(f"tab {nama} berpindah tanpa macet", aktif == view, aktif)

    # ---- Tambah barang lewat formulir di WebView ----
    ev("switchView('viewStock')")
    klien.tunggu(250)
    sebelum = ev(BARIS_STOK)
    klien.klik('#openAddBtn', cek="document.getElementById('crudModal').classList.contains('open')")
    klien.tunggu(300)
    klien.isi('#cName', 'Barang Emulator')
    klien.isi('#cSku', SKU_UJI)
    klien.isi('#cQty', '4')
    klien.isi('#cMinQty', '1')
    klien.isi('#cSafeQty', '3')
    klien.isi('#cBuy', '11000')
    klien.isi('#cSell', '15000')
    klien.klik('#crudForm button[type="submit"]', cek=f"items.some(i => i.sku === '{SKU_UJI}')")
    klien.tunggu(500)
    tersimpan = ev(f"items.some(i => i.sku === '{SKU_UJI}')")
    if not tersimpan:
        lewat('formulir barang belum tersimpan setelah tombol Simpan ditekan', keadaan_modal(klien))
    ok('barang baru tersimpan dari formulir di WebView', tersimpan, keadaan_modal(klien))
    ok('daftar Stok bertambah satu baris', ev(BARIS_STOK) == sebelum + 1,
       (sebelum, ev(BARIS_STOK)))
    ok('baris baru ikut tersimpan di localStorage', ev(f"(localStorage.getItem('stok_hp_v4_items') || '').includes('{SKU_UJI}')"))

    # ---- Daftar Stok gaya folder kategori (putaran ini) ----
    ev("switchView('viewStock')")
    klien.tunggu(300)
    folder = ev("""(() => {
      const wadah = document.getElementById('stockFolders');
      const grup = [...document.querySelectorAll('#stockFolders .folder-group')];
      return {
        tampil: !!wadah && !wadah.classList.contains('hidden'),
        tabelTersembunyi: document.getElementById('stockTableWrap').classList.contains('hidden'),
        jumlah: grup.length,
        nama: grup.map(g => (g.querySelector('.folder-nama') || {}).textContent || ''),
        ikon: document.querySelectorAll('#stockFolders .folder-ico').length,
        barang: document.querySelectorAll('#stockFolders [data-row-id]').length,
        total: items.length
      };
    })()""")
    ok('tab Stok dibuka dalam tampilan folder kategori',
       folder['tampil'] and folder['tabelTersembunyi'] and folder['jumlah'] >= 1, folder)
    ok('setiap folder punya gambar folder sendiri dan isinya lengkap',
       folder['ikon'] == folder['jumlah'] and folder['barang'] == folder['total'], folder)
    ok('isi folder sesuai kategori barang yang ada',
       all(ev(f"items.some(i => ((i.category || '').trim() || 'Lainnya') === {json.dumps(n)})") for n in folder['nama']),
       folder['nama'])

    lipat = ev("""(() => {
      const hitung = () => document.querySelectorAll('#stockFolders [data-row-id]').length;
      const kepala = () => document.querySelector('#stockFolders .folder-head');
      const awal = hitung(), nama = kepala().dataset.folder;
      kepala().click();
      const tutup = hitung(), aria = kepala().getAttribute('aria-expanded'), dataUtuh = items.length;
      kepala().click();
      return { nama, awal, tutup, aria, dataUtuh, bukaLagi: hitung() };
    })()""")
    ok('judul folder membuka/menutup isinya lewat ketukan nyata',
       lipat['tutup'] < lipat['awal'] and lipat['aria'] == 'false' and lipat['bukaLagi'] == lipat['awal'], lipat)
    ok('menutup folder hanya menyembunyikan, barangnya tidak ikut hilang',
       lipat['dataUtuh'] == ev('items.length'), lipat)

    semua = ev("""(() => {
      const hitung = () => document.querySelectorAll('#stockFolders [data-row-id]').length;
      const tombol = document.getElementById('folderToggleAll');
      const tampilan = () => { const s = getComputedStyle(tombol);
        return { teks: tombol.textContent.trim(), kelas: tombol.className, warna: s.color, latar: s.backgroundColor }; };
      const cuplik = (x) => ({ teks: x.teks, kelas: x.kelas, warna: x.warna, latar: x.latar });
      const awal = hitung(), keadaanMenutup = tampilan();
      tombol.click();
      const tutup = hitung(), keadaanMembuka = tampilan();
      tombol.click();
      return { awal, teksAwal: keadaanMenutup.teks, tutup, teksTutup: keadaanMembuka.teks, buka: hitung(),
               teksBuka: tampilan().teks,
               warnaMenutup: cuplik(keadaanMenutup), warnaMembuka: cuplik(keadaanMembuka) };
    })()""")
    ok('satu tombol menutup lalu membuka semua folder',
       semua['awal'] > 0 and semua['tutup'] == 0 and semua['buka'] == semua['awal']
       and semua['teksTutup'] == 'Buka semua' and semua['teksBuka'] == 'Tutup semua', semua)

    # Warna tombol mengikuti arah aksinya (permintaan Aku Kamu, 22 Des 2026): menutup semua merah,
    # membuka semua hijau, dan teksnya tetap lolos WCAG AA di atas warna itu.
    for nama, kunci, penanda in (('Tutup semua', 'warnaMenutup', 'tutup-semua'),
                                 ('Buka semua', 'warnaMembuka', 'buka-semua')):
        nilai_warna = semua.get(kunci) or {}
        r = rasio(nilai_warna.get('warna'), nilai_warna.get('latar'))
        ok(f"tombol {nama} memakai penanda warnanya dan kontras teks lolos AA",
           penanda in (nilai_warna.get('kelas') or '') and r is not None and r >= 4.5,
           (nilai_warna, r))

    # Kolom Modal hijau dan Jual merah: warnanya diukur di kedua tampilan daftar Stok.
    warna_harga = ev("""(() => {
      const baca = (sel) => { const el = document.querySelector(sel); if (!el) return null;
        const s = getComputedStyle(el);
        let latar = s.backgroundColor, induk = el.parentElement, naik = 0;
        while ((!latar || latar === 'rgba(0, 0, 0, 0)' || latar === 'transparent') && induk && naik < 6) {
          latar = getComputedStyle(induk).backgroundColor; induk = induk.parentElement; naik += 1; }
        return { warna: s.color, latar: latar, teks: (el.textContent || '').trim().slice(0, 14) }; };
      document.getElementById('stockViewTable').click();
      const hasil = { kepalaModal: baca('[data-harga="kepala-modal"]'), kepalaJual: baca('[data-harga="kepala-jual"]'),
                      barisModal: baca('[data-harga="modal-baris"]'), barisJual: baca('[data-harga="jual-baris"]') };
      document.getElementById('stockViewFolder').click();
      hasil.pilModal = baca('.pill.harga-modal'); hasil.pilJual = baca('.pill.harga-jual');
      return hasil; })()""")
    for nama, kunci in (('kepala tabel Modal', 'kepalaModal'), ('kepala tabel Jual', 'kepalaJual'),
                        ('angka kolom Modal di baris tabel', 'barisModal'), ('angka kolom Jual di baris tabel', 'barisJual'),
                        ('pil Modal di kartu folder', 'pilModal'), ('pil Jual di kartu folder', 'pilJual')):
        nilai_warna = warna_harga.get(kunci) if isinstance(warna_harga, dict) else None
        r = rasio((nilai_warna or {}).get('warna'), (nilai_warna or {}).get('latar'))
        ok(f"{nama} terbaca dan kontrasnya lolos AA di perangkat",
           nilai_warna is not None and r is not None and r >= 4.5, (nilai_warna, r))

    tabel = ev("""(() => {
      document.getElementById('stockViewTable').click();
      const t = {
        tabelTampil: !document.getElementById('stockTableWrap').classList.contains('hidden'),
        folderTersembunyi: document.getElementById('stockFolders').classList.contains('hidden'),
        barisTabel: document.querySelectorAll('#tbody tr[data-row-id]').length,
        tersimpan: localStorage.getItem('stok_hp_v4_stock_view')
      };
      document.getElementById('stockViewFolder').click();
      t.kembaliFolder = !document.getElementById('stockFolders').classList.contains('hidden')
        && document.getElementById('tbody').children.length === 0;
      t.tersimpanAkhir = localStorage.getItem('stok_hp_v4_stock_view');
      return t;
    })()""")
    ok('tombol Tabel mengembalikan daftar datar lalu bisa kembali ke folder',
       tabel['tabelTampil'] and tabel['folderTersembunyi'] and tabel['barisTabel'] == ev('items.length')
       and tabel['kembaliFolder'], tabel)
    ok('pilihan tampilan daftar diingat di perangkat',
       tabel['tersimpan'] == 'tabel' and tabel['tersimpanAkhir'] == 'folder', tabel)

    try:
        klien.tangkapan_layar(ARTIFACT / 'layar-folder-stok.png')
        print('Screenshot folder Stok disimpan:', ARTIFACT / 'layar-folder-stok.png')
    except (GalatCdp, OSError) as exc:  # noqa: BLE001 - bukti tambahan saja
        lewat('screenshot folder Stok gagal diambil', exc)

    # ---- Kolom Modal/Jual: angka 0 langsung hilang saat kolom ditekan ----
    klien.klik('#openAddBtn', cek="document.getElementById('crudModal').classList.contains('open')")
    klien.tunggu(400)
    awal_modal = ev("document.getElementById('cBuy').value")
    ev("document.getElementById('cBuy').focus()")
    klien.tunggu(200)
    fokus_modal = ev("document.getElementById('cBuy').value")
    ok('tekan kolom Modal: angka 0 bawaan langsung hilang tanpa dihapus manual',
       awal_modal == '0' and fokus_modal == '', (awal_modal, fokus_modal))
    klien.isi('#cBuy', '11500')
    klien.tunggu(150)
    ev("document.getElementById('cBuy').blur()")
    klien.tunggu(200)
    ok('harga yang sudah diketik tetap utuh setelah kolom ditinggal',
       ev("document.getElementById('cBuy').value") == '11500', ev("document.getElementById('cBuy').value"))
    ev("(() => { const k = document.getElementById('cBuy'); k.focus(); k.value = ''; k.blur(); })()")
    klien.tunggu(250)
    ok('kolom Modal yang ditinggal kosong kembali ke 0 (bukan kosong/NaN)',
       ev("document.getElementById('cBuy').value") == '0', ev("document.getElementById('cBuy').value"))

    # Barang dengan harga modal dikosongkan tetap tersimpan sebagai 0, bukan menggagalkan form.
    klien.isi('#cName', 'Barang Harga Kosong')
    klien.isi('#cSku', SKU_HARGA)
    ev("(() => { const k = document.getElementById('cBuy'); k.focus(); k.value = ''; k.blur(); })()")
    klien.tunggu(200)
    klien.klik('#crudForm button[type="submit"]', cek=f"items.some(i => i.sku === '{SKU_HARGA}')")
    klien.tunggu(500)
    tersimpan_harga = ev(f"""(() => {{ const i = items.find(x => x.sku === '{SKU_HARGA}');
      return i ? {{ modal: i.buy_price, jual: i.sell_price }} : null; }})()""")
    if tersimpan_harga is None:
        lewat('barang dengan harga kosong belum tersimpan', keadaan_modal(klien))
    ok('kolom harga yang ditinggal kosong tersimpan sebagai 0 tanpa error',
       tersimpan_harga is not None and tersimpan_harga['modal'] == 0, tersimpan_harga)
    ok('tidak ada error JS setelah menyimpan harga 0',
       not [e for e in klien.galat_js() if 'crudModal' in e or 'buy_price' in e], klien.galat_js()[:2])

    # ---- Nama hanya spasi harus ditolak (regresi putaran 4) ----
    klien.klik('#openAddBtn', cek="document.getElementById('crudModal').classList.contains('open')")
    klien.tunggu(300)
    klien.isi('#cName', '     ')
    # Ketukan Simpan harus benar-benar sampai: kalau ketukan meleset, penolakan nama kosong akan
    # tampak "lulus" padahal aplikasinya tidak pernah menerima ketukan itu.
    TOLAK_NAMA_KOSONG = "document.getElementById('toast').textContent.includes('wajib diisi')"
    klien.klik('#crudForm button[type="submit"]', cek=TOLAK_NAMA_KOSONG)
    klien.tunggu(300)
    ok('ketukan Simpan diterima aplikasi walau nama hanya spasi', ev(TOLAK_NAMA_KOSONG), keadaan_modal(klien))
    ok('nama hanya spasi ditolak dan modal tetap terbuka', ev("document.getElementById('crudModal').classList.contains('open')"))
    ok('tidak ada barang tanpa nama yang masuk daftar', ev("!items.some(i => !String(i.name).trim())"))
    ev("closeModal('crudModal')")

    # ---- Cari sparepart & penanda filter stok ----
    ev("switchView('viewSearch')")
    klien.tunggu(250)
    klien.isi('#qInput', 'Barang Emulator')
    klien.tunggu(500)
    ok('hasil pencarian muncul di WebView', ev("document.querySelectorAll('#searchResults .search-result-card').length") >= 1)
    # Chip riwayat pencarian hanya terlihat kalau ada riwayat; catat satu supaya tumpang tindih
    # dengan daftar saran benar-benar bisa diukur (kalau tidak, barisnya setinggi 0 piksel).
    ev("pushRecent('Barang Emulator'); renderChips(); renderPopover('invPopover', $('qInput').value, invIdx, 'INV');")
    klien.tunggu(300)
    tumpang = ev("""(() => {
      const pop = document.getElementById('invPopover');
      const chip = document.querySelector('#chipsRow') || document.querySelector('.chip');
      if (!pop || !chip || getComputedStyle(pop).display === 'none') return null;
      const a = pop.getBoundingClientRect(), b = chip.getBoundingClientRect();
      if (!b.height) return null;
      return { popBawah: Math.round(a.bottom), chipAtas: Math.round(b.top), tumpang: a.bottom > b.top && a.top < b.bottom };
    })()""")
    ok('chip riwayat pencarian terlihat sehingga tumpang tindih bisa diukur', tumpang is not None, tumpang)
    ok('daftar saran tidak menutupi chip filter di tab Cari',
       tumpang is None or not tumpang['tumpang'], tumpang)
    ev("""(() => {
      window.__jejakChip = [];
      const c = document.querySelector('#viewSearch .filter-option:not(.active)');
      if (c) ['pointerdown', 'touchstart', 'mousedown', 'click'].forEach(t =>
        c.addEventListener(t, () => window.__jejakChip.push(t)));
    })()""")
    klien.tunggu(150)
    chip = ev("""(() => {
      const c = [...document.querySelectorAll('#viewSearch .filter-option')].find(x => !x.classList.contains('active'));
      if (!c) return null;
      return { teks: c.textContent.trim(),
               aktif: [...document.querySelectorAll('#viewSearch .filter-option.active')].map(b => b.textContent.trim()) };
    })()""")
    if chip:
        # Gunakan helper klik yang menunggu tata letak stabil, mencari titik yang benar-benar
        # terlihat, mengukur ulang sebelum setiap percobaan, dan memverifikasi efek ketukan.
        # Pengukuran koordinat sekali lalu dispatch langsung terbukti rentan terhadap viewport
        # WebView yang berubah ketika scrollIntoView berlangsung.
        selector_chip = '#viewSearch .filter-option:not(.active)'
        cek_chip = f"document.querySelectorAll('#viewSearch .filter-option.active').length > 0 && [...document.querySelectorAll('#viewSearch .filter-option.active')].some(b => b.textContent.trim() === {json.dumps(chip['teks'])})"
        try:
            klien.klik(selector_chip, cek=cek_chip, ulang=3)
        except Exception as e:
            aktif_gagal = ev("[...document.querySelectorAll('#viewSearch .filter-option.active')].map(b => b.textContent.trim())")
            jejak_gagal = ev("window.__jejakChip")
            ok(f"ketukan pertama pada chip '{chip['teks']}' langsung mengaktifkannya", False,
               f"sebelum={chip['aktif']} sesudah={aktif_gagal} peristiwa={jejak_gagal} galat={e}")
        else:
            aktif = ev("[...document.querySelectorAll('#viewSearch .filter-option.active')].map(b => b.textContent.trim())")
            jejak = ev("window.__jejakChip")
            ok(f"ketukan pertama pada chip '{chip['teks']}' langsung mengaktifkannya",
               chip['teks'] in aktif and chip['teks'] not in chip['aktif'],
               f"sebelum={chip['aktif']} sesudah={aktif} peristiwa={jejak}")
    else:
        ok('chip filter kategori tersedia untuk diuji ketukan', False, 'tidak ada tombol .filter-option di tab Cari')
    ev("document.querySelector('[data-search-manage]') && document.querySelector('[data-search-manage]').click()")
    klien.tunggu(400)
    ok('tombol Kelola Stok membuka tab Stok', ev("document.querySelector('.view.active').id") == 'viewStock')
    nota = ev("(() => { const n = document.getElementById('stockFilterNote'); return !!n && !n.classList.contains('hidden'); })()")
    ok('nota filter stok menjelaskan daftar yang tersaring', nota)
    ev("document.getElementById('stockFilterNoteClear').click()")
    klien.tunggu(300)

    # ---- Kasir: mode keluar, keranjang, simpan transaksi ----
    ev("switchView('viewCart')")
    klien.tunggu(300)
    klien.klik('#modeOutBtn')
    klien.tunggu(250)
    klien.isi('#scanInput', 'Barang Emulator')
    klien.tunggu(500)
    klien.tekan('#scanInput', 'Enter')
    klien.tunggu(400)
    ok('barang masuk ke keranjang kasir', ev("cart.length") >= 1, ev("JSON.stringify(cart)"))
    klien.klik('#checkoutBtn')
    klien.tunggu(600)
    ok('transaksi tersimpan sebagai riwayat', ev("logs.some(l => /Keluar|Jual|Transaksi/i.test(l.text))"), ev("JSON.stringify(logs.slice(0, 2))"))

    # ---- Bersihkan riwayat wajib konfirmasi (regresi putaran 4) ----
    ev("switchView('viewLogs')")
    klien.tunggu(300)
    jumlah_log = ev("logs.length")
    if jumlah_log:
        klien.klik('#clearLogsBtn')
        klien.tunggu(400)
        konfirmasi = ev("document.getElementById('confirmModal').classList.contains('open')")
        ok('membersihkan riwayat meminta konfirmasi lebih dulu', konfirmasi, f'log={jumlah_log}')
        if konfirmasi:
            ev("closeModal('confirmModal')")
            klien.tunggu(300)
            ok('membatalkan konfirmasi tidak menghapus riwayat', ev("logs.length") == jumlah_log)

    # ---- Sasaran sentuh tombol aksi dasbor ----
    ev("switchView('viewDashboard')")
    klien.tunggu(300)
    kecil_ukur = ev("""(() => ['dashCriticalBtn', 'openImportBtn', 'dashKasirBtn', 'openSuggestionsDash']
      .map(id => document.getElementById(id))
      .filter(el => el)
      .map(el => ({ id: el.id, tinggi: Math.round(el.getBoundingClientRect().height), lebar: Math.round(el.getBoundingClientRect().width) })))()""")
    kecil = [t for t in kecil_ukur if t['tinggi'] < 44]
    ok('empat tombol aksi dasbor memakai sasaran sentuh minimal 44 px',
       len(kecil_ukur) == 4 and not kecil, kecil_ukur)

    # ---- Rapikan data uji ----
    ev(f"items = items.filter(i => i.sku !== '{SKU_UJI}' && i.sku !== '{SKU_HARGA}'); cart = []; save(); renderAll();")
    ok('data uji dibersihkan kembali', not ev(f"items.some(i => i.sku === '{SKU_UJI}' || i.sku === '{SKU_HARGA}')"))
    errs = klien.galat_js()
    ok('tidak ada error JS sepanjang skenario WebView', not errs, errs[:3])

    if getattr(klien, 'sambungan_dibangun_ulang', 0):
        lewat('sambungan DevTools sempat putus dan dibangun ulang',
              f"{klien.sambungan_dibangun_ulang}x; hasil pemeriksaan tetap diambil dari aplikasi")
    if getattr(klien, 'penyegaran_jembatan', 0):
        lewat('jembatan DevTools disegarkan di tengah skenario',
              f"{klien.penyegaran_jembatan}x lewat STOKY_CDP_REFRESH; hasil tetap diambil dari aplikasi")
    if getattr(klien, 'target_berubah_sesudah_sambung_ulang', ''):
        lewat('target WebView berganti sesudah sambung ulang',
              klien.target_berubah_sesudah_sambung_ulang)

    try:
        klien.tangkapan_layar(ARTIFACT / 'layar-webview.png')
        print('Screenshot WebView disimpan:', ARTIFACT / 'layar-webview.png')
    except (GalatCdp, OSError) as exc:  # noqa: BLE001 - bukti tambahan saja
        lewat('screenshot WebView gagal diambil', exc)
    return terang


TRANSPORT = [False]  # diisi True kalau skenario berhenti karena jembatan DevTools putus


def simpan_pengumuman(klien, versi, halaman_url, terang):
    simpan_bukti({
        'status': 'GAGAL' if fails else 'LULUS',
        'penghubung': 'cdp_ws (WebSocket DevTools langsung, tanpa pustaka luar)',
        'perangkat': versi.get('userAgent', ''),
        'target': halaman_url,
        'warna_latar_terang': terang,
        'jumlah_pemeriksaan': len(hasil),
        'jumlah_gagal': fails,
        'pemeriksaan': hasil,
        'catatan': catatan,
        'error_js': klien.galat_js(),
        'sambungan_dibangun_ulang': getattr(klien, 'sambungan_dibangun_ulang', 0),
        'penyegaran_jembatan': getattr(klien, 'penyegaran_jembatan', 0),
        'target_berubah_sesudah_sambung_ulang': getattr(klien, 'target_berubah_sesudah_sambung_ulang', ''),
        # Penanda untuk CI: gagal karena jalur transport (jembatan DevTools putus), bukan karena
        # aplikasinya salah. Tahap emulator memakai penanda ini untuk boleh mengulang sekali.
        'galat_transport': TRANSPORT[0],
    })


def main():
    try:
        klien = KlienCdp(CDP, waktu_tunggu=45.0)
        klien.pasang_jejak_ketuk()
    except (GalatCdp, OSError) as exc:  # noqa: BLE001 - jembatan CDP WebView belum siap
        simpan_bukti({'status': 'GAGAL', 'penghubung': 'cdp_ws', 'galat_transport': True,
                     'alasan': f'jembatan CDP tidak bisa dihubungi: {exc}'[:300]})
        print('GAGAL: jembatan CDP WebView tidak bisa dihubungi:', exc)
        return 1

    halaman_url = klien.info_target.get('url', '')
    versi = {}
    try:
        versi = klien.panggil('Browser.getVersion', batas=10)
    except (GalatCdp, OSError):
        try:
            versi = {'userAgent': klien.nilai('navigator.userAgent')}
        except GalatCdp:
            versi = {}
    print('Perangkat WebView:', versi.get('product', '-'), '|', versi.get('userAgent', '-'))
    print('Target CDP:', halaman_url)

    terang = ''
    try:
        terang = jalankan(klien, versi, halaman_url)
    except GalatSambungan as exc:  # noqa: BLE001 - jembatan putus, bukan aplikasi yang salah
        TRANSPORT[0] = True
        ok('skenario emulator berjalan sampai selesai', False, str(exc)[:300])
        print('CATATAN: skenario berhenti karena jalur transport DevTools putus, bukan karena '
              'pemeriksaan aplikasi gagal.')
    except (GalatCdp, OSError) as exc:  # noqa: BLE001 - hentikan dengan bukti, bukan tenggelam
        ok('skenario emulator berjalan sampai selesai', False, str(exc)[:300])
    except Exception:  # noqa: BLE001
        ok('skenario emulator berjalan sampai selesai', False, traceback.format_exc()[-300:])

    try:
        simpan_pengumuman(klien, versi, halaman_url, terang)
    except Exception:  # noqa: BLE001 - bukti tetap harus tersimpan
        traceback.print_exc()
    print(f'Ringkasan: {len(hasil)} pemeriksaan, {fails} gagal, {len(catatan)} catatan.')
    klien.tutup()
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
