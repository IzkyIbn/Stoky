# Audit tampilan Stoky: kenyamanan sentuh, kontras teks, tanda fokus, dan elemen yang menghalangi ketukan.
#
# Skrip ini mengukur keadaan nyata di peramban (bukan menebak dari CSS) pada dua tema:
#   1. sasaran sentuh  : tinggi elemen interaktif harus >= 44 px, dan tombol berikon harus >= 44 x 44 px,
#   2. kontras teks    : setiap elemen berteks dibandingkan dengan latar efektifnya (ambang WCAG AA:
#                        4.5:1 untuk teks normal, 3:1 untuk teks besar),
#   3. tanda fokus     : setelah menekan Tab, elemen yang fokus harus punya garis fokus yang terlihat,
#   4. penghalang ketukan: titik tengah elemen interaktif harus benar-benar menerima ketukan
#                        (elementFromPoint tidak tertutup elemen lain).
#
# Tangkapan layar tiap tab disimpan sebagai bukti sebelum/sesudah.
#
# Jalankan dari akar repo:
#   python3 -m http.server 8799 --directory www &
#   python3 tests/e2e/audit_tampilan.py
import json
import os
import sys

from playwright.sync_api import sync_playwright

URL = os.environ.get('STOKY_WEB', 'http://127.0.0.1:8799/index.html')
UKURAN = (393, 851)
ARTIFACT = os.environ.get('STOKY_AUDIT_DIR', 'artifacts/audit-tampilan')
MIN_SENTUH = 44.0

# Tab yang disisir: id view, nama tombol navigasi, dan label berkas tangkapan layar.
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

# Elemen yang memang bukan sasaran jari (input berkas tersembunyi, teks bantuan, penanda status).
LEWATI = ('restoreJsonInput', 'logoFileInput', 'receiptPhotosInput', 'backupJsonInput')

SKRIP_SISIR = r"""
() => {
  const hasil = {sentuh: [], kontras: [], tertutup: [], total: 0, tema: document.documentElement.dataset.theme || 'light'};
  const tampak = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const namaDiri = (el) => {
    const cls = (el.className && String(el.className).trim().split(/\s+/).slice(0, 2).join('.')) || '';
    const teks = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '') + (teks ? ' "' + teks + '"' : ''));
  };
  const latarEfektif = (el) => {
    let n = el;
    while (n && n.nodeType === 1) {
      const s = getComputedStyle(n);
      const b = s.backgroundColor || '';
      const m = b.match(/rgba?\(([^)]+)\)/);
      if (m) {
        const p = m[1].split(',').map(v => parseFloat(v));
        const alfa = p.length > 3 ? p[3] : 1;
        if (alfa > 0.85) return 'rgb(' + p[0] + ',' + p[1] + ',' + p[2] + ')';
      }
      const g = s.backgroundImage || '';
      const gm = g.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)/);
      if (gm && (gm[4] === undefined || parseFloat(gm[4]) > 0.85)) return 'rgb(' + gm[1] + ',' + gm[2] + ',' + gm[3] + ')';
      n = n.parentElement;
    }
    return 'rgb(255,255,255)';
  };
  const kanvas = document.createElement('canvas');
  kanvas.width = 1; kanvas.height = 1;
  const konteks = kanvas.getContext('2d', {willReadFrequently: true});
  const keRgb = (warna) => {
    konteks.clearRect(0, 0, 1, 1);
    konteks.fillStyle = 'rgb(255,255,255)';
    konteks.fillRect(0, 0, 1, 1);
    konteks.fillStyle = warna;
    konteks.fillRect(0, 0, 1, 1);
    const d = konteks.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  const rasio = (a, b) => {
    const lin = (c) => { c = c / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = (w) => 0.2126 * lin(w[0]) + 0.7152 * lin(w[1]) + 0.0722 * lin(w[2]);
    const la = L(a), lb = L(b);
    const terang = Math.max(la, lb), gelap = Math.min(la, lb);
    return (terang + 0.05) / (gelap + 0.05);
  };

  const interaktif = Array.from(document.querySelectorAll(
    'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="checkbox"], [tabindex]:not([tabindex="-1"])'));
  const kotak = [];
  for (const el of interaktif) {
    if (el.closest('.sr-only') || el.classList.contains('sr-only')) continue;
    if (LEWATI_SEMENTARA.includes(el.id)) continue;
    if (!tampak(el)) continue;
    kotak.push(el);
  }
  hasil.total = kotak.length;
  for (const el of kotak) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const ikon = /(^|\s)(btn-ico|ico-btn|step-btn|clear-btn|m-tab|theme-check)(\s|$)/.test(String(el.className));
    const kecil = [];
    if (r.height < MIN_SENTUH - 0.5) kecil.push('tinggi ' + r.height.toFixed(1));
    if (ikon && r.width < MIN_SENTUH - 0.5) kecil.push('lebar ' + r.width.toFixed(1));
    if (kecil.length) {
      hasil.sentuh.push({el: namaDiri(el), ukuran: r.width.toFixed(1) + 'x' + r.height.toFixed(1), sebab: kecil.join(', ')});
    }
    // Penghalang ketukan hanya dinilai kalau titik tengah elemen benar-benar terlihat di layar,
    // supaya elemen di luar pandangan tidak salah dianggap tertutup elemen lain.
    el.scrollIntoView({block: 'center', inline: 'nearest'});
    const r2 = el.getBoundingClientRect();
    const cx = r2.left + r2.width / 2;
    const cy = r2.top + r2.height / 2;
    const terlihat = cx >= 0 && cy >= 0 && cx <= window.innerWidth && cy <= window.innerHeight
      && r2.top >= -1 && r2.bottom <= window.innerHeight + 1;
    if (!terlihat) { hasil.luarLayar = (hasil.luarLayar || 0) + 1; continue; }
    const atas = document.elementFromPoint(cx, cy);
    if (atas && atas !== el && !el.contains(atas) && !atas.contains(el)) {
      hasil.tertutup.push({el: namaDiri(el), penghalang: namaDiri(atas)});
    }
  }

  // Kontras: periksa elemen yang punya teks langsung (bukan wadah besar berisi banyak anak).
  const semua = Array.from(document.querySelectorAll('body *'));
  for (const el of semua) {
    if (el.closest('.sr-only')) continue;
    const teksSendiri = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    if (!teksSendiri) continue;
    if (!tampak(el)) continue;
    const s = getComputedStyle(el);
    const warna = s.color;
    const ukuran = parseFloat(s.fontSize);
    const bobot = parseInt(s.fontWeight, 10) || 400;
    const besar = ukuran >= 24 || (ukuran >= 18.66 && bobot >= 700);
    const latar = latarEfektif(el);
    const r = rasio(keRgb(warna), keRgb(latar));
    const ambang = besar ? 3.0 : 4.5;
    if (r < ambang - 0.01) {
      hasil.kontras.push({el: namaDiri(el), warna: warna, latar: latar, rasio: Number(r.toFixed(2)), ambang: ambang, ukuran: ukuran, teks: teksSendiri.slice(0, 40)});
    }
  }
  return hasil;
}
"""

SKRIP_FOKUS = r"""
() => {
  const hasil = [];
  const kandidat = Array.from(document.querySelectorAll('button:not([disabled]), input:not([type="hidden"]), select, a[href]'))
    .filter(el => el.getBoundingClientRect().height > 0.5 && getComputedStyle(el).display !== 'none');
  const contoh = kandidat.slice(0, 14);
  for (const el of contoh) {
    el.focus();
    const s = getComputedStyle(el);
    const garis = s.outlineStyle !== 'none' ? parseFloat(s.outlineWidth) : 0;
    const bayang = s.boxShadow && s.boxShadow !== 'none' ? 1 : 0;
    const punyaTanda = garis > 0 || (bayang && /rgb/.test(s.boxShadow));
    const cls = (el.className && String(el.className).trim().split(/\s+/).slice(0, 2).join('.')) || '';
    hasil.push({el: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : ''),
                 outline: s.outlineStyle + ' ' + s.outlineWidth,
                 bayangan: s.boxShadow === 'none' ? '' : s.boxShadow.slice(0, 40),
                 terlihat: !!punyaTanda});
  }
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  return hasil;
}
"""


def sisir(semua_tema=True):
    os.makedirs(ARTIFACT, exist_ok=True)
    laporan = {'sentuh': [], 'kontras': [], 'tertutup': [], 'fokus': [], 'tangkapan': [], 'ringkas': {}}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for tema in (['light', 'dark'] if semua_tema else ['light']):
            page = browser.new_page(viewport={'width': UKURAN[0], 'height': UKURAN[1]},
                                    device_scale_factor=2, is_mobile=True, has_touch=True)
            page.add_init_script("window.LEWATI_SEMENTARA = %s;" % json.dumps(list(LEWATI))
                                 + " try{localStorage.setItem('stok_hp_v4_theme', %s);}catch(e){}" % json.dumps(tema))
            page.goto(URL, wait_until='load')
            page.evaluate("(o) => { window.MIN_SENTUH = o.minSentuh; window.LEWATI_SEMENTARA = o.lewa; }",
                          {'minSentuh': MIN_SENTUH, 'lewa': list(LEWATI)})
            page.wait_for_timeout(400)
            page.evaluate("(t) => { if (typeof setTheme === 'function') setTheme(t); else document.documentElement.dataset.theme = t; }", tema)
            page.wait_for_timeout(250)
            for view, tautan, label in TAB:
                page.evaluate("(v) => switchView(v)", view)
                page.wait_for_timeout(220)
                hasil = page.evaluate(SKRIP_SISIR)
                page.evaluate("() => window.scrollTo(0, 0)")
                for baris in hasil['sentuh']:
                    baris['tema'] = tema
                    baris['tab'] = label
                    laporan['sentuh'].append(baris)
                for baris in hasil['kontras']:
                    baris['tema'] = tema
                    baris['tab'] = label
                    laporan['kontras'].append(baris)
                for baris in hasil['tertutup']:
                    baris['tema'] = tema
                    baris['tab'] = label
                    laporan['tertutup'].append(baris)
                if tema == 'light':
                    laporan['ringkas'].setdefault(label, {})['interaktif'] = hasil['total']
                berkas = os.path.join(ARTIFACT, '%s-%s.jpg' % (label, tema))
                page.screenshot(path=berkas, quality=72, type='jpeg')
                laporan['tangkapan'].append(berkas)
            fokus = page.evaluate(SKRIP_FOKUS)
            for baris in fokus:
                baris['tema'] = tema
                laporan['fokus'].append(baris)
            page.close()
        browser.close()
    return laporan


def main():
    laporan = sisir()
    gagal = 0
    print('=== Kenyamanan sentuh (minimal %d px) ===' % MIN_SENTUH)
    if laporan['sentuh']:
        for baris in laporan['sentuh'][:40]:
            print('  KURANG  [%s/%s] %s -> %s (%s)' % (baris['tema'], baris['tab'], baris['el'], baris['ukuran'], baris['sebab']))
        gagal += len(laporan['sentuh'])
    else:
        print('  OK  semua elemen interaktif memenuhi sasaran sentuh.')

    print('=== Kontras teks (WCAG AA) ===')
    if laporan['kontras']:
        for baris in laporan['kontras'][:40]:
            print('  GAGAL   [%s/%s] %s -> %.2f:1 (perlu %.1f) teks "%s"' % (baris['tema'], baris['tab'], baris['el'], baris['rasio'], baris['ambang'], baris['teks']))
        gagal += len(laporan['kontras'])
    else:
        print('  OK  semua teks memenuhi ambang kontras.')

    print('=== Penghalang ketukan ===')
    if laporan['tertutup']:
        for baris in laporan['tertutup'][:25]:
            print('  TERTUTUP [%s/%s] %s dihalangi %s' % (baris['tema'], baris['tab'], baris['el'], baris['penghalang']))
        gagal += len(laporan['tertutup'])
    else:
        print('  OK  tidak ada elemen interaktif yang tertutup elemen lain.')

    print('=== Tanda fokus terlihat ===')
    tanpa = [b for b in laporan['fokus'] if not b['terlihat']]
    if tanpa:
        for baris in tanpa[:20]:
            print('  TANPA   %s -> outline %s' % (baris['el'], baris['outline']))
        gagal += len(tanpa)
    else:
        print('  OK  semua contoh fokus punya tanda yang terlihat.')

    berkas_json = os.path.join(ARTIFACT, 'laporan-audit-tampilan.json')
    with open(berkas_json, 'w', encoding='utf-8') as fp:
        json.dump(laporan, fp, ensure_ascii=False, indent=2)
    print('Laporan JSON: %s' % berkas_json)
    print('Tangkapan layar: %d berkas di %s' % (len(laporan['tangkapan']), ARTIFACT))
    print('RINGKASAN: %d temuan (sentuh %d, kontras %d, penghalang %d, fokus %d)' % (
        gagal, len(laporan['sentuh']), len(laporan['kontras']), len(laporan['tertutup']), len(tanpa)))
    return 1 if gagal else 0


if __name__ == '__main__':
    sys.exit(main())
