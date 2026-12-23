// Pengaturan tampilan v3 "Kaca & warna" (issue #35).
//
// Cara kerja:
//  - Tingkat kaca (tinggi/sedang/ringan/mati) hanya menulis data-kaca di elemen <html>.
//    Nilai kacanya dihitung oleh css/neo-v3.css dari token tema yang sudah ada, jadi tema terang
//    dan gelap ikut menyesuaikan tanpa nilai terpisah.
//  - Warna preset (biru/teal/ungu/hijau) juga hanya menulis data-warna; tokennya ada di
//    css/neo-v3.css. Warna "manual" butuh perhitungan, karena itu tokennya ditulis dari sini ke
//    satu elemen <style id="papanWarnaManual">.
//  - Fungsi warna di bawah ini murni (tanpa DOM) supaya bisa diuji langsung tanpa peramban.
//    Aturannya: aksen harus tetap terbaca di atas permukaan tema (terang: >= 5.2:1, gelap: >= 5.2:1),
//    aksen kuat (dipakai sebagai warna teks di atas latar aksen lembut) >= 4.5:1 dengan latarnya,
//    dan setiap titik gradasi tombol utama >= 4.6:1 dengan warna teks tombolnya.

      const V3_KACA = ['tinggi', 'sedang', 'ringan', 'mati'];
      const V3_WARNA_PRESET = ['emas', 'biru', 'teal', 'ungu', 'hijau'];
      const V3_WARNA = ['emas', 'biru', 'teal', 'ungu', 'hijau', 'manual'];
      const V3_WARNA_MANUAL_AWAL = '#3557d8';
      const V3_PERMUKAAN = { terang: '#ffffff', gelap: '#101d2d' };
      const V3_ARAH_AMAN = { terang: '#000000', gelap: '#ffffff' };
      const V3_TEKS_TOMBOL = { terang: '#ffffff', gelap: '#08111e' };

      // ---------- Hitungan warna (murni) ----------
      const v3Kanal = (c) => { const n = c / 255; return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); };
      const v3HeksKeRgb = (heks) => {
        const s = String(heks).replace('#', '');
        return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
      };
      const v3RgbKeHeks = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
      const v3Luminansi = (heks) => {
        const [r, g, b] = v3HeksKeRgb(heks);
        return 0.2126 * v3Kanal(r) + 0.7152 * v3Kanal(g) + 0.0722 * v3Kanal(b);
      };
      const v3RasioKontras = (a, b) => {
        const la = v3Luminansi(a), lb = v3Luminansi(b);
        const terang = Math.max(la, lb), gelap = Math.min(la, lb);
        return (terang + 0.05) / (gelap + 0.05);
      };
      const v3Campur = (a, b, t) => {
        const A = v3HeksKeRgb(a), B = v3HeksKeRgb(b);
        const porsi = Math.max(0, Math.min(1, t));
        return v3RgbKeHeks(A.map((v, i) => v * (1 - porsi) + B[i] * porsi));
      };
      // Warna dari pengguna hanya diterima dalam bentuk #rrggbb; selain itu dianggap tidak ada.
      const v3HeksBersih = (nilai) => {
        const s = String(nilai == null ? '' : nilai).trim().toLowerCase();
        return /^#[0-9a-f]{6}$/.test(s) ? s : '';
      };
      const v3HslKeHeks = (h, s, l) => {
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        const m = l - c / 2;
        const tabel = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
          : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        return v3RgbKeHeks(tabel.map((v) => (v + m) * 255));
      };
      const v3HeksKeHsl = (heks) => {
        const [r0, g0, b0] = v3HeksKeRgb(heks).map((v) => v / 255);
        const maks = Math.max(r0, g0, b0), min = Math.min(r0, g0, b0);
        const l = (maks + min) / 2, d = maks - min;
        const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
        let h = 0;
        if (d !== 0) {
          if (maks === r0) h = 60 * (((g0 - b0) / d) % 6);
          else if (maks === g0) h = 60 * ((b0 - r0) / d + 2);
          else h = 60 * ((r0 - g0) / d + 4);
        }
        if (h < 0) h += 360;
        return [h, s, l];
      };
      const v3GeserHue = (heks, derajat) => {
        const [h, s, l] = v3HeksKeHsl(heks);
        let baru = (h + derajat) % 360;
        if (baru < 0) baru += 360;
        return v3HslKeHeks(baru, s, l);
      };
      // Warna digeser menuju sisi yang aman (terang: makin gelap, gelap: makin terang) sampai
      // rasio kontrasnya mencapai ambang di atas permukaan tema.
      const v3CariAman = (heks, mode, ambang) => {
        const arah = V3_ARAH_AMAN[mode], permukaan = V3_PERMUKAAN[mode];
        for (let t = 0; t <= 1.0001; t += 0.02) {
          const c = v3Campur(heks, arah, t);
          if (v3RasioKontras(c, permukaan) >= ambang) return c;
        }
        return v3Campur(heks, arah, 1);
      };
      // Aksen kuat dipakai sebagai warna teks di atas latar aksen lembut (13% aksen di atas
      // permukaan), jadi dua syarat harus lulus sekaligus.
      const v3CariKuat = (aksen, mode, ambang) => {
        const arah = V3_ARAH_AMAN[mode], permukaan = V3_PERMUKAAN[mode];
        const lunak = v3Campur(permukaan, aksen, 0.13);
        for (let t = 0; t <= 1.0001; t += 0.02) {
          const c = v3Campur(aksen, arah, t);
          if (v3RasioKontras(c, permukaan) >= ambang && v3RasioKontras(c, lunak) >= 4.5) return c;
        }
        return aksen;
      };
      const v3PilihGradasi = (aksen, mode) => {
        const fg = V3_TEKS_TOMBOL[mode];
        const kandidatTerang = [0.18, 0.14, 0.1, 0.06, 0.02, 0];
        const kandidatGelap = mode === 'gelap' ? [0.1, 0.06, 0] : [0.24, 0.18, 0.12, 0.08, 0.04, 0];
        for (const f1 of kandidatTerang) {
          for (const f2 of kandidatGelap) {
            const titik = [v3Campur(aksen, '#ffffff', f1), aksen, v3Campur(aksen, '#000000', f2)];
            if (titik.every((w) => v3RasioKontras(fg, w) >= 4.6)) return titik;
          }
        }
        return [aksen, aksen, aksen];
      };
      const v3PilihPaletManual = (heks, mode) => {
        const bersih = v3HeksBersih(heks) || V3_WARNA_MANUAL_AWAL;
        const target = mode === 'gelap' ? 'gelap' : 'terang';
        const aksen = v3CariAman(bersih, target, 5.2);
        const kuat = v3CariKuat(aksen, target, target === 'gelap' ? 6.8 : 5.6);
        const kedua = v3CariAman(v3GeserHue(aksen, target === 'gelap' ? -25 : 25), target, 4.6);
        const titik = v3PilihGradasi(aksen, target);
        const gradasi = `linear-gradient(115deg, ${titik[0]}, ${titik[1]} 58%, ${titik[2]})`;
        const gradasiHover = `linear-gradient(115deg, ${v3Campur(titik[0], V3_ARAH_AMAN[target], 0.08)}, ${v3Campur(titik[1], V3_ARAH_AMAN[target], 0.08)} 58%, ${v3Campur(titik[2], V3_ARAH_AMAN[target], 0.08)})`;
        return {
          aksen, kuat, kedua, gradasi, gradasiHover,
          fg: V3_TEKS_TOMBOL[target],
          disesuaikan: aksen !== bersih
        };
      };
      const v3TokenManual = (palet) => [
        `--accent: ${palet.aksen};`,
        `--accent-strong: ${palet.kuat};`,
        `--accent-2: ${palet.kedua};`,
        `--accent-contrast: ${palet.fg};`,
        `--accent-soft: color-mix(in srgb, ${palet.aksen} 13%, transparent);`,
        `--accent-border: color-mix(in srgb, ${palet.aksen} 30%, transparent);`,
        `--btn-primary-bg: ${palet.gradasi};`,
        `--btn-primary-bg-hover: ${palet.gradasiHover};`,
        `--btn-primary-fg: ${palet.fg};`,
        `--warna-contoh: ${palet.aksen};`
      ].join(' ');
      // Papan warna manual memuat dua blok sekaligus (terang dan gelap) supaya pergantian tema
      // tidak perlu menghitung ulang: CSS-nya sendiri yang memilih blok yang cocok.
      const v3TeksPapanWarna = (heks) => {
        const terang = v3TokenManual(v3PilihPaletManual(heks, 'terang'));
        const gelap = v3TokenManual(v3PilihPaletManual(heks, 'gelap'));
        return [
          'html[data-warna="manual"]:not([data-theme-effective="dark"]){' + terang + '}',
          'html[data-warna="manual"][data-theme-effective="dark"],html[data-warna="manual"][data-theme="dark"]{' + gelap + '}'
        ].join('\n');
      };
      const v3TulisPapanWarna = (heks) => {
        if (!document.head) return;
        let papan = $('papanWarnaManual');
        if (!papan) {
          papan = document.createElement('style');
          papan.id = 'papanWarnaManual';
          document.head.appendChild(papan);
        }
        papan.textContent = v3TeksPapanWarna(heks);
      };

      // ---------- Keadaan dan penerapan ----------
      let v3TingkatKaca = 'sedang';
      let v3WarnaTerpilih = 'emas';
      let v3WarnaManual = V3_WARNA_MANUAL_AWAL;

      const v3SimpanKunci = (kunci, nilai) => { try { localStorage.setItem(kunci, nilai); } catch (_) {} };
      const v3HapusKunci = (kunci) => { try { localStorage.removeItem(kunci); } catch (_) {} };
      const v3ModeEfektif = () => (document.documentElement.getAttribute('data-theme-effective') === 'dark' ? 'gelap' : 'terang');

      const v3TerapkanKaca = (tingkat, simpan) => {
        if (!V3_KACA.includes(tingkat)) return;
        v3TingkatKaca = tingkat;
        document.documentElement.setAttribute('data-kaca', tingkat);
        if (simpan) v3SimpanKunci(K_KACA, tingkat);
        v3SinkronKaca();
      };
      const v3TerapkanWarna = (pilihan, simpan) => {
        if (!V3_WARNA.includes(pilihan)) return;
        v3WarnaTerpilih = pilihan;
        document.documentElement.setAttribute('data-warna', pilihan);
        if (pilihan === 'manual') v3TulisPapanWarna(v3WarnaManual);
        if (simpan) v3SimpanKunci(K_WARNA, pilihan);
        v3SinkronWarna();
      };
      const v3SetWarnaManual = (heks, simpan) => {
        const bersih = v3HeksBersih(heks);
        if (!bersih) return false;
        v3WarnaManual = bersih;
        if (simpan) v3SimpanKunci(K_WARNA_MANUAL, bersih);
        v3TulisPapanWarna(bersih);
        v3TerapkanWarna('manual', simpan);
        v3TulisCatatanManual(bersih, simpan);
        return true;
      };
      const v3TulisCatatanManual = (heks, sudahDisimpan) => {
        const catatan = $('warnaManualStatus');
        if (!catatan) return;
        const palet = v3PilihPaletManual(heks, v3ModeEfektif());
        catatan.textContent = palet.disesuaikan
          ? `Dipakai ${palet.aksen} (warna pilihan disesuaikan sedikit agar teks tetap terbaca)`
          : `Dipakai ${palet.aksen} apa adanya`;
        catatan.classList.toggle('tampilan-manual-salah', !sudahDisimpan);
      };

      const v3SinkronKaca = () => {
        const wadah = $('kacaOptions');
        if (!wadah) return;
        const tombol = [...wadah.querySelectorAll('[role="radio"]')];
        tombol.forEach((b) => {
          const aktif = b.getAttribute('data-kaca-opsi') === v3TingkatKaca;
          b.setAttribute('aria-checked', aktif ? 'true' : 'false');
          b.tabIndex = aktif ? 0 : -1;
        });
      };
      const v3SinkronWarna = () => {
        const wadah = $('warnaOptions');
        if (!wadah) return;
        const tombol = [...wadah.querySelectorAll('[role="radio"]')];
        tombol.forEach((b) => {
          const aktif = b.getAttribute('data-warna-opsi') === v3WarnaTerpilih;
          b.setAttribute('aria-checked', aktif ? 'true' : 'false');
          b.tabIndex = aktif ? 0 : -1;
        });
        const tombolManual = $('warnaManualTerapkanBtn');
        if (tombolManual) tombolManual.setAttribute('aria-pressed', v3WarnaTerpilih === 'manual' ? 'true' : 'false');
        const masukan = $('warnaManualInput');
        if (masukan) masukan.value = v3WarnaManual;
        if (v3WarnaTerpilih === 'manual') v3TulisCatatanManual(v3WarnaManual, true);
      };
      const v3SiapkanRadio = (wadah) => {
        if (!wadah) return;
        wadah.querySelectorAll('[role="radio"]').forEach((b) => {
          b.addEventListener('keydown', (e) => {
            const daftar = [...wadah.querySelectorAll('[role="radio"]')];
            const posisi = daftar.indexOf(b);
            let tujuan = -1;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') tujuan = (posisi + 1) % daftar.length;
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') tujuan = (posisi - 1 + daftar.length) % daftar.length;
            else if (e.key === 'Home') tujuan = 0;
            else if (e.key === 'End') tujuan = daftar.length - 1;
            if (tujuan < 0) return;
            e.preventDefault();
            daftar[tujuan].focus();
            daftar[tujuan].click();
          });
        });
      };

      const v3MuatPilihan = () => {
        try {
          const kaca = localStorage.getItem(K_KACA);
          if (V3_KACA.includes(kaca)) v3TingkatKaca = kaca;
          const warna = localStorage.getItem(K_WARNA);
          if (V3_WARNA.includes(warna)) v3WarnaTerpilih = warna;
          const manual = v3HeksBersih(localStorage.getItem(K_WARNA_MANUAL));
          if (manual) v3WarnaManual = manual;
        } catch (_) {}
      };

      v3MuatPilihan();
      // data-kaca sudah ditulis di <html> sejak awal supaya tidak ada kedipan tampilan; perintah
      // dari pengguna menimpa default itu, dan pilihan disimpan hanya saat pengguna menekan tombol.
      v3TerapkanKaca(v3TingkatKaca, false);
      v3TerapkanWarna(v3WarnaTerpilih, false);

      const v3WadahKaca = $('kacaOptions');
      if (v3WadahKaca) {
        v3WadahKaca.querySelectorAll('[role="radio"]').forEach((b) => {
          b.onclick = () => v3TerapkanKaca(b.getAttribute('data-kaca-opsi'), true);
        });
        v3SiapkanRadio(v3WadahKaca);
        v3SinkronKaca();
      }
      const v3WadahWarna = $('warnaOptions');
      if (v3WadahWarna) {
        v3WadahWarna.querySelectorAll('[role="radio"]').forEach((b) => {
          b.onclick = () => v3TerapkanWarna(b.getAttribute('data-warna-opsi'), true);
        });
        v3SiapkanRadio(v3WadahWarna);
        v3SinkronWarna();
      }
      const v3MasukanWarna = $('warnaManualInput');
      if (v3MasukanWarna) {
        // Ketika pengguna masih menggeser pemilih warna, pratinjau langsung dipakai tetapi belum
        // disimpan; pilihan baru tersimpan saat pemilihnya ditutup (peristiwa change).
        v3MasukanWarna.addEventListener('input', () => v3SetWarnaManual(v3MasukanWarna.value, false));
        v3MasukanWarna.addEventListener('change', () => v3SetWarnaManual(v3MasukanWarna.value, true));
      }
      const v3TombolManual = $('warnaManualTerapkanBtn');
      if (v3TombolManual) v3TombolManual.onclick = () => v3SetWarnaManual($('warnaManualInput').value, true);
      const v3TombolManualReset = $('warnaManualResetBtn');
      if (v3TombolManualReset) {
        v3TombolManualReset.onclick = () => {
          // Kembali ke bawaan berarti tidak menyisakan pilihan apa pun: kedua kuncinya dibuang dan
          // aksen biru dipakai tanpa disimpan, jadi keadaan benar-benar seperti pertama kali dibuka.
          v3HapusKunci(K_WARNA_MANUAL);
          v3HapusKunci(K_WARNA);
          v3WarnaManual = V3_WARNA_MANUAL_AWAL;
          v3TulisPapanWarna(v3WarnaManual);
          v3TerapkanWarna('biru', false);
        };
      }
      // Catatan "warna yang dipakai" ikut berubah saat tema berganti, karena warna aman untuk tema
      // terang dan gelap memang berbeda.
      if (window.MutationObserver && document.documentElement) {
        new MutationObserver(() => {
          if (v3WarnaTerpilih === 'manual') v3TulisCatatanManual(v3WarnaManual, true);
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-theme-effective'] });
      }
