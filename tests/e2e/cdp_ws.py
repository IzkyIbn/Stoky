# Klien Chrome DevTools Protocol minimal lewat WebSocket langsung, tanpa pustaka luar.
#
# Alasan berkas ini ada: WebView Android hanya menyediakan endpoint DevTools tingkat
# halaman (webview_devtools_remote_<PID>). Endpoint itu tidak mendukung pengelolaan
# konteks peramban, sehingga Playwright `connect_over_cdp` menolaknya dengan
# "Browser.setDownloadBehavior: Browser context management is not supported".
# Klien ini bicara protokolnya langsung (HTTP upgrade + bingkai WebSocket), jadi
# skenario emulator tidak lagi bergantung pada pustaka pihak ketiga.
#
# Yang dipakai hanya modul bawaan Python: socket, struct, base64, hashlib, json, urllib.
from __future__ import annotations

import base64
import hashlib
import json
import os
import socket
import struct
import subprocess
import time
import urllib.request
from urllib.parse import urlparse

OPCODE_TEKS = 0x1
OPCODE_BINER = 0x2
OPCODE_TUTUP = 0x8
OPCODE_PING = 0x9
OPCODE_PONG = 0xA

KUNCI_TOMBOL = {'Enter': 13, 'Escape': 27, 'Tab': 9, 'Backspace': 8, 'Space': 32}


class GalatCdp(RuntimeError):
    """Kesalahan saat berbicara dengan jembatan DevTools."""


def uraian_elemen(teks):
    return teks or 'tidak diketahui'


class GalatSambungan(GalatCdp):
    """Jalur transport ke jembatan DevTools bermasalah (putus/putus di tengah), bukan galat aplikasi.

    Emulator kadang menutup soket DevTools begitu saja di tengah skenario panjang. Itu bukan
    tanda aplikasinya salah, jadi kelas ini dipisahkan supaya klien boleh menyambung ulang dan
    melanjutkan pemeriksaan, sementara error sungguhan dari aplikasi tetap dilaporkan apa adanya.
    """


class KlienCdp:
    """Sambungan CDP sederhana: pilih target WebView, lalu tukar pesan JSON."""

    def __init__(self, alamat_cdp: str = 'http://127.0.0.1:9222', waktu_tunggu: float = 30.0):
        self.alamat = alamat_cdp.rstrip('/')
        self.waktu_tunggu = waktu_tunggu
        self._nomor = 0
        self._sisa = b''
        self.peristiwa: list[dict] = []
        self.soket: socket.socket | None = None
        self.info_target: dict = {}
        # Jembatan DevTools di emulator bisa menutup soket sendiri; sambungan dibangun ulang
        # beberapa kali, lalu kejadiannya dihitung supaya tetap terlihat di ringkasan bukti.
        self.sambungan_ulang_maks = 3
        self.sambungan_dibangun_ulang = 0
        self.target_berubah_sesudah_sambung_ulang = ''
        # Kalau aplikasi dijalankan ulang, PID (dan nama soket `webview_devtools_remote_<PID>`)
        # ikut berubah sehingga `adb forward` lama menunjuk soket yang sudah tidak ada. Perintah
        # di STOKY_CDP_REFRESH disiapkan pemanggil (mis. scripts/emulator-bridge.sh
        # --hanya-jembatan) dan dijalankan sekali sebelum tiap percobaan sambung ulang; klien ini
        # sendiri tetap tidak tahu-menahu soal adb.
        self.perintah_segar = os.environ.get('STOKY_CDP_REFRESH', '').strip()
        self.penyegaran_jembatan = 0

        target = self._pilih_target()
        self.info_target = target
        self.soket = self._sambung(target['webSocketDebuggerUrl'])
        self.panggil('Page.enable')
        self.panggil('Runtime.enable')

    # ------------------------------------------------------------ sambung ulang
    def sambung_ulang(self) -> None:
        """Bangun sambungan baru ke target WebView yang sama sesudah soket DevTools putus.

        Domain Page/Runtime dinyalakan ulang seperti saat pertama tersambung supaya peristiwa
        (mis. dialog bawaan peramban) tetap tertangkap. Jumlah sambungan ulang dicatat, dan
        kalau target yang dipilih ternyata sudah berganti URL, penggantinya juga dicatat.
        """
        if self.soket is not None:
            try:
                self.soket.close()
            except OSError:
                pass
        self.soket = None
        self._sisa = b''
        if self.perintah_segar:
            self.segarkan_jembatan()
        # Target WebView bisa hilang sesaat (mis. jembatan DevTools baru bangun); dicoba lagi.
        target = None
        for percobaan in range(1, self.sambungan_ulang_maks + 2):
            try:
                target = self._pilih_target()
                break
            except GalatCdp as exc:
                if percobaan > self.sambungan_ulang_maks:
                    raise GalatSambungan(
                        f'target WebView tidak bisa dipilih sesudah {percobaan} percobaan ({exc})'
                    ) from exc
                time.sleep(1.0)
        url_lama = self.info_target.get('url', '')
        url_baru = target.get('url', '')
        if url_lama and url_baru and url_baru != url_lama:
            self.target_berubah_sesudah_sambung_ulang = f'{url_lama} -> {url_baru}'
        self.info_target = target
        self.soket = self._sambung(target['webSocketDebuggerUrl'])
        self.sambungan_dibangun_ulang += 1
        self.panggil('Page.enable')
        self.panggil('Runtime.enable')

    def segarkan_jembatan(self) -> bool:
        """Jalankan perintah penyegar jembatan (STOKY_CDP_REFRESH) sebelum menyambung ulang.

        Hanya perintah yang disiapkan pemanggil yang dijalankan; kalau tidak ada, fungsi ini tidak
        melakukan apa-apa. Hasilnya dicatat ke keluaran supaya kejadian ini tetap terlihat di log
        CI, dan jumlahnya dihitung untuk ringkasan bukti.
        """
        try:
            hasil = subprocess.run(self.perintah_segar, shell=True, capture_output=True,
                                   text=True, timeout=180)
        except (OSError, subprocess.SubprocessError) as exc:
            print(f'CATATAN penyegar jembatan DevTools tidak bisa dijalankan ({exc})')
            return False
        self.penyegaran_jembatan += 1
        baris = [b for b in (hasil.stdout or '').strip().splitlines() if b.strip()]
        print('CATATAN jembatan DevTools disegarkan '
              f'(kode {hasil.returncode}): {baris[-1] if baris else "tanpa keluaran"}')
        return hasil.returncode == 0

    # ------------------------------------------------------------ pemilihan target
    def _json(self, jalur: str):
        with urllib.request.urlopen(self.alamat + jalur, timeout=self.waktu_tunggu) as jawab:
            return json.loads(jawab.read().decode('utf-8'))

    def _pilih_target(self) -> dict:
        try:
            daftar = self._json('/json/list')
        except Exception as exc:  # noqa: BLE001 - jembatan belum siap, alasannya dilaporkan
            raise GalatCdp(f'jembatan DevTools tidak bisa dibaca di {self.alamat}: {exc}') from exc
        halaman = [t for t in daftar if (t.get('url') or '').endswith('index.html')]
        if not halaman:
            halaman = [t for t in daftar if t.get('type') == 'page']
        if not halaman:
            raise GalatCdp('tidak ada target WebView aplikasi: ' + json.dumps([t.get('url') for t in daftar])[:200])
        target = halaman[0]
        if not target.get('webSocketDebuggerUrl'):
            raise GalatCdp('target WebView tanpa webSocketDebuggerUrl')
        # Endpoint di perangkat sering melaporkan localhost tanpa porta; sambungan yang benar
        # adalah inang:porta yang kita pakai lewat adb forward, jadi alamatnya diseragamkan.
        asal = urlparse(self.alamat)
        tujuan = urlparse(target['webSocketDebuggerUrl'])
        if asal.hostname and (tujuan.hostname != asal.hostname or tujuan.port != (asal.port or 80)):
            jalur = tujuan.path or '/'
            porta = f":{asal.port}" if asal.port else ''
            target['webSocketDebuggerUrl'] = f'ws://{asal.hostname}{porta}{jalur}'
        return target

    # ------------------------------------------------------------ lapisan WebSocket
    def _sambung(self, url_ws: str) -> socket.socket:
        bagian = urlparse(url_ws)
        inang, porta = bagian.hostname, bagian.port or 80
        jalur = bagian.path + (f'?{bagian.query}' if bagian.query else '')
        soket = socket.create_connection((inang, porta), timeout=self.waktu_tunggu)
        soket.settimeout(self.waktu_tunggu)
        kunci = base64.b64encode(os.urandom(16)).decode('ascii')
        permintaan = (
            f'GET {jalur} HTTP/1.1\r\n'
            f'Host: {inang}:{porta}\r\n'
            'Upgrade: websocket\r\n'
            'Connection: Upgrade\r\n'
            f'Sec-WebSocket-Key: {kunci}\r\n'
            'Sec-WebSocket-Version: 13\r\n'
            '\r\n'
        )
        soket.sendall(permintaan.encode('ascii'))
        kepala = b''
        while b'\r\n\r\n' not in kepala:
            potong = soket.recv(4096)
            if not potong:
                raise GalatSambungan('sambungan ditutup saat jabat tangan WebSocket')
            kepala += potong
        baris_pertama, _, lebihan = kepala.partition(b'\r\n\r\n')
        status = baris_pertama.split(b'\r\n')[0].decode('latin-1', 'replace')
        if ' 101 ' not in status:
            raise GalatSambungan(f'jabat tangan WebSocket gagal: {status}')
        harapan = base64.b64encode(hashlib.sha1((kunci + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
        if f'sec-websocket-accept: {harapan}'.lower() not in baris_pertama.decode('latin-1', 'replace').lower():
            raise GalatSambungan('jawaban jabat tangan tidak memuat Sec-WebSocket-Accept yang cocok')
        self._sisa = lebihan
        return soket

    def _tulis(self, data: bytes, opcode: int = OPCODE_TEKS) -> None:
        panjang = len(data)
        kepala = bytearray([0x80 | opcode])
        if panjang < 126:
            kepala.append(0x80 | panjang)
        elif panjang < 65536:
            kepala.append(0x80 | 126)
            kepala += struct.pack('>H', panjang)
        else:
            kepala.append(0x80 | 127)
            kepala += struct.pack('>Q', panjang)
        topeng = os.urandom(4)
        kepala += topeng
        terbalut = bytes(b ^ topeng[i % 4] for i, b in enumerate(data))
        if self.soket is None:
            raise GalatSambungan('soket DevTools belum tersambung')
        self.soket.sendall(bytes(kepala) + terbalut)

    def _baca(self, jumlah: int, batas: float) -> bytes:
        while len(self._sisa) < jumlah:
            sisa_waktu = batas - time.time()
            if sisa_waktu <= 0:
                raise GalatSambungan('waktu tunggu habis saat membaca bingkai WebSocket')
            if self.soket is None:
                raise GalatSambungan('soket DevTools belum tersambung')
            self.soket.settimeout(min(sisa_waktu, 5.0))
            try:
                potong = self.soket.recv(65536)
            except socket.timeout:
                continue
            if not potong:
                raise GalatSambungan('sambungan WebSocket ditutup di tengah bingkai')
            self._sisa += potong
        data, self._sisa = self._sisa[:jumlah], self._sisa[jumlah:]
        return data

    def _pesan(self, batas: float) -> str:
        isi = b''
        opcode_awal = None
        while True:
            b1, b2 = self._baca(2, batas)
            akhir, opcode = b1 & 0x80, b1 & 0x0F
            bertopeng, panjang = b2 & 0x80, b2 & 0x7F
            if panjang == 126:
                panjang = struct.unpack('>H', self._baca(2, batas))[0]
            elif panjang == 127:
                panjang = struct.unpack('>Q', self._baca(8, batas))[0]
            kunci = self._baca(4, batas) if bertopeng else b''
            muatan = self._baca(panjang, batas) if panjang else b''
            if bertopeng:
                muatan = bytes(b ^ kunci[i % 4] for i, b in enumerate(muatan))
            if opcode == OPCODE_TUTUP:
                raise GalatSambungan('server menutup sambungan WebSocket')
            if opcode == OPCODE_PING:
                self._tulis(muatan, OPCODE_PONG)
                continue
            if opcode == OPCODE_PONG:
                continue
            if opcode != 0x0:
                opcode_awal = opcode
            isi += muatan
            if akhir:
                break
        if opcode_awal == OPCODE_BINER:
            return ''
        return isi.decode('utf-8')

    # ------------------------------------------------------------ lapisan protokol CDP
    def panggil(self, metode: str, parameter: dict | None = None, tunggu: bool = True, batas: float | None = None) -> dict:
        # Galat transport (soket putus) dicoba ulang sesudah menyambung kembali; galat dari
        # aplikasi/CDP sendiri tidak dicoba ulang supaya regresi tetap terbaca sebagai gagal.
        percobaan = 0
        while True:
            self._nomor += 1
            nomor = self._nomor
            try:
                self._tulis(json.dumps({'id': nomor, 'method': metode, 'params': parameter or {}}).encode('utf-8'))
                if not tunggu:
                    return {}
                tenggat = time.time() + (batas if batas is not None else self.waktu_tunggu)
                while True:
                    pesan = json.loads(self._pesan(tenggat))
                    if 'id' in pesan:
                        if pesan['id'] != nomor:
                            continue
                        if 'error' in pesan:
                            raise GalatCdp(f"{metode}: {pesan['error'].get('message', 'galat tanpa pesan')}")
                        return pesan.get('result', {})
                    self._tangani_peristiwa(pesan)
            except (GalatSambungan, OSError) as exc:
                percobaan += 1
                if percobaan > self.sambungan_ulang_maks:
                    raise GalatSambungan(
                        f'{metode}: sambungan DevTools gagal terus sesudah {percobaan} percobaan ({exc})'
                    ) from exc
                time.sleep(0.7)
                self.sambung_ulang()

    def _tangani_peristiwa(self, pesan: dict) -> None:
        # Dialog bawaan peramban (mis. confirm) membekukan halaman; jawab tanpa menunggu
        # balasan supaya panggilan yang sedang berjalan tidak ikut tersangkut.
        if pesan.get('method') == 'Page.javascriptDialogOpening':
            try:
                self.panggil('Page.handleJavaScriptDialog', {'accept': True}, tunggu=False)
            except GalatCdp:
                pass
        self.peristiwa.append(pesan)

    # ------------------------------------------------------------ pembantu untuk skenario
    def tunggu(self, milidetik: int) -> None:
        time.sleep(milidetik / 1000.0)

    def nilai(self, ekspresi: str, batas: float | None = None):
        hasil = self.panggil(
            'Runtime.evaluate',
            {'expression': ekspresi, 'returnByValue': True, 'awaitPromise': True},
            batas=batas,
        )
        if hasil.get('exceptionDetails'):
            rinci = hasil['exceptionDetails']
            pesan = (rinci.get('exception') or {}).get('description') or rinci.get('text') or json.dumps(rinci)
            raise GalatCdp(f'kesalahan JS di WebView: {pesan}')
        return (hasil.get('result') or {}).get('value')

    def tengah_elemen(self, pemilih: str):
        return self.nilai(
            '(() => {'
            f'  const el = document.querySelector({json.dumps(pemilih)});'
            '  if (!el) return null;'
            "  el.scrollIntoView({block: 'center'});"
            '  const r = el.getBoundingClientRect();'
            '  return {x: r.left + r.width / 2, y: r.top + r.height / 2};'
            '})()'
        )

    def tunggu_tenang(self, pemilih: str, sampel: int = 4, jeda: int = 90) -> list:
        """Tunggu sampai posisi elemen berhenti bergerak, lalu kembalikan ukurannya.

        Di emulator, menutupnya papan tuts membuat modal bergeser selama beberapa ratus
        milidetik. Koordinat yang diukur di tengah geseran itu sudah basi saat jari mendarat,
        sehingga ketukan mendarat di elemen lain.
        """
        js = (
            '(() => {'
            f'  const el = document.querySelector({json.dumps(pemilih)});'
            '  if (!el) return null;'
            '  const b = el.getBoundingClientRect();'
            '  return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];'
            '})()'
        )
        sebelumnya = None
        tetap = 0
        for _ in range(max(1, sampel) * 3):
            ukuran = self.nilai(js)
            if ukuran and ukuran == sebelumnya:
                tetap += 1
                if tetap >= max(1, sampel) - 1:
                    return ukuran
            else:
                tetap = 0
            sebelumnya = ukuran
            self.tunggu(jeda)
        return sebelumnya

    def klik_titik(self, x: float, y: float, periksa: bool = True) -> None:
        self.panggil('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'none'})
        self.panggil('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'buttons': 1, 'clickCount': 1})
        self.panggil('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'buttons': 0, 'clickCount': 1})
        if periksa:
            self.tunggu(120)

    def klik(self, pemilih: str, periksa: bool = True, cek=None, ulang: int = 2) -> None:
        """Ketuk elemen setelah memastikan titiknya benar-benar mengenai elemen itu.

        Di emulator, perpindahan tab dan daftar saran yang sedang terbuka bisa menggeser letak
        tombol beberapa puluh milidetik setelah diukur. Ketukan yang dikirim ke koordinat basi akan
        mendarat di tempat lain dan tampak seperti "tidak ada reaksi", padahal aplikasinya sehat.
        Karena itu titik diukur ulang sampai elemen benar-benar berada di paling atas di titik itu.
        """
        js = (
            '(() => {'
            '  const uraian = (n) => !n ? "tidak ada" : ((n.id ? "#" + n.id : "") + (n.tagName ? n.tagName.toLowerCase() : "") '
            '    + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\\s+/).slice(0, 3).join(".") : ""));'
            '  const cariTitikTampak = (el) => {'
            '    const r = el.getBoundingClientRect();'
            '    for (let py = 0.1; py <= 0.91; py += 0.2) {'
            '      for (let px = 0.1; px <= 0.91; px += 0.2) {'
            '        const x = r.left + r.width * px, y = r.top + r.height * py;'
            '        const atas = document.elementFromPoint(x, y);'
            '        if (atas && (atas === el || el.contains(atas) || atas.contains(el))) '
            '          return {x: Math.round(x), y: Math.round(y), xr: px.toFixed(1), yr: py.toFixed(1)};'
            '      }'
            '    }'
            '    return null;'
            '  };'
            f'  const el = document.querySelector({json.dumps(pemilih)});'
            "  if (!el) return {galat: 'tidak ada di halaman'};"
            "  const tagTarget = el.tagName || '';"
            "  const tagAktif = document.activeElement && document.activeElement.tagName || '';"
            "  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(tagTarget) && /^(INPUT|TEXTAREA|SELECT)$/.test(tagAktif)) document.activeElement.blur();"
            "  el.scrollIntoView({block: 'center', inline: 'nearest'});"
            '  const r = el.getBoundingClientRect();'
            '  if (!r.width || !r.height) return {galat: "ukurannya nol (mungkin masih tersembunyi)"};'
            '  const x = r.left + r.width / 2, y = r.top + r.height / 2;'
            '  const atas = document.elementFromPoint(x, y);'
            "  if (!atas) return {galat: 'titiknya di luar layar'};"
            '  const mengenai = atas === el || el.contains(atas) || atas.contains(el);'
            '  const titikTampak = mengenai ? null : cariTitikTampak(el);'
            '  return {x, y, mengenai, penabrak: mengenai ? null : uraian(atas), titikTampak: titikTampak};'
            '})()'
        )
        penabrak = ''
        titik_tampak_terakhir = None
        for kesempatan in range(max(1, ulang + 1)):
            # Tata letak ditunggu tenang lebih dulu: sesudah papan tuts menutup, modal masih
            # bergeser beberapa ratus milidetik dan koordinat hasil ukur cepat jadi basi.
            self.tunggu_tenang(pemilih)
            for percobaan in range(6):
                titik = self.nilai(js)
                if not titik or titik.get('galat'):
                    raise GalatCdp(f'elemen {pemilih} belum bisa diklik: {(titik or {}).get("galat") or "tidak ada di halaman"}')
                if titik['mengenai']:
                    self.klik_titik(titik['x'], titik['y'], periksa)
                    break
                penabrak = titik.get('penabrak') or penabrak
                titik_tampak_terakhir = titik.get('titikTampak') or titik_tampak_terakhir
                self.tunggu(150)
            else:
                continue
            if cek is None:
                return
            self.tunggu(400)
            if self.nilai(cek):
                return
            if kesempatan < ulang:
                print(f'CATATAN ketukan pada {pemilih} belum berefek, titik diukur ulang lalu diketuk lagi',
                      flush=True)
                periksa = True
        raise GalatCdp(
            f'elemen {pemilih} selalu tertutup elemen lain di titik tengahnya '
            f'(penabrak terakhir: {uraian_elemen(penabrak)}; bagian elemen ini yang masih terlihat: '
            f'{titik_tampak_terakhir or "tidak ada"}); ketukan dibatalkan'
        )

    def isi(self, pemilih: str, teks: str) -> None:
        self.nilai(
            '(() => {'
            f'  const el = document.querySelector({json.dumps(pemilih)});'
            f"  if (!el) throw new Error('elemen {pemilih} tidak ada');"
            '  el.focus();'
            f'  el.value = {json.dumps(teks)};'
            "  el.dispatchEvent(new Event('input', {bubbles: true}));"
            '  return el.value;'
            '})()'
        )

    def pasang_jejak_ketuk(self) -> None:
        """Catat tujuan tiap peristiwa ketukan di halaman.

        Dipakai sebagai bukti kalau sebuah ketukan "tertelan": di emulator, ketukan bisa mendarat
        di elemen lain karena tata letak bergeser tepat setelah jari menekan (papan tuts menutup,
        daftar digambar ulang). Jejak ini menunjukkan ke mana tiap peristiwa pergi.
        """
        self.nilai(
            '(() => {'
            '  if (window.__jejakKetuk) return "sudah";'
            '  window.__jejakKetuk = [];'
            '  const uraian = (n) => !n ? "tidak ada" : ((n.id ? "#" + n.id : "") + (n.tagName ? n.tagName.toLowerCase() : "")'
            '    + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\\s+/).slice(0, 3).join(".") : ""));'
            "  ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend'].forEach((jenis) => {"
            "    document.addEventListener(jenis, (e) => { window.__jejakKetuk.push(jenis + ' -> ' + uraian(e.target));"
            "      if (window.__jejakKetuk.length > 80) window.__jejakKetuk.shift(); }, true);"
            '  });'
            "  return 'siap';"
            '})()'
        )

    def jejak_ketuk(self, jumlah: int = 10) -> list[str]:
        """Potongan terakhir dari jejak ketukan (lihat pasang_jejak_ketuk)."""
        return self.nilai(f'(window.__jejakKetuk || []).slice(-{int(jumlah)})') or []

    def tekan(self, pemilih: str, tombol: str = 'Enter') -> None:
        self.nilai(f"document.querySelector({json.dumps(pemilih)}).focus()")
        kode = KUNCI_TOMBOL.get(tombol, 13)
        dasar = {'key': tombol, 'code': tombol, 'windowsVirtualKeyCode': kode, 'nativeVirtualKeyCode': kode, 'modifiers': 0}
        self.panggil('Input.dispatchKeyEvent', {**dasar, 'type': 'rawKeyDown'})
        if tombol == 'Enter':
            self.panggil('Input.dispatchKeyEvent', {**dasar, 'type': 'char', 'text': '\r', 'unmodifiedText': '\r'})
        self.panggil('Input.dispatchKeyEvent', {**dasar, 'type': 'keyUp'})

    def galat_js(self) -> list[str]:
        keluar = []
        for pesan in self.peristiwa:
            if pesan.get('method') == 'Runtime.exceptionThrown':
                rinci = (pesan.get('params') or {}).get('exceptionDetails') or {}
                keluar.append(((rinci.get('exception') or {}).get('description') or rinci.get('text') or 'galat tanpa keterangan')[:300])
        return keluar

    def tangkapan_layar(self, jalur) -> None:
        hasil = self.panggil('Page.captureScreenshot', {'format': 'png'}, batas=60)
        data = hasil.get('data')
        if not data:
            raise GalatCdp('tangkapan layar kosong')
        with open(jalur, 'wb') as berkas:
            berkas.write(base64.b64decode(data))

    def tutup(self) -> None:
        if self.soket is not None:
            try:
                self._tulis(b'', OPCODE_TUTUP)
            except OSError:
                pass
            self.soket.close()
            self.soket = None
