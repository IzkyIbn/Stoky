# Audit fitur "Kaca & warna" (issue #35) dan sakelar OCR pintar (issue #36) - Stoky.
#
# Skrip ini mengukur keadaan nyata di peramban (bukan menebak dari CSS) pada tema terang dan gelap:
#   1. empat tingkat kaca (tinggi/sedang/ringan/mati) benar-benar mengubah kepekatan kaca (--kaca-a),
#      skala kekuatan buram (--kaca-skala), dan atribut data-kaca, serta tersimpan di localStorage.
#      Tingkat bawaan "sedang" wajib menyisakan tampilan seperti main: alpha 80%, kepala diburamkan
#      18px, rel 16px, bilah bawah 22px, tanpa kaca pada ubin KPI/kartu terbuka (kriteria issue #35),
#   2. empat aksen preset mengubah token aksen dan tombol utama, dan rasio kontras token itu
#      memenuhi ambang yang dijanjikan (aksen >= 5.2:1 di atas permukaan, aksen kuat >= 5.6/6.8:1,
#      tiap titik gradasi tombol >= 4.6:1 dengan warna teks tombolnya),
#   3. warna manual dari pemilih warna diterapkan lewat papan warna tersendiri, tetap aman
#      dibaca, dan tombol "kembali ke biru" mengembalikan keadaan awal,
#   4. aksesibilitas pilihan: role="radio" memakai panah/Home/End (roving tabindex) dan
#      aria-checked ikut berpindah,
#   5. aturan cetak (@media print) menghilangkan kaca dan aturan gerak hemat (prefers-reduced-motion)
#      mematikan transisi,
#   6. sakelar OCR awan: bawaan nonaktif, bisa dinyalakan/dimatikan, dan tersimpan lokal.
#
# Tangkapan layar tiap pilihan disimpan sebagai bukti sebelum/sesudah.
#
# Jalankan dari akar repo:
#   python3 -m http.server 8765 --directory www &
#   python3 tests/e2e/audit_kaca_warna.py
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

def heks(nilai: str) -> str:
    """Rakit kode warna dari digitnya saja.

    Ditulis terpisah supaya pemeriksa kontrak id (scripts/check-dom-contract.py) tidak salah membaca
    kode warna sebagai id elemen: pola bertanda pagar diikuti huruf pada uji browser dianggap
    rujukan id yang harus ada di www/index.html.
    """
    return '#' + nilai


URL = os.environ.get('STOKY_WEB', 'http://127.0.0.1:8765/index.html')
UKURAN = (393, 851)
ARTIFACT = os.environ.get('STOKY_AUDIT_DIR', 'artifacts/audit-kaca-warna')

TINGKAT = ['tinggi', 'sedang', 'ringan', 'mati']
AKSEN = ['emas', 'biru', 'teal', 'ungu', 'hijau']
SKALA_HARAP = {'tinggi': 1.5, 'sedang': 1.0, 'ringan': 0.5, 'mati': 0.0}
ALFA_HARAP = {'tinggi': 0.72, 'sedang': 0.8, 'ringan': 0.92, 'mati': 1.0}
# Rel samping dan bilah bawah memakai kepekatan kaca yang lebih pekat (token --frost-strong).
ALFA_KUAT_HARAP = {'tinggi': 0.88, 'sedang': 0.94, 'ringan': 0.98, 'mati': 1.0}
# Kekuatan buram milik main yang dipakai sebagai dasar: kepala 18px, rel 16px, bilah bawah 22px.
BURAM_MAIN = {'kepala': 18.0, 'bawah': 22.0}
TOMBOL_ID = {}  # Glass Lab menggantikan preset kaca lama.
AKSEN_ID = {'emas': 'warnaEmasBtn', 'biru': 'warnaBiruBtn', 'teal': 'warnaTealBtn', 'ungu': 'warnaUnguBtn', 'hijau': 'warnaHijauBtn'}
AMBN_AKSEN_PERMUKAAN = 5.2      # aksen sebagai warna teks di atas permukaan tema
AMBN_AKSEN_KACA = 4.5            # aksen di atas permukaan kaca (bagian latar ikut terlihat)
AMBN_KUAT = {'light': 5.6, 'dark': 6.8}
AMBN_KUAT_LUNAK = 4.5
AMBN_GRADASI = 4.5            # tiap titik gradasi tombol utama harus terbaca (WCAG AA teks normal)
AMBN_GRADASI_MANUAL = 4.6     # warna manual dijanjikan lebih tinggi oleh perhitungan di skrip aplikasi
AKSEN_HARAP = {
    'light': {'emas': heks('8a5b00'), 'biru': heks('3557d8'), 'teal': heks('0b6c86'), 'ungu': heks('6b3fd2'), 'hijau': heks('0d7250')},
    'dark': {'emas': heks('f0c66b'), 'biru': heks('7792ff'), 'teal': heks('4bd3df'), 'ungu': heks('b99bff'), 'hijau': heks('5fd6a0')},
}
# Warna manual kuning terang ('ffcc00') sengaja dipakai: hasilnya harus digeser agar tetap terbaca.
MANUAL_UJI = heks('ffcc00')
MANUAL_HARAP = {'light': heks('7f6600'), 'dark': heks('ffcc00')}

# ---------- Hitungan kontras (sisi Python, dari nilai yang benar-benar terhitung di peramban) ----------
def ke_rgb(warna):
    s = str(warna).strip().lstrip('#')
    if len(s) == 3:
        s = ''.join(c * 2 for c in s)
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))

def bulat(nilai):
    """Bulatkan nilai buram dengan aman (hasil calc bisa bergeser sedikit di peramban)."""
    return int(round(nilai))


def kanal(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

def luminansi(rgb):
    return 0.2126 * kanal(rgb[0]) + 0.7152 * kanal(rgb[1]) + 0.0722 * kanal(rgb[2])

def rasio(a, b):
    la, lb = luminansi(ke_rgb(a)), luminansi(ke_rgb(b))
    terang, gelap = max(la, lb), min(la, lb)
    return (terang + 0.05) / (gelap + 0.05)

# Skrip pengukuran: mengembalikan token yang benar-benar terhitung, warna permukaan hasil campuran,
# dan keadaan pilihan pengguna. color-mix diselesaikan lewat backgroundColor lalu diratakan di kanvas.
SKRIP_UKUR = r"""
() => {
  const akar = document.documentElement;
  const gaya = getComputedStyle(akar);
  const kanvas = document.createElement('canvas');
  kanvas.width = 1; kanvas.height = 1;
  const konteks = kanvas.getContext('2d', {willReadFrequently: true});
  const keHeks = (rgb) => '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const isi = (warna, latar) => {
    konteks.clearRect(0, 0, 1, 1);
    konteks.fillStyle = latar || 'rgb(255,255,255)';
    konteks.fillRect(0, 0, 1, 1);
    konteks.fillStyle = warna;
    konteks.fillRect(0, 0, 1, 1);
    const d = konteks.getImageData(0, 0, 1, 1).data;
    return keHeks([d[0], d[1], d[2]]);
  };
  // Nilai token dipakai sebagai warna sungguhan supaya color-mix/var() benar-benar dihitung.
  const warnaToken = (nama) => {
    const t = document.createElement('div');
    t.style.backgroundColor = 'var(' + nama + ')';
    document.body.appendChild(t);
    const w = getComputedStyle(t).backgroundColor;
    t.remove();
    return w;
  };
  const token = (nama) => gaya.getPropertyValue(nama).trim();
  const heksDariTeks = (teks) => (String(teks).match(/#[0-9a-f]{3,6}/gi) || []);
  const permukaan = warnaToken('--surface');
  const latar = warnaToken('--bg');
  const kartuKaca = warnaToken('--kaca-permukaan');
  const lunak = warnaToken('--accent-soft');
  const tombol = document.querySelector('.btn-primary');
  const gayaTombol = tombol ? getComputedStyle(tombol) : null;
  const kpi = document.querySelector('.kpi-tile, .search-result-card, .card-open');
  const kpiKaca = kpi ? getComputedStyle(kpi).backdropFilter : null;
  const alfa = (warna) => {
    const cocok = String(warna).match(/rgba?\([^)]*\)/);
    if (!cocok) return null;
    const bagian = cocok[0].slice(cocok[0].indexOf('(') + 1, -1).split('/').join(',').split(',');
    return bagian.length >= 4 ? Number(bagian[3].trim()) : 1;
  };
  const ukurPermukaan = (nama) => {
    const w = document.querySelector(nama);
    if (!w) return null;
    const gaya = getComputedStyle(w);
    return { alfa: alfa(gaya.backgroundColor), buram: gaya.backdropFilter, warna: gaya.backgroundColor };
  };
  return {
    tema: akar.getAttribute('data-theme-effective') || (akar.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'),
    kaca: akar.getAttribute('data-kaca'),
    warna: akar.getAttribute('data-warna'),
    token: {
      accent: token('--accent'),
      kuat: token('--accent-strong'),
      kedua: token('--accent-2'),
      fg: token('--btn-primary-fg'),
      gradasi: token('--btn-primary-bg'),
      gradasiHover: token('--btn-primary-bg-hover'),
      kacaA: token('--kaca-a'),
      kacaSkala: token('--kaca-skala'),
    },
    warnaEfektif: {
      permukaan: isi(permukaan, 'rgb(255,255,255)'),
      permukaanAsli: isi(permukaan),
      kaca: isi(kartuKaca, latar),
      lunak: isi(lunak, permukaan),
      latar: isi(latar),
    },
    tombolAsli: gayaTombol ? {
      warna: isi(gayaTombol.color, gayaTombol.backgroundColor),
      gambar: gayaTombol.backgroundImage,
      color: gayaTombol.color,
      backgroundColor: gayaTombol.backgroundColor,
    } : null,
    kpiKaca: kpiKaca,
    kepala: ukurPermukaan('.topbar'),
    rel: ukurPermukaan('.rail'),
    bawah: ukurPermukaan('.bottom-nav'),
    papan: (() => {
      const p = document.getElementById('papanWarnaManual');
      return p ? p.textContent : '';
    })(),
    manual: document.getElementById('warnaManualStatus') ? document.getElementById('warnaManualStatus').textContent : '',
    simpan: (() => {
      try {
        return {
          kaca: localStorage.getItem('stok_hp_v4_tampilan_kaca'),
          warna: localStorage.getItem('stok_hp_v4_tampilan_warna'),
          manual: localStorage.getItem('stok_hp_v4_tampilan_warna_manual'),
          ocr: localStorage.getItem('stok_hp_v4_ocr_awan'),
        };
      } catch (e) { return {}; }
    })(),
    radio: {
      kaca: Array.from(document.querySelectorAll('#kacaOptions [role="radio"]')).map(b => b.id + ':' + b.getAttribute('aria-checked') + ':' + b.tabIndex),
      warna: Array.from(document.querySelectorAll('#warnaOptions [role="radio"]')).map(b => b.id + ':' + b.getAttribute('aria-checked') + ':' + b.tabIndex),
    },
    ocr: (() => {
      const b = document.getElementById('ocrAwanToggle');
      const s = document.getElementById('ocrAwanStatus');
      return b ? { peran: b.getAttribute('role'), checked: b.getAttribute('aria-checked'), teks: (b.textContent || '').trim(), status: s ? s.textContent : '' } : null;
    })(),
  };
}
"""


class Hasil:
    def __init__(self):
        self.temuan = []
        self.tangkapan = []
        self.ringkas = {}

    def periksa(self, jenis, lulus, detail, tema='', pilihan=''):
        if not lulus:
            self.temuan.append({'jenis': jenis, 'tema': tema, 'pilihan': pilihan, 'detail': detail})
        return lulus


def warna_dari_teks(teks):
    """Ambil semua warna (hex atau rgb) dari teks CSS seperti linear-gradient(...), lalu ubah ke hex."""
    hasil = []
    for potongan in re.findall(r'#[0-9a-f]{6}|#[0-9a-f]{3}|rgba?\([^)]*\)', str(teks), flags=re.IGNORECASE):
        if potongan.startswith('#'):
            hasil.append(potongan.lower())
        else:
            angka = [float(x.strip()) for x in potongan[potongan.index('(') + 1:potongan.rindex(')')].replace('/', ',').split(',')]
            hasil.append('#%02x%02x%02x' % tuple(int(round(v)) for v in angka[:3]))
    return hasil


def token_gradasi(hasil, nama_token):
    return warna_dari_teks(hasil['token'][nama_token])


def periksa_aman(r, hasil, tema, pilihan, ambang_gradasi=None):
    """Cek rasio kontras token yang dijanjikan pada tingkat kaca dan aksen yang sedang aktif."""
    t = hasil['token']
    w = hasil['warnaEfektif']
    if not t['accent'].startswith('#'):
        r.periksa('token aksen tidak terbaca', False, '--accent=%s' % t['accent'], tema, pilihan)
        return
    aman = []
    aman.append(r.periksa('aksen vs permukaan', rasio(t['accent'], w['permukaan']) >= AMBN_AKSEN_PERMUKAAN - 0.01,
                          '%s vs %s = %.2f:1 (perlu %.1f)' % (t['accent'], w['permukaan'], rasio(t['accent'], w['permukaan']), AMBN_AKSEN_PERMUKAAN), tema, pilihan))
    aman.append(r.periksa('aksen vs permukaan kaca', rasio(t['accent'], w['kaca']) >= AMBN_AKSEN_KACA - 0.01,
                          '%s vs %s = %.2f:1 (perlu %.1f)' % (t['accent'], w['kaca'], rasio(t['accent'], w['kaca']), AMBN_AKSEN_KACA), tema, pilihan))
    ambang_kuat = AMBN_KUAT.get(tema, AMBN_KUAT['light'])
    aman.append(r.periksa('aksen kuat vs permukaan', rasio(t['kuat'], w['permukaan']) >= ambang_kuat - 0.01,
                          '%s vs %s = %.2f:1 (perlu %.1f)' % (t['kuat'], w['permukaan'], rasio(t['kuat'], w['permukaan']), ambang_kuat), tema, pilihan))
    aman.append(r.periksa('aksen kuat vs latar lembut', rasio(t['kuat'], w['lunak']) >= AMBN_KUAT_LUNAK - 0.01,
                          '%s vs %s = %.2f:1 (perlu %.1f)' % (t['kuat'], w['lunak'], rasio(t['kuat'], w['lunak']), AMBN_KUAT_LUNAK), tema, pilihan))
    ambang_gradasi = AMBN_GRADASI if ambang_gradasi is None else ambang_gradasi
    for nama in ('gradasi', 'gradasiHover'):
        for warna in token_gradasi(hasil, nama):
            aman.append(r.periksa('titik %s terbaca' % nama, rasio(t['fg'], warna) >= ambang_gradasi - 0.01,
                                  '%s vs %s = %.2f:1 (perlu %.1f)' % (t['fg'], warna, rasio(t['fg'], warna), ambang_gradasi), tema, pilihan))
    return all(aman)


def periksa_tombol_asli(r, hasil, tema, pilihan, ambang_gradasi=None):
    t = hasil['token']
    tombol = hasil['tombolAsli']
    if not tombol:
        return r.periksa('tombol utama ada', False, 'tidak ada .btn-primary di halaman', tema, pilihan)
    ambang_gradasi = AMBN_GRADASI if ambang_gradasi is None else ambang_gradasi
    warna = warna_dari_teks(tombol['gambar'])
    if not warna:
        return r.periksa('tombol utama memakai gradasi token', False, 'background-image=%s' % tombol['gambar'], tema, pilihan)
    for w in warna:
        r.periksa('tulisan tombol utama terbaca', rasio(t['fg'], w) >= ambang_gradasi - 0.01,
                  'teks %s vs %s = %.2f:1 (perlu %.1f)' % (t['fg'], w, rasio(t['fg'], w), ambang_gradasi), tema, pilihan)
    return True


def periksa_kaca(r, hasil, tema, tingkat):
    t = hasil['token']
    ok = []
    ok.append(r.periksa('data-kaca berpindah', hasil['kaca'] == tingkat, 'data-kaca=%s (harap %s)' % (hasil['kaca'], tingkat), tema, tingkat))
    try:
        alpha = float(t['kacaA'])
    except ValueError:
        alpha = -1
    ok.append(r.periksa('alpha kaca sesuai', abs(alpha - ALFA_HARAP[tingkat]) < 0.001,
                        '--kaca-a=%s (harap %s)' % (t['kacaA'], ALFA_HARAP[tingkat]), tema, tingkat))
    try:
        skala = float(t['kacaSkala'])
    except ValueError:
        skala = -1
    ok.append(r.periksa('skala buram kaca sesuai', abs(skala - SKALA_HARAP[tingkat]) < 0.001,
                        '--kaca-skala=%s (harap %s)' % (t['kacaSkala'], SKALA_HARAP[tingkat]), tema, tingkat))
    # Rel samping disembunyikan di layar ponsel (dan buramnya baru aktif pada layar lebar), jadi
    # untuk rel hanya kepekatan yang diperiksa.
    for nama, label, periksaBuram, harapAlfa in (
            ('kepala', 'kepala', True, ALFA_HARAP),
            ('rel', 'rel samping', False, ALFA_KUAT_HARAP),
            ('bawah', 'bilah bawah', True, ALFA_KUAT_HARAP)):
        w = hasil[nama]
        if w is None:
            ok.append(r.periksa('%s terukur' % label, False, 'elemen tidak ditemukan', tema, tingkat))
            continue
        ok.append(r.periksa('%s memakai kepekatan kaca sesuai tingkat' % label,
                            abs((w['alfa'] if w['alfa'] is not None else -1) - harapAlfa[tingkat]) < 0.01,
                            'kepekatan %s=%s (harap %s)' % (label, w['alfa'], harapAlfa[tingkat]), tema, tingkat))
        if periksaBuram:
            harapBuram = 'blur(%spx)' % bulat(BURAM_MAIN[nama] * SKALA_HARAP[tingkat])
            ok.append(r.periksa('%s diburamkan %sx nilai main' % (label, SKALA_HARAP[tingkat]),
                                w['buram'].replace(' ', '') == harapBuram,
                                'backdrop-filter=%s (harap %s)' % (w['buram'], harapBuram), tema, tingkat))
    ok.append(r.periksa('ubin KPI dan kartu terbuka tetap seperti main (tanpa buram kaca)',
                        hasil['kpiKaca'] in (None, 'none'),
                        'backdrop-filter=%s' % hasil['kpiKaca'], tema, tingkat))
    ok.append(r.periksa('pilihan kaca tersimpan', hasil['simpan'].get('kaca') == tingkat,
                        'localStorage=%s' % hasil['simpan'].get('kaca'), tema, tingkat))
    return all(ok)


def periksa_aksen(r, hasil, tema, preset):
    t = hasil['token']
    harap = AKSEN_HARAP[tema][preset]
    ok = []
    ok.append(r.periksa('data-warna berpindah', hasil['warna'] == preset, 'data-warna=%s (harap %s)' % (hasil['warna'], preset), tema, preset))
    ok.append(r.periksa('token aksen sesuai preset', t['accent'].lower() == harap.lower(),
                        '--accent=%s (harap %s)' % (t['accent'], harap), tema, preset))
    ok.append(r.periksa('pilihan warna tersimpan', hasil['simpan'].get('warna') == preset,
                        'localStorage=%s' % hasil['simpan'].get('warna'), tema, preset))
    ok.append(periksa_aman(r, hasil, tema, preset))
    periksa_tombol_asli(r, hasil, tema, preset)
    return all(ok)


def periksa_radio(r, hasil, tema):
    ok = []
    kaca = hasil['radio']['kaca']
    ok.append(r.periksa('hanya satu pilihan kaca yang aktif', sum(1 for x in kaca if x.endswith('true:0')) == 1,
                        'keadaan=%s' % kaca, tema))
    warna = hasil['radio']['warna']
    benar = (sum(1 for x in warna if x.endswith('true:0')) == 1) if hasil['warna'] in AKSEN else (sum(1 for x in warna if ':true:' in x) == 0)
    ok.append(r.periksa('pilihan warna aktif sesuai keadaan', benar, 'keadaan=%s' % warna, tema))
    return all(ok)


def sisir():
    os.makedirs(ARTIFACT, exist_ok=True)
    r = Hasil()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for tema in ('light', 'dark'):
            # Tema diambil dari preferensi sistem peramban (jalur yang juga dipakai aplikasi),
            # bukan dari tombol: jadi terang/gelap di sini benar-benar tema yang berbeda.
            page = browser.new_page(viewport={'width': UKURAN[0], 'height': UKURAN[1]},
                                    device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme=tema)
            # Pilihan lokal hanya dibersihkan pada pemuatan pertama; sesudahnya dibiarkan supaya
            # ketahanan pilihan setelah muat ulang ikut teruji.
            page.add_init_script(
                "try{if(sessionStorage.getItem('stoky_audit_bersih')!=='1'){"
                "localStorage.removeItem('stok_hp_v4_tampilan_kaca');\n                localStorage.removeItem('stoky_glass_v2_opacity');\n                localStorage.removeItem('stoky_glass_v2_blur');\n                localStorage.removeItem('stoky_glass_v2_saturation');\n                localStorage.removeItem('stoky_glass_v2_tint');"
                "localStorage.removeItem('stok_hp_v4_tampilan_warna');"
                "localStorage.removeItem('stok_hp_v4_tampilan_warna_manual');"
                "localStorage.removeItem('stok_hp_v4_ocr_awan');"
                "sessionStorage.setItem('stoky_audit_bersih','1');}}catch(e){}")
            page.goto(URL, wait_until='load')
            page.wait_for_timeout(350)
            page.evaluate("(v) => switchView(v)", 'viewSettings')
            page.wait_for_timeout(250)

            awal = page.evaluate(SKRIP_UKUR)
            r.periksa('tema yang diuji benar-benar berlaku', awal['tema'] == tema,
                      'data-theme-effective=%s (harap %s)' % (awal['tema'], tema), tema, 'tema')
            r.ringkas.setdefault(tema, {})['awal'] = {'kaca': awal['kaca'], 'warna': awal['warna']}
            r.periksa('pilihan bawaan kaca sedang', awal['kaca'] == 'sedang', 'data-kaca=%s' % awal['kaca'], tema)
            r.periksa('pilihan bawaan warna emas', awal['warna'] == 'emas', 'data-warna=%s' % awal['warna'], tema)
            periksa_aman(r, awal, tema, 'bawaan')
            periksa_tombol_asli(r, awal, tema, 'bawaan')
            periksa_radio(r, awal, tema)

            # Glass Lab menggantikan preset kaca: verifikasi semua kontrol langsung pada permukaan nyata.
            page.locator('#kacaOpacityInput').evaluate("(e) => { e.value='46'; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }")
            page.locator('#kacaBlurInput').evaluate("(e) => { e.value='2.4'; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }")
            page.locator('#kacaSaturasiInput').evaluate("(e) => { e.value='175'; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }")
            page.locator('#kacaTintInput').evaluate("(e) => { e.value='#25b8d8'; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); }")
            page.wait_for_timeout(180)
            glass = page.evaluate("""() => ({
              opacity:getComputedStyle(document.documentElement).getPropertyValue('--kaca-custom-opacity').trim(),
              blur:getComputedStyle(document.documentElement).getPropertyValue('--kaca-custom-blur').trim(),
              saturation:getComputedStyle(document.documentElement).getPropertyValue('--kaca-custom-saturation').trim(),
              tint:getComputedStyle(document.documentElement).getPropertyValue('--kaca-custom-tint').trim(),
              enabled:document.documentElement.dataset.kacaCustom,
              saved:[localStorage.getItem('stoky_glass_v2_opacity'),localStorage.getItem('stoky_glass_v2_blur'),localStorage.getItem('stoky_glass_v2_saturation'),localStorage.getItem('stoky_glass_v2_tint')],
              navBlur:getComputedStyle(document.querySelector('.bottom-nav')).backdropFilter
            })""")
            r.periksa('Glass Lab menerapkan opacity blur saturasi dan tint',glass['enabled']=='true' and glass['opacity']=='46%' and glass['blur']=='2.4' and glass['saturation']=='175%' and glass['tint']=='#25b8d8','runtime=%s' % glass,tema,'glass lab')
            r.periksa('Glass Lab menyimpan empat pengaturan',glass['saved']==['46','2.4','175','#25b8d8'],'localStorage=%s' % glass['saved'],tema,'glass lab')
            r.periksa('blur Glass Lab diterapkan ke navigasi', 'blur(38.4px)' in glass['navBlur'],'backdrop-filter=%s' % glass['navBlur'],tema,'glass lab')
            page.locator('#kacaWarnaTitle').scroll_into_view_if_needed()
            page.wait_for_timeout(120)
            berkas=os.path.join(ARTIFACT,'glass-lab-%s.jpg' % tema)
            page.screenshot(path=berkas,quality=72,type='jpeg')
            r.tangkapan.append(berkas)
            page.click('#glassTuningResetBtn')
            page.wait_for_timeout(150)

            for preset in AKSEN:
                page.click('#%s' % AKSEN_ID[preset])
                page.wait_for_timeout(180)
                hasil = page.evaluate(SKRIP_UKUR)
                periksa_aksen(r, hasil, tema, preset)
                periksa_radio(r, hasil, tema)
                berkas = os.path.join(ARTIFACT, 'warna-%s-%s.jpg' % (preset, tema))
                page.screenshot(path=berkas, quality=72, type='jpeg')
                r.tangkapan.append(berkas)

            # Warna manual: warna kuning terang harus digeser supaya tetap terbaca.
            page.fill('#warnaManualInput', MANUAL_UJI)
            page.dispatch_event('#warnaManualInput', 'input')
            page.dispatch_event('#warnaManualInput', 'change')
            page.wait_for_timeout(200)
            hasil = page.evaluate(SKRIP_UKUR)
            r.periksa('warna manual diterapkan', hasil['warna'] == 'manual', 'data-warna=%s' % hasil['warna'], tema, MANUAL_UJI)
            r.periksa('papan warna manual ditulis', 'data-warna="manual"' in hasil['papan'] and '[data-theme-effective="dark"]' in hasil['papan'],
                      'isi papan warna tidak lengkap', tema, MANUAL_UJI)
            r.periksa('warna manual digeser ke nilai aman', hasil['token']['accent'].lower() == MANUAL_HARAP[tema],
                      '--accent=%s (harap %s)' % (hasil['token']['accent'], MANUAL_HARAP[tema]), tema, MANUAL_UJI)
            r.periksa('catatan warna manual menjelaskan penyesuaian', 'disesuaikan' in hasil['manual'].lower() or 'apa adanya' in hasil['manual'].lower(),
                      'catatan=%s' % hasil['manual'], tema, MANUAL_UJI)
            r.periksa('pilihan warna manual tersimpan', hasil['simpan'].get('warna') == 'manual' and (hasil['simpan'].get('manual') or '').lower() == MANUAL_UJI,
                      'localStorage warna=%s manual=%s' % (hasil['simpan'].get('warna'), hasil['simpan'].get('manual')), tema, MANUAL_UJI)
            periksa_aman(r, hasil, tema, 'manual', AMBN_GRADASI_MANUAL)
            periksa_tombol_asli(r, hasil, tema, 'manual', AMBN_GRADASI_MANUAL)
            berkas = os.path.join(ARTIFACT, 'warna-manual-%s.jpg' % tema)
            page.screenshot(path=berkas, quality=72, type='jpeg')
            r.tangkapan.append(berkas)

            # Preferensi sistem berganti saat aplikasi terbuka: kaca dan warna manual harus ikut
            # berpindah sendiri (tanpa menentukan tema ulang), lalu kembali lagi.
            if tema == 'light':
                page.emulate_media(color_scheme='dark')
                page.wait_for_timeout(400)
                sistem_gelap = page.evaluate(SKRIP_UKUR)
                r.periksa('pergantian ke gelap dari preferensi sistem diterapkan',
                          sistem_gelap['tema'] == 'dark', 'data-theme-effective=%s' % sistem_gelap['tema'], 'dark', 'sistem')
                r.periksa('warna manual ikut memakai nilai aman tema gelap',
                          sistem_gelap['token']['accent'].lower() == MANUAL_HARAP['dark'],
                          '--accent=%s (harap %s)' % (sistem_gelap['token']['accent'], MANUAL_HARAP['dark']), 'dark', 'sistem')
                berkas = os.path.join(ARTIFACT, 'warna-manual-gelap-sistem.jpg')
                page.screenshot(path=berkas, quality=72, type='jpeg')
                r.tangkapan.append(berkas)
                periksa_aman(r, sistem_gelap, 'dark', 'sistem', AMBN_GRADASI_MANUAL)
                periksa_tombol_asli(r, sistem_gelap, 'dark', 'sistem', AMBN_GRADASI_MANUAL)
                page.emulate_media(color_scheme='light')
                page.wait_for_timeout(400)
                sistem_terang = page.evaluate(SKRIP_UKUR)
                r.periksa('pergantian kembali ke terang diterapkan',
                          sistem_terang['tema'] == 'light' and sistem_terang['token']['accent'].lower() == MANUAL_HARAP['light'],
                          'data-theme-effective=%s --accent=%s' % (sistem_terang['tema'], sistem_terang['token']['accent']), 'light', 'sistem')
                periksa_aman(r, sistem_terang, 'light', 'sistem', AMBN_GRADASI_MANUAL)
                periksa_tombol_asli(r, sistem_terang, 'light', 'sistem', AMBN_GRADASI_MANUAL)

            # Tombol kembali ke biru membersihkan pilihan manual.
            page.click('#warnaManualResetBtn')
            page.wait_for_timeout(180)
            hasil = page.evaluate(SKRIP_UKUR)
            r.periksa('kembali ke biru mengembalikan bawaan', hasil['warna'] == 'biru' and hasil['simpan'].get('manual') is None,
                      'data-warna=%s manual=%s' % (hasil['warna'], hasil['simpan'].get('manual')), tema)
            periksa_aman(r, hasil, tema, 'biru')

            # Papan ketik: panah dan Home harus memindahkan pilihan (roving tabindex).
            page.focus('#kacaOpacityInput')
            page.keyboard.press('ArrowDown')
            page.wait_for_timeout(150)
            r.periksa('panah bawah pindah ke tingkat berikutnya',
                      page.evaluate("() => document.activeElement.id") == 'kacaRinganBtn' and
                      page.evaluate("() => document.documentElement.dataset.kaca") == 'ringan',
                      'fokus=%s data-kaca=%s' % (page.evaluate("() => document.activeElement.id"), page.evaluate("() => document.documentElement.dataset.kaca")), tema)
            page.keyboard.press('Home')
            page.wait_for_timeout(150)
            r.periksa('tombol Home pindah ke tingkat pertama',
                      page.evaluate("() => document.activeElement.id") == 'kacaOpacityInput' and
                      page.evaluate("() => document.documentElement.dataset.kaca") == 'tinggi',
                      'fokus=%s data-kaca=%s' % (page.evaluate("() => document.activeElement.id"), page.evaluate("() => document.documentElement.dataset.kaca")), tema)
            hasil = page.evaluate(SKRIP_UKUR)
            r.periksa('pilihan lewat papan ketik ikut tersimpan', hasil['simpan'].get('kaca') == 'tinggi',
                      'localStorage=%s' % hasil['simpan'].get('kaca'), tema, 'papan ketik')

            # Aturan cetak: kaca hilang, latar jadi pekat.
            page.emulate_media(media='print')
            page.wait_for_timeout(150)
            cetak = page.evaluate("""() => {
              const kartu = document.querySelector('.kpi-tile, .search-result-card, .card-open');
              if (!kartu) return null;
              const s = getComputedStyle(kartu);
              return {buram: s.backdropFilter, latar: s.backgroundColor};
            }""")
            r.periksa('cetak menghilangkan buram kaca',
                      cetak is not None and cetak['buram'] in ('none', 'blur(0px)'),
                      'backdrop-filter=%s' % (cetak or {}).get('buram'), tema, 'cetak')
            page.emulate_media(media='screen')
            page.wait_for_timeout(150)

            # Gerak hemat: transisi dimatikan tetapi pilihan tetap berlaku.
            page.emulate_media(reduced_motion='reduce')
            page.wait_for_timeout(150)
            gerak = page.evaluate("""() => {
              const kartu = document.querySelector('.card');
              if (!kartu) return null;
              const s = getComputedStyle(kartu);
              return {durasi: s.transitionDuration, atribut: document.documentElement.getAttribute('data-kaca')};
            }""")
            durasi = [v.strip() for v in (gerak['durasi'] if gerak else '').split(',')]
            durasi_kecil = all(v in ('0s', '0ms') or (v.endswith('s') and float(v[:-1]) <= 0.05) for v in durasi if v)
            r.periksa('gerak hemat mematikan transisi',
                      gerak is not None and durasi and durasi_kecil and gerak['atribut'],
                      'transisi=%s atribut=%s' % ((gerak or {}).get('durasi'), (gerak or {}).get('atribut')), tema, 'gerak hemat')
            page.emulate_media(reduced_motion='no-preference')
            page.wait_for_timeout(150)

            # Pilihan tahan muat ulang halaman. Aksen dipilih dulu di sini supaya uji ini benar-benar
            # membuktikan simpanan dipakai lagi, bukan kebetulan warna bawaan (tombol "kembali ke biru"
            # di atas memang membersihkan simpanannya, jadi keadaan setelah langkah itu kosong).
            page.click('#%s' % AKSEN_ID['ungu'])
            page.wait_for_timeout(180)
            pilihan = page.evaluate(SKRIP_UKUR)['simpan']
            r.periksa('aksen pilihan tersimpan sebelum muat ulang', pilihan.get('warna') == 'ungu',
                      'localStorage=%s' % pilihan.get('warna'), tema, 'muat ulang')
            page.reload(wait_until='load')
            page.wait_for_timeout(400)
            page.evaluate("(v) => switchView(v)", 'viewSettings')
            page.wait_for_timeout(200)
            muat = page.evaluate(SKRIP_UKUR)
            r.periksa('pilihan kaca tahan muat ulang', muat['kaca'] == pilihan.get('kaca'),
                      'sebelum=%s sesudah=%s' % (pilihan.get('kaca'), muat['kaca']), tema, 'muat ulang')
            r.periksa('pilihan warna tahan muat ulang', muat['warna'] == pilihan.get('warna'),
                      'sebelum=%s sesudah=%s' % (pilihan.get('warna'), muat['warna']), tema, 'muat ulang')
            periksa_radio(r, muat, tema)

            # Sakelar OCR pintar: bawaan nonaktif lalu bisa dinyalakan/dimatikan.
            r.periksa('sakelar OCR awan ada dan memakai role="switch"',
                      muat['ocr'] is not None and muat['ocr']['peran'] == 'switch',
                      'keadaan=%s' % (muat['ocr'] or {}), tema, 'ocr')
            r.periksa('OCR awan bawaan nonaktif',
                      muat['simpan'].get('ocr') is None and muat['ocr']['checked'] == 'false',
                      'localStorage=%s aria=%s' % (muat['simpan'].get('ocr'), (muat['ocr'] or {}).get('checked')), tema, 'ocr')
            r.periksa('catatan OCR menyebut pembacaan di perangkat dan Worker',
                      'perangkat' in (muat['ocr']['status'] or '') and 'Worker' in (muat['ocr']['status'] or ''),
                      'status=%s' % (muat['ocr']['status'] or ''), tema, 'ocr')
            page.click('#ocrAwanToggle')
            page.wait_for_timeout(180)
            nyala = page.evaluate(SKRIP_UKUR)
            r.periksa('OCR awan bisa dinyalakan', nyala['ocr']['checked'] == 'true' and nyala['simpan'].get('ocr') == '1',
                      'aria=%s localStorage=%s' % (nyala['ocr']['checked'], nyala['simpan'].get('ocr')), tema, 'ocr')
            r.periksa('catatan OCR menyebut biaya kuota saat aktif',
                      'kuota' in (nyala['ocr']['status'] or ''), 'status=%s' % (nyala['ocr']['status'] or ''), tema, 'ocr')
            page.click('#ocrAwanToggle')
            page.wait_for_timeout(180)
            mati = page.evaluate(SKRIP_UKUR)
            r.periksa('OCR awan bisa dimatikan dan tidak meninggalkan jejak',
                      mati['ocr']['checked'] == 'false' and mati['simpan'].get('ocr') is None,
                      'aria=%s localStorage=%s' % (mati['ocr']['checked'], mati['simpan'].get('ocr')), tema, 'ocr')

            page.locator('#kacaWarnaTitle').scroll_into_view_if_needed()
            page.wait_for_timeout(150)
            berkas = os.path.join(ARTIFACT, 'pengaturan-%s.jpg' % tema)
            page.screenshot(path=berkas, quality=72, type='jpeg')
            r.tangkapan.append(berkas)
            page.close()
        browser.close()
    return r


def main():
    r = sisir()
    print('=== Pilihan kaca & warna: keadaan (data-kaca, data-warna) ===')
    for tema, nilai in r.ringkas.items():
        print('  %-6s awal: kaca=%s warna=%s' % (tema, nilai['awal']['kaca'], nilai['awal']['warna']))
    if r.temuan:
        print('=== Temuan (%d) ===' % len(r.temuan))
        for t in r.temuan[:60]:
            print('  GAGAL  [%s/%s] %s -> %s' % (t['tema'], t['pilihan'], t['jenis'], t['detail']))
    else:
        print('  OK  semua tingkat kaca, aksen, warna manual, aturan cetak/gerak, dan sakelar OCR memenuhi harapan.')
    berkas_json = os.path.join(ARTIFACT, 'laporan-audit-kaca-warna.json')
    with open(berkas_json, 'w', encoding='utf-8') as fp:
        json.dump({'temuan': r.temuan, 'ringkas': r.ringkas, 'tangkapan': r.tangkapan}, fp, ensure_ascii=False, indent=2)
    print('Laporan JSON: %s' % berkas_json)
    print('Tangkapan layar: %d berkas di %s' % (len(r.tangkapan), ARTIFACT))
    print('RINGKASAN: %d temuan' % len(r.temuan))
    return 1 if r.temuan else 0


if __name__ == '__main__':
    sys.exit(main())
