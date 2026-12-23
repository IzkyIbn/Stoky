// State aplikasi dan fungsi bantu (toast, simpan, modal, log)
// Dimuat berurutan oleh index.html (skrip biasa, bukan modul, agar bisa dibuka langsung dari berkas).
      let storeName = 'Toko Sparepart';
      let stockSettings = { ...STOCK_SETTINGS_DEFAULT };
      let selectedReceiptFiles = [];
      let photoOcrTexts = [];
      let items = [], logs = [], cart = [], cartMode = 'OUT', prevItems = [], recentQ = [];
      let expScope = 'ALL', confirmFn = null, toastTimer = null, invIdx = -1, cartIdx = -1;
      // Cara membaca daftar Stok: 'folder' mengelompokkan barang per kategori, 'tabel' menampilkan
      // daftar datar seperti sebelumnya. Pilihan terakhir diingat di localStorage (K_STOCK_VIEW).
      let stockViewMode = 'folder';
      // Kunci bersama: OCR dan AI membaca nota memakai variabel yang sama (foto, teks OCR, pratinjau),
      // jadi keduanya tidak boleh berjalan bersamaan. Satu proses nota pada satu waktu.
      let receiptJobBusy = false;

      const $ = (id) => document.getElementById(id);
      const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
      const rp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
      const slugify = (s) => String(s || 'toko').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'toko';

      // Kolom angka (mis. Modal dan Jual) sering dibuka dengan isi bawaan "0". Isi itu dikosongkan
      // begitu kolom difokus supaya harga bisa langsung diketik, lalu dikembalikan ke isi bawaannya
      // bila kolom ditinggal kosong agar penyimpanan tetap menerima nilai 0 tanpa error.
      const nilaiKolomSaatFokus = (nilai) => {
        const teks = String(nilai ?? '').trim();
        if (teks === '') return String(nilai ?? '');
        return Number(teks) === 0 ? '' : String(nilai);
      };
      // Ditinggal kosong: kembalikan ke 0. Jadi nilai yang tersimpan tidak pernah kosong/tak terbaca.
      const nilaiKolomSaatBlur = (nilai) => (String(nilai ?? '').trim() === '' ? '0' : String(nilai));
      const aktifkanKolomAngkaOtomatis = (kolom) => {
        (kolom || []).forEach((el) => {
          if (!el || typeof el.addEventListener !== 'function') return;
          el.addEventListener('focus', () => { el.value = nilaiKolomSaatFokus(el.value); });
          el.addEventListener('blur', () => { el.value = nilaiKolomSaatBlur(el.value); });
        });
      };

      // Di WebView Android, ketukan bisa hilang kalau isi daftar digambar ulang tepat setelah jari
      // menekan: peristiwa "click" tidak pernah sampai ke tombol yang ditekan, sehingga tombolnya
      // tampak tidak bereaksi walaupun sudah ditekan. Karena itu nilai tombol dicatat saat jari
      // MENEKAN, lalu dijalankan saat jari MENGANGKAT, selama jarinya tidak menggeser layar
      // (menggulir baris tombol tetap aman karena geseran lebih dari 14 piksel diabaikan).
      const pasangAksiKetuk = (pemilih, ambilNilai, jalankan) => {
        const GERAK_MAKS = 14;
        let catat = null;
        document.addEventListener('pointerdown', (e) => {
          if (e.button) { catat = null; return; }
          const el = e.target && e.target.closest ? e.target.closest(pemilih) : null;
          catat = el ? { x: e.clientX, y: e.clientY, nilai: ambilNilai(el) } : null;
        }, true);
        document.addEventListener('pointerup', (e) => {
          const c = catat; catat = null;
          if (!c || c.nilai == null) return;
          if (Math.abs(e.clientX - c.x) > GERAK_MAKS || Math.abs(e.clientY - c.y) > GERAK_MAKS) return;
          jalankan(c.nilai);
        }, true);
        document.addEventListener('pointercancel', () => { catat = null; }, true);
      };

      // Satu ketukan di WebView bisa sampai dua kali: lewat jalur ketukan di atas, lalu lewat
      // peristiwa "click" biasa. Aksi yang sudah dijalankan jalur ketukan ditandai, dan jalur click
      // untuk ketukan yang sama dilewati (tanpa penanda, satu ketukan bisa menambah stok dua kali).
      // Penanda dibersihkan setiap masukan baru (pointerdown atau keydown), jadi menekan tombol yang
      // sama dua kali dengan cepat, atau mengaktifkannya lewat papan tuts, tetap dihitung: yang
      // ditahan hanya click susulan dari ketukan yang sama.
      const penandaKetuk = { kunci: '', waktu: 0 };
      const lupakanKetukan = () => { penandaKetuk.kunci = ''; };
      document.addEventListener('pointerdown', lupakanKetukan, true);
      document.addEventListener('keydown', lupakanKetukan, true);
      const tandaiKetukan = (kunci) => { penandaKetuk.kunci = kunci; penandaKetuk.waktu = Date.now(); };
      const sudahDitanganiKetukan = (kunci) => penandaKetuk.kunci === kunci && Date.now() - penandaKetuk.waktu < 700;
      // Nilai pada jalur ketukan adalah teks (mis. "inc|itm-1"), karena elemennya bisa sudah diganti
      // saat jari mengangkat. Pembelah ini memisahkan bagian aksi dari bagian penanda barang.
      const pisahKunci = (nilai) => {
        const teks = String(nilai ?? ''), batas = teks.indexOf('|');
        return batas === -1 ? [teks, ''] : [teks.slice(0, batas), teks.slice(batas + 1)];
      };

      // Pola sorotan disusun sekali per kata kunci, bukan sekali per baris/kolom (daftar bisa ribuan baris).
      const hlCache = new Map();
      const hlPattern = (term) => {
        let re = hlCache.get(term);
        if (!re) {
          if (hlCache.size >= 32) hlCache.clear();
          re = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i');
          hlCache.set(term, re);
        }
        return re;
      };
      const hl = (text, q) => {
        const raw = String(text ?? ''), term = String(q ?? '').trim();
        if (!term) return esc(raw);
        return raw.split(hlPattern(term)).map((p, i) => (i % 2 === 1 ? `<mark class="hl">${esc(p)}</mark>` : esc(p))).join('');
      };

      const toast = (msg) => {
        const el = $('toast'); el.textContent = msg; el.classList.add('show');
        clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
      };

      // renderAll() memanggil save() setiap kali tampilan diperbarui, padahal sebagian besar pemanggilan
      // tidak mengubah data sama sekali. Penulisan localStorage bersifat sinkron dan mahal di WebView HP,
      // jadi tiap kunci hanya ditulis ulang bila isinya memang berubah.
      // Data stok rusak harus dipertahankan sampai pengguna memulihkan backup secara eksplisit.
      let storageRecoveryRequired = false;
      let storageWriteWarningShown = false;
      const savedCache = { items: null, store: null, settings: null };
      const save = (allowRecovery = false) => {
        if (storageRecoveryRequired && !allowRecovery) return false;
        try {
          const payload = JSON.stringify(items);
          if (payload !== savedCache.items) { localStorage.setItem(K_ITEMS, payload); savedCache.items = payload; }
          if (storeName !== savedCache.store) { localStorage.setItem(K_STORE, storeName); savedCache.store = storeName; }
          const settings = JSON.stringify(stockSettings);
          if (settings !== savedCache.settings) { localStorage.setItem(K_STOCK_SETTINGS, settings); savedCache.settings = settings; }
          storageWriteWarningShown = false;
          return true;
        } catch (_) {
          if (!storageWriteWarningShown) {
            toast('Penyimpanan gagal. Data mungkin belum tersimpan; kosongkan ruang lalu coba lagi.');
            storageWriteWarningShown = true;
          }
          return false;
        }
      };
      // Bila data di localStorage dihapus dari luar aplikasi (mis. tab lain), cache dianggap basi
      // supaya penulisan berikutnya benar-benar menulis ulang.
      const forgetSavedData = (key) => {
        if (!key) { savedCache.items = savedCache.store = savedCache.settings = null; return; }
        if (key === K_ITEMS) savedCache.items = null;
        if (key === K_STORE) savedCache.store = null;
        if (key === K_STOCK_SETTINGS) savedCache.settings = null;
      };

      // Data lama/berkas impor bisa menyimpan angka sebagai teks ("5"): hitungan stok wajib angka asli,
      // bukan penggabungan teks. Dipakai saat memuat data, saat impor tab lain, dan saat migrasi.
      const normalizeStockNumbers = (list) => {
        let changed = false;
        (Array.isArray(list) ? list : []).forEach((it) => {
          if (!it || typeof it !== 'object') return;
          [['qty', true], ['buy_price', false], ['sell_price', false]].forEach(([field, isCount]) => {
            const n = Number(it[field]);
            const clean = Number.isFinite(n) ? (isCount ? Math.max(0, Math.floor(n)) : Math.max(0, n)) : 0;
            if (typeof it[field] !== 'number' || it[field] !== clean) { it[field] = clean; changed = true; }
          });
        });
        return changed;
      };

      const applyStoreName = (name) => {
        storeName = String(name || '').trim() || 'Toko Sparepart';
        document.title = `${storeName} — Manajemen Stok HP v4.0`;
        $('storeNameDisplay').textContent = storeName;
        $('footerStoreName').textContent = storeName;
        const settingsName = $('settingsProfileName'); if (settingsName) settingsName.textContent = storeName;
        try { localStorage.setItem(K_STORE, storeName); } catch (_) {}
      };

      const addLog = (text, kind = 'EDIT') => {
        const dot = (kind === 'RESTOCK' || kind === 'IMPORT' || kind === 'BACKUP') ? 'ok' : kind === 'SALE' ? 'warn' : 'info';
        logs.unshift({ ts: new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }), text, kind, dot });
        logs = logs.slice(0, 120);
        try { localStorage.setItem(K_LOGS, JSON.stringify(logs)); } catch (_) {}
        renderLogs(); renderAnalytics();
      };

      window.closeModal = (id) => $(id).classList.remove('open');
      const openModal = (id) => $(id).classList.add('open');
      const openConfirm = (title, msg, fn) => { $('cfTitle').textContent = title; $('cfMsg').textContent = msg; confirmFn = fn; openModal('confirmModal'); };
      $('cfOk').onclick = () => { if (confirmFn) confirmFn(); confirmFn = null; closeModal('confirmModal'); };

      const switchView = (viewId) => {
        if (viewId === 'viewCart') renderCart();
        document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === viewId));
        document.querySelectorAll('.rail-btn, .m-tab').forEach(b => {
          const active = b.dataset.view === viewId;
          b.classList.toggle('active', active);
          if (b.classList.contains('m-tab')) {
            if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
          }
        });
        closePopovers();
      };
      document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => switchView(b.dataset.view); });

