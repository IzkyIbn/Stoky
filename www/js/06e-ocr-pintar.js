// OCR pintar (issue #36): bantuan awan OPSIONAL untuk foto nota.
//
// Bawaan aplikasi: seluruh pembacaan terjadi DI DALAM perangkat (ML Kit di APK, Tesseract di
// peramban). Foto tidak dikirim ke mana pun dan fitur tetap jalan tanpa internet.
//
// Bila pemiliknya sendiri menyalakan "bantuan awan" di Pengaturan, foto boleh dikirim ke Worker AI
// miliknya (AI_ENDPOINT) untuk dibaca ulang, dan hanya saat hasil di perangkat kurang yakin. Worker
// itu dilindungi token yang sudah disuntikkan saat build, jadi tidak ada kunci rahasia di dalam APK.
// Data yang dikirim hanya foto nota yang sedang dibaca; tidak ada data stok yang ikut.

      const OCR_AWAN_LABEL_AKTIF = '◐ Bantuan awan: aktif · foto nota boleh dibaca ulang di Worker';
      const OCR_AWAN_LABEL_MATI = '◐ Bantuan awan: nonaktif · semua dibaca di perangkat';
      const OCR_AWAN_MINIMAL_BARIS = 1;   // di bawah ini hasil perangkat dianggap kurang yakin
      const OCR_AWAN_SIMPAN_KUNCI = typeof K_OCR_AWAN === 'string' ? K_OCR_AWAN : 'stok_hp_v4_ocr_awan';

      const ocrAwanAktif = () => { try { return localStorage.getItem(OCR_AWAN_SIMPAN_KUNCI) === '1'; } catch (_) { return false; } };
      const ocrAwanSimpan = (aktif) => { try { if (aktif) localStorage.setItem(OCR_AWAN_SIMPAN_KUNCI, '1'); else localStorage.removeItem(OCR_AWAN_SIMPAN_KUNCI); } catch (_) {} };
      // Bantuan awan hanya mungkin saat jalur AI (07-ai.js) sudah dimuat; kalau tidak, sakelarnya
      // tetap ada tetapi diterangkan sebagai tidak tersedia.
      const ocrAwanSiap = () => typeof callWorker === 'function' && typeof analyzeAiPhotos === 'function' && typeof prepareForAi === 'function';
      const ocrAwanMesinLokal = () => {
        if (typeof getNativeOcr !== 'function') return 'peramban';
        return getNativeOcr() ? 'ML Kit (perangkat)' : 'Tesseract (peramban)';
      };
      const ocrAwanStatusTeks = () => {
        const mesin = ocrAwanMesinLokal();
        if (!ocrAwanSiap()) return `Status: OCR berjalan lewat ${mesin}. Bantuan awan baru tersedia setelah jalur AI dimuat.`;
        if (!ocrAwanAktif()) return `Status: semua foto dibaca di perangkat lewat ${mesin}; tidak ada foto yang dikirim ke Worker, jadi tanpa internet pun tetap jalan.`;
        return `Status: OCR utama tetap di perangkat lewat ${mesin}. Foto nota boleh dikirim ke Worker AI milikmu hanya saat hasil perangkat kurang yakin, jadi biaya kuota Worker tetap kecil.`;
      };
      const ocrAwanPerbaruiTampilan = () => {
        const tombol = $('ocrAwanToggle'); if (!tombol) return;
        const aktif = ocrAwanAktif();
        tombol.setAttribute('aria-checked', aktif ? 'true' : 'false');
        tombol.setAttribute('aria-disabled', ocrAwanSiap() ? 'false' : 'true');
        tombol.textContent = aktif ? OCR_AWAN_LABEL_AKTIF : OCR_AWAN_LABEL_MATI;
        tombol.classList.toggle('tampilan-opsi-aktif', aktif);
        const status = $('ocrAwanStatus'); if (status) status.textContent = ocrAwanStatusTeks();
      };
      const ocrAwanPasangSakelar = () => {
        const tombol = $('ocrAwanToggle'); if (!tombol) return;
        tombol.onclick = () => {
          if (!ocrAwanSiap()) return toast('Bantuan awan belum tersedia di peramban ini; OCR di perangkat tetap dipakai');
          const baru = !ocrAwanAktif();
          ocrAwanSimpan(baru);
          ocrAwanPerbaruiTampilan();
          toast(baru ? 'Bantuan awan dinyalakan: foto nota boleh dikirim ke Worker saat hasil perangkat kurang yakin' : 'Bantuan awan dimatikan: semua foto dibaca di perangkat');
        };
        ocrAwanPerbaruiTampilan();
      };
      ocrAwanPasangSakelar();

      // Hasil perangkat dianggap lemah bila baris barang yang terbaca kurang dari batas atau ada
      // foto yang gagal dibaca. Hanya pada keadaan itu bantuan awan dicoba.
      const ocrHasilLemah = (jumlahBaris, jumlahGagal) => !(Number(jumlahBaris) >= OCR_AWAN_MINIMAL_BARIS) || Number(jumlahGagal) > 0;

      // Membaca ulang foto lewat Worker. Selalu membalas null bila bantuan awan tidak dipakai atau
      // tidak menghasilkan baris yang lebih banyak; hasil perangkat tidak pernah hilang karena ini.
      // Tidak pernah melempar galat, jadi alur OCR di perangkat tetap aman.
      const ocrAwanNaikkanHasil = async (files, jumlahBarisLokal, jumlahGagalFoto, tulisStatus) => {
        const tulis = typeof tulisStatus === 'function' ? tulisStatus : () => {};
        if (!files || !files.length) return null;
        if (!ocrAwanAktif()) return null;
        if (!ocrHasilLemah(jumlahBarisLokal, jumlahGagalFoto)) return null;
        if (!ocrAwanSiap()) { tulis('Bantuan awan tidak tersedia di peramban ini. Hasil perangkat tetap dipakai.'); return null; }
        tulis('Hasil perangkat kurang yakin · mencoba bantuan awan (foto dikirim ke Worker)…');
        const photos = [];
        try {
          for (let i = 0; i < files.length; i++) {
            const gambar = await prepareForAi(files[i]);
            const teks = String(photoOcrTexts[i] || '').trim();
            const cands = teks ? detectReceiptItems(teks).map(({ name, category, phone_brand, part_brand, qty, buy_price, verified }) => ({ name, category, phone_brand, part_brand, qty, buy_price, verified })) : [];
            const balasan = await callWorker({ method: 'POST', headers: aiHeaders(true), body: JSON.stringify({ imageData: [gambar], imageOcrTexts: [teks], imageCandidates: [cands] }) });
            const satu = Array.isArray(balasan.photos) && balasan.photos[0] ? balasan.photos[0] : { printedTotal: 0, printedQty: 0, items: Array.isArray(balasan.items) ? balasan.items : [] };
            photos.push({ ...satu, index: i });
          }
        } catch (err) {
          tulis(`Bantuan awan tidak terpakai: ${(err && err.message) || err}. Hasil perangkat tetap dipakai.`);
          return null;
        }
        const analisis = analyzeAiPhotos(photos, getKnownReceiptNames());
        const jumlahAwan = Array.isArray(analisis.items) ? analisis.items.length : 0;
        if (!jumlahAwan) { tulis('Bantuan awan belum menemukan baris barang. Hasil perangkat tetap dipakai.'); return null; }
        if (jumlahAwan <= Number(jumlahBarisLokal)) { tulis(`Bantuan awan tidak menambah baris baru (${jumlahBarisLokal} baris dari perangkat tetap dipakai).`); return null; }
        return { items: alignReceiptItemsToStock(analisis.items, getKnownReceiptNames()), ringkasan: analisis.summary || '', jumlahFoto: photos.length };
      };
