# Uji browser: tab terasa "nyangkut" (D-1 nota filter stok, D-2 pil indikator menggantung).
#
# D-1: setelah menekan "Kelola Stok" dari hasil pencarian, daftar Stok hanya menampilkan barang
#      yang cocok kata kunci dari halaman Cari tanpa penjelasan apa pun. Nota filter + tombol
#      "Tampilkan semua" harus menjelaskannya, dan baris tujuan harus tersorot.
# D-2: geseran yang dibatalkan (di bawah ambang) tidak boleh meninggalkan pil indikator di antara
#      dua tab, dan pembatalan klik setelah geseran tidak boleh menelan ketukan navigasi bawah.
#
# Jalankan: python3 -m http.server 8765 --directory www  (dari akar repo), lalu
#           python3 tests/e2e/tab_nyangkut.py
import sys

from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8765/index.html'
fails = 0
errs = []


def ok(name, cond, info=''):
    global fails
    fails += 0 if cond else 1
    print(('PASS' if cond else 'FAIL'), name, '' if cond else info)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': 393, 'height': 873}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('dialog', lambda d: d.accept())
    page.goto(URL)
    page.wait_for_load_state('load')
    ev = lambda js: page.evaluate(js)  # noqa: E731
    cdp = ctx.new_cdp_session(page)

    def touch(kind, points):
        cdp.send('Input.dispatchTouchEvent', {
            'type': kind,
            'touchPoints': [] if kind == 'touchEnd' else [{'x': p[0], 'y': p[1]} for p in points],
        })

    def swipe(x0, y0, dx, steps=8, step_delay=12, hold=500):
        touch('touchStart', [[x0, y0]])
        for i in range(1, steps + 1):
            touch('touchMove', [[x0 + (dx * i) / steps, y0]])
            page.wait_for_timeout(step_delay)
        touch('touchEnd', [[x0 + dx, y0]])
        page.wait_for_timeout(hold)

    # Daftar Stok punya dua tampilan: folder per kategori (bawaan) dan tabel datar. Keduanya
    # memakai penanda data-row-id yang sama, jadi hitungan baris di sini tidak bergantung tampilan.
    BARIS = "document.querySelectorAll('#tbody tr[data-row-id], #stockFolders [data-row-id]').length"

    def row_count():
        return ev(BARIS)

    active_view = lambda: ev("(() => { const v = document.querySelector('.view.active'); return v ? v.id : ''; })()")  # noqa: E731

    # ---- D-1: nota filter stok -------------------------------------------------------------
    ev("switchView('viewStock')")
    page.wait_for_timeout(200)
    baseline = row_count()
    ok('daftar stok awal terisi', baseline > 1, baseline)

    keyword = ev("(items[0] && items[0].name || '').split(' ')[0]")
    ok('kata kunci uji tersedia', bool(keyword), keyword)

    ev("switchView('viewSearch')")
    page.fill('#qInput', keyword)
    page.wait_for_timeout(350)
    cards = ev("document.querySelectorAll('#searchResults .search-result-card').length")
    ok('hasil pencarian muncul', cards >= 1, cards)

    page.evaluate("""() => {
      const btn = document.querySelector('[data-search-manage]');
      if (btn) btn.click();
    }""")
    page.wait_for_timeout(300)
    ok('Kelola Stok berpindah ke tab Stok', active_view() == 'viewStock', active_view())

    filtered = row_count()
    ok('daftar stok mengikuti filter pencarian', 0 < filtered < baseline, (filtered, baseline))
    note_visible = ev("(() => { const n = document.getElementById('stockFilterNote'); return !!n && !n.classList.contains('hidden') && n.getBoundingClientRect().height > 0; })()")
    ok('nota filter tampil saat daftar disaring', note_visible)
    note_text = ev("(() => { const n = document.getElementById('stockFilterNoteText'); return n ? n.textContent : ''; })()")
    ok('nota filter menjelaskan kata kunci aktif', keyword in note_text, note_text)
    ok('baris tujuan disorot', ev("document.querySelectorAll('#tbody tr.row-focus, #stockFolders .row-focus').length") >= 1)

    ev("document.getElementById('stockFilterNoteClear').click()")
    page.wait_for_timeout(300)
    ok('tombol Tampilkan semua mengembalikan seluruh daftar', row_count() == baseline, row_count())
    ok('nota filter hilang setelah dibersihkan', ev("document.getElementById('stockFilterNote').classList.contains('hidden')"))
    ok('kolom cari ikut dikosongkan', ev("document.getElementById('qInput').value") == '', ev("document.getElementById('qInput').value"))

    # ---- D-2: pil indikator & geseran yang dibatalkan ---------------------------------------
    ev("switchView('viewStock'); const m = document.querySelector('main.main-col'); m.scrollTop = 0")
    page.wait_for_timeout(250)

    pill_expect = ev("""() => {
      const pill = document.querySelector('.nav-indicator');
      const tab = document.querySelector('.bottom-nav .m-tab.active');
      if (!pill || !tab) return null;
      const w = Math.max(18, Math.round(tab.offsetWidth * 0.42));
      return Math.round(tab.offsetLeft + (tab.offsetWidth - w) / 2) + '|' + Math.round(w);
    }""")
    ok('pil indikator & tab aktif terdeteksi', pill_expect is not None, pill_expect)

    swipe(340, 400, -30, steps=3, step_delay=15, hold=120)
    swipe(120, 400, -30, steps=3, step_delay=15, hold=520)   # geseran pendek: harus dibatalkan
    ok('geseran di bawah ambang tidak memindah tab', active_view() == 'viewStock', active_view())
    got = ev("(() => { const p = document.querySelector('.nav-indicator'); return p ? p.style.transform : ''; })()")
    pill_now = ev("""() => {
      const pill = document.querySelector('.nav-indicator');
      if (!pill) return null;
      const m = /translate3d\\(([-\\d.]+)px/.exec(pill.style.transform || '');
      const w = /([\\d.]+)px/.exec(pill.style.width || '');
      return m && w ? Math.round(Number(m[1])) + '|' + Math.round(Number(w[1])) : null;
    }""")
    ok('pil indikator kembali ke tab aktif setelah geseran dibatalkan', pill_now == pill_expect, (pill_now, pill_expect, got))

    nav_before = ev("document.querySelector('.bottom-nav .m-tab.active').dataset.view")
    page.click('.bottom-nav .m-tab[data-view="viewSearch"]')
    page.wait_for_timeout(250)
    nav_after = ev("document.querySelector('.bottom-nav .m-tab.active').dataset.view")
    ok('ketukan navigasi bawah tetap jalan setelah geseran', nav_after == 'viewSearch' and nav_before != nav_after, (nav_before, nav_after))

    ok('tanpa error JS', not errs, errs)
    browser.close()

sys.exit(1 if fails else 0)
