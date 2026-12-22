# Audit aksesibilitas Stoky: nama aksesibel, label kolom, gambar, dan urutan judul.
#
# Skrip ini memeriksa keadaan nyata halaman di peramban (bukan menebak dari berkas sumber),
# pada dua tema, untuk delapan tab aplikasi. Yang diperiksa:
#   1. nama aksesibel  : setiap kontrol yang bisa dipakai (tombol, tautan, kolom isian, pilihan)
#                        harus punya nama yang bisa dibaca pembaca layar,
#   2. label kolom     : kolom isian harus punya <label>, aria-label, atau aria-labelledby,
#                        bukan hanya placeholder,
#   3. gambar          : setiap gambar punya alt, atau ditandai aria-hidden kalau memang hiasan,
#   4. urutan judul    : tingkat judul tidak melompat (mis. h2 langsung ke h4),
#   5. atribut dasar   : <html lang> terisi dan tidak ada tabindex bernilai positif.
#
# Jalankan dari akar repo:
#   python3 -m http.server 8765 --directory www &
#   python3 tests/e2e/audit_aksesibilitas.py
import json
import os
import sys

from playwright.sync_api import sync_playwright

URL = os.environ.get('STOKY_WEB', 'http://127.0.0.1:8765/index.html')
UKURAN = (393, 851)
ARTIFACT = os.environ.get('STOKY_AUDIT_DIR', 'artifacts/audit-aksesibilitas')

TAB = [
    ('viewDashboard', 'tabDashboard', 'dasbor'),
    ('viewStock', 'tabStock', 'stok'),
    ('viewSearch', 'tabSearch', 'cari'),
    ('viewCart', 'tabCart', 'keranjang'),
    ('viewSuggestions', 'tabSuggestions', 'saran'),
    ('viewAnalytics', 'tabAnalytics', 'analitik'),
    ('viewLogs', 'tabLogs', 'catatan'),
    ('viewSettings', 'tabSettings', 'pengaturan'),
]

SKRIP_SISIR = r"""
() => {
  const hasil = {nama: [], label: [], gambar: [], judul: [], dasar: [], total: 0};
  const SASARAN = ['button', 'a[href]', 'input', 'select', 'textarea', '[role="button"]', '[role="tab"]'];
  const terlihat = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const namaDiri = (el) => {
    const kelas = (el.className && String(el.className).trim().split(/\s+/).slice(0, 2).join('.')) || '';
    const teks = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 22);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (kelas ? '.' + kelas : '') + (teks ? ' "' + teks + '"' : '');
  };
  // Nama aksesibel sederhana: aria-label, aria-labelledby, teks di dalam, judul, atau label yang menempel.
  const namaAksesibel = (el) => {
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    const rujuk = (el.getAttribute('aria-labelledby') || '').trim();
    if (rujuk) {
      const teks = rujuk.split(/\s+/).map(id => {
        const n = document.getElementById(id);
        return n ? (n.textContent || '').trim() : '';
      }).join(' ').trim();
      if (teks) return teks;
    }
    const judul = (el.getAttribute('title') || '').trim();
    if (judul) return judul;
    let induk = el.closest('label');
    if (induk && (induk.textContent || '').trim()) return induk.textContent.trim();
    // Label yang menempel lewat atribut for count sebagai nama juga.
    if (el.id) {
      const pasangan = document.querySelector('label[for="' + el.id + '"]');
      if (pasangan && (pasangan.textContent || '').trim()) return pasangan.textContent.trim();
    }
    const teks = (el.textContent || '').trim();
    if (teks) return teks;
    const nilai = (el.value || '').trim();
    if (el.tagName === 'INPUT' && (el.type === 'submit' || el.type === 'button') && nilai) return nilai;
    const icon = el.querySelector('img[alt], svg title');
    if (icon) {
      if (icon.tagName === 'IMG' && (icon.getAttribute('alt') || '').trim()) return icon.getAttribute('alt').trim();
      if (icon.textContent && icon.textContent.trim()) return icon.textContent.trim();
    }
    return '';
  };
  const labelKolom = (el) => {
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return 'aria-label';
    if ((el.getAttribute('aria-labelledby') || '').trim()) return 'aria-labelledby';
    if (el.closest('label')) return 'label';
    const id = el.id;
    if (id && document.querySelector('label[for="' + id + '"]')) return 'label-for';
    return '';
  };
  const daftar = Array.from(document.querySelectorAll(SASARAN.join(','))).filter(el => {
    const tipe = (el.getAttribute('type') || '').toLowerCase();
    if (tipe === 'hidden') return false;
    return terlihat(el);
  });
  hasil.total = daftar.length;
  for (const el of daftar) {
    if (!namaAksesibel(el)) hasil.nama.push({el: namaDiri(el)});
  }
  for (const el of Array.from(document.querySelectorAll('input, select, textarea'))) {
    const tipe = (el.getAttribute('type') || '').toLowerCase();
    if (tipe === 'hidden') continue;
    if (!terlihat(el)) continue;
    if (!labelKolom(el)) hasil.label.push({el: namaDiri(el)});
  }
  for (const im of Array.from(document.querySelectorAll('img'))) {
    const hiasan = im.getAttribute('aria-hidden') === 'true' || im.getAttribute('role') === 'presentation';
    const alt = (im.getAttribute('alt') || '').trim();
    if (alt || hiasan) continue;
    hasil.gambar.push({el: namaDiri(im) + (im.getAttribute('alt') === null ? ' (tanpa alt)' : ' (alt kosong)')});
  }
  let sebelumnya = 0;
  for (const h of Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
    if (!terlihat(h)) continue;
    const tingkat = Number(h.tagName.slice(1));
    if (sebelumnya && tingkat > sebelumnya + 1) {
      hasil.judul.push({el: namaDiri(h), sebab: 'h' + sebelumnya + ' -> h' + tingkat});
    }
    sebelumnya = tingkat;
  }
  const lang = (document.documentElement.getAttribute('lang') || '').trim();
  if (!lang) hasil.dasar.push({el: 'html', sebab: 'lang kosong'});
  for (const el of Array.from(document.querySelectorAll('[tabindex]'))) {
    const nilai = Number(el.getAttribute('tabindex'));
    if (nilai > 0) hasil.dasar.push({el: namaDiri(el), sebab: 'tabindex ' + nilai});
  }
  return hasil;
}
"""


def sisir(semua_tema=True):
    os.makedirs(ARTIFACT, exist_ok=True)
    laporan = {'nama': [], 'label': [], 'gambar': [], 'judul': [], 'dasar': [], 'ringkas': {}}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for tema in (['light', 'dark'] if semua_tema else ['light']):
            page = browser.new_page(viewport={'width': UKURAN[0], 'height': UKURAN[1]},
                                    device_scale_factor=2, is_mobile=True, has_touch=True)
            page.add_init_script("try{localStorage.setItem('stok_hp_v4_theme', %s);}catch(e){}" % json.dumps(tema))
            page.goto(URL, wait_until='load')
            page.wait_for_timeout(400)
            page.evaluate("(t) => { if (typeof setTheme === 'function') setTheme(t); else document.documentElement.dataset.theme = t; }", tema)
            page.wait_for_timeout(250)
            for view, tautan, label in TAB:
                page.evaluate("(v) => switchView(v)", view)
                page.wait_for_timeout(220)
                hasil = page.evaluate(SKRIP_SISIR)
                page.evaluate("() => window.scrollTo(0, 0)")
                for kunci in ('nama', 'label', 'gambar', 'judul', 'dasar'):
                    for baris in hasil[kunci]:
                        baris['tema'] = tema
                        baris['tab'] = label
                        laporan[kunci].append(baris)
                if tema == 'light':
                    laporan['ringkas'].setdefault(label, {})['kontrol'] = hasil['total']
            page.close()
        browser.close()
    return laporan


def main():
    laporan = sisir()
    gagal = 0
    print('=== Nama aksesibel untuk kontrol ===')
    if laporan['nama']:
        for baris in laporan['nama'][:40]:
            print('  TANPA NAMA  [%s/%s] %s' % (baris['tema'], baris['tab'], baris['el']))
        gagal += len(laporan['nama'])
    else:
        print('  OK  semua kontrol punya nama aksesibel.')

    print('=== Label kolom isian ===')
    if laporan['label']:
        for baris in laporan['label'][:40]:
            print('  TANPA LABEL [%s/%s] %s' % (baris['tema'], baris['tab'], baris['el']))
        gagal += len(laporan['label'])
    else:
        print('  OK  semua kolom isian terbaca namanya.')

    print('=== Gambar ===')
    if laporan['gambar']:
        for baris in laporan['gambar'][:30]:
            print('  GAMBAR      [%s/%s] %s' % (baris['tema'], baris['tab'], baris['el']))
        gagal += len(laporan['gambar'])
    else:
        print('  OK  semua gambar punya alternatif teks atau ditandai hiasan.')

    print('=== Urutan judul ===')
    if laporan['judul']:
        for baris in laporan['judul'][:20]:
            print('  LOMPAT      [%s/%s] %s (%s)' % (baris['tema'], baris['tab'], baris['el'], baris['sebab']))
        gagal += len(laporan['judul'])
    else:
        print('  OK  urutan judul tidak melompat.')

    print('=== Atribut dasar ===')
    if laporan['dasar']:
        for baris in laporan['dasar'][:20]:
            print('  PERIKSA     [%s/%s] %s (%s)' % (baris['tema'], baris['tab'], baris['el'], baris['sebab']))
        gagal += len(laporan['dasar'])
    else:
        print('  OK  atribut dasar sudah benar.')

    berkas_json = os.path.join(ARTIFACT, 'laporan-audit-aksesibilitas.json')
    with open(berkas_json, 'w', encoding='utf-8') as fp:
        json.dump(laporan, fp, ensure_ascii=False, indent=2)
    print('Laporan JSON: %s' % berkas_json)
    print('RINGKASAN: %d temuan (nama %d, label %d, gambar %d, judul %d, dasar %d)' % (
        gagal, len(laporan['nama']), len(laporan['label']), len(laporan['gambar']),
        len(laporan['judul']), len(laporan['dasar'])))
    return 1 if gagal else 0


if __name__ == '__main__':
    sys.exit(main())
