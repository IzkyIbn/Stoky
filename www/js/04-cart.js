// Keranjang masuk/keluar dan pemindai keranjang
// Dimuat berurutan oleh index.html (skrip biasa, bukan modul, agar bisa dibuka langsung dari berkas).
      const addToCart = (id) => { const it = items.find(x => x.id === id); if (!it) return; const ex = cart.find(c => c.id === id); if (ex) ex.qty++; else cart.push({ id, qty: 1 }); renderCart(); toast(`Masuk kasir: ${it.name}`); };

      /* Search & Popovers */
      let qTimer = 0;   // debounce: render penuh (KPI, tabel, kartu) cukup sekali setelah jeda mengetik 110 ms
      $('qInput').oninput = () => { invIdx = -1; $('qClearBtn').classList.toggle('hidden', $('qInput').value.trim().length === 0); clearTimeout(qTimer); qTimer = setTimeout(() => { renderInventory(); renderPopover('invPopover', $('qInput').value, invIdx, 'INV'); }, 110); };
      $('qInput').onfocus = () => { if ($('qInput').value.trim()) renderPopover('invPopover', $('qInput').value, invIdx, 'INV'); };
      $('qInput').onkeydown = (e) => {
        const list = [...$('invPopover').querySelectorAll('.pop-item')];
        if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); invIdx = (invIdx + 1) % list.length; renderPopover('invPopover', $('qInput').value, invIdx, 'INV'); }
        else if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); invIdx = (invIdx - 1 + list.length) % list.length; renderPopover('invPopover', $('qInput').value, invIdx, 'INV'); }
        else if (e.key === 'Enter') { if (invIdx >= 0 && list[invIdx]) { e.preventDefault(); list[invIdx].click(); } else { pushRecent($('qInput').value); renderChips(); } closePopovers(); }
        else if (e.key === 'Escape') closePopovers();
      };
      $('qClearBtn').onclick = () => { $('qInput').value = ''; renderInventory(); closePopovers(); $('qInput').focus(); };
      $('chipsRow').onclick = (e) => {
        const remove = e.target.closest('[data-remove-recent]');
        const clear = e.target.closest('[data-clear-recent]');
        const qc = e.target.closest('[data-qchip]');
        if (remove) {
          recentQ.splice(Number(remove.dataset.removeRecent), 1);
          saveRecent();
          renderChips();
          return;
        }
        if (clear) {
          recentQ = [];
          saveRecent();
          renderChips();
          toast('Riwayat pencarian dihapus');
          return;
        }
        if (qc) {
          $('qInput').value = qc.dataset.qchip;
          renderInventory();
        }
      };
      // Satu pintu untuk menerapkan filter: jalur ketukan (jari mengangkat) dan jalur klik
      // (papan tuts/Enter) memakai fungsi ini. Pilihan yang sama dalam 800 ms diabaikan supaya
      // satu ketukan tidak menggambar ulang daftar dua kali.
      let filterTerakhir = { kunci: '', nilai: '', waktu: 0 };
      const terapkanFilter = (kunci, nilai) => {
        if (nilai == null) return;
        const kini = Date.now();
        if (filterTerakhir.kunci === kunci && filterTerakhir.nilai === nilai && kini - filterTerakhir.waktu < 800) {
          filterTerakhir.waktu = kini;
          return;
        }
        filterTerakhir = { kunci: kunci, nilai: nilai, waktu: kini };
        $(kunci).value = nilai;
        renderInventory();
      };
      pasangAksiKetuk('[data-filter-cat]', (el) => el.dataset.filterCat, (nilai) => terapkanFilter('fCat', nilai));
      pasangAksiKetuk('[data-filter-brand]', (el) => el.dataset.filterBrand, (nilai) => terapkanFilter('fBrand', nilai));
      $('categoryButtons').onclick = (e) => {
        const btn = e.target.closest('[data-filter-cat]');
        if (!btn) return;
        terapkanFilter('fCat', btn.dataset.filterCat);
      };
      $('brandButtons').onclick = (e) => {
        const btn = e.target.closest('[data-filter-brand]');
        if (!btn) return;
        terapkanFilter('fBrand', btn.dataset.filterBrand);
      };

      const scanCart = () => {
        const typed = $('scanInput').value.trim(), v = typed.toLowerCase(); if (!v) return;
        // Kode kembar tidak boleh ditebak: salah pilih berarti salah jual dan stok terpotong di barang yang salah.
        // Bila ada lebih dari satu barang dengan kode yang sama, barang tidak ditambahkan dan kasir diminta memilih.
        const exact = items.filter(x => skuKey(x.sku) === skuKey(typed));
        if (exact.length > 1) { renderPopover('cartPopover', typed, -1, 'CART'); toast(`${exact.length} barang memakai kode ${typed}. Pilih barang yang benar dulu di daftar.`); return; }
        const f = exact[0] || items.find(x => x.name.toLowerCase().includes(v));
        if (!f) return toast('Tidak ditemukan');
        addToCart(f.id); pushRecent(f.name); $('scanInput').value = ''; $('scanClearBtn').classList.add('hidden'); closePopovers();
      };
      $('scanInput').oninput = () => { cartIdx = -1; $('scanClearBtn').classList.toggle('hidden', $('scanInput').value.trim().length === 0); renderPopover('cartPopover', $('scanInput').value, cartIdx, 'CART'); };
      $('scanInput').onkeydown = (e) => {
        const list = [...$('cartPopover').querySelectorAll('.pop-item')];
        if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); cartIdx = (cartIdx + 1) % list.length; renderPopover('cartPopover', $('scanInput').value, cartIdx, 'CART'); }
        else if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); cartIdx = (cartIdx - 1 + list.length) % list.length; renderPopover('cartPopover', $('scanInput').value, cartIdx, 'CART'); }
        else if (e.key === 'Enter') { e.preventDefault(); if (cartIdx >= 0 && list[cartIdx]) list[cartIdx].click(); else scanCart(); }
        else if (e.key === 'Escape') closePopovers();
      };
      $('scanClearBtn').onclick = () => { $('scanInput').value = ''; $('scanClearBtn').classList.add('hidden'); closePopovers(); };
      $('scanAddBtn').onclick = scanCart;

      document.addEventListener('click', (e) => {
        const pi = e.target.closest('.pop-item');
        if (pi) {
          const it = items.find(x => x.id === pi.dataset.id);
          if (pi.dataset.mode === 'CART') { addToCart(pi.dataset.id); $('scanInput').value = ''; $('scanClearBtn').classList.add('hidden'); }
          else if (it) { $('qInput').value = it.name; pushRecent(it.name); renderInventory(); }
          closePopovers(); return;
        }
        if (!e.target.closest('.search-wrap')) closePopovers();
      });
      document.addEventListener('keydown', (e) => { if (e.key === '/' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName || '')) { e.preventDefault(); switchView('viewSearch'); $('qInput').focus(); } });
      // Baris yang baru dibuka dari tab Cari disorot sebentar supaya mata langsung menemukannya.
      const focusStockRow = (id) => {
        try {
          const row = document.querySelector(`[data-row-id="${CSS.escape(id)}"]`);
          if (!row) return;
          if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center', behavior: 'smooth' });
          row.classList.add('row-focus');
          setTimeout(() => row.classList.remove('row-focus'), 1600);
        } catch (_) {}
      };
      // "Kelola Stok": kata kunci barang dipertahankan sebagai fokus kerja, dan tab Stok menampilkan
      // penjelas bahwa daftarnya sedang disaring kriteria dari tab Cari (lihat #stockFilterNote).
      const bukaKelolaStok = (id) => {
        const it = items.find(x => x.id === id); if (!it) return;
        $('qInput').value = it.name; bukaFolderKategori(it.category); renderInventory(); switchView('viewStock');
        requestAnimationFrame(() => focusStockRow(it.id));
      };
      $('searchResults').onclick = (e) => {
        const btn = e.target.closest('[data-search-manage]'); if (!btn) return;
        const kunci = `kelola:${btn.dataset.searchManage}`;
        if (sudahDitanganiKetukan(kunci)) return;
        bukaKelolaStok(btn.dataset.searchManage);
      };
      // Kartu hasil pencarian digambar ulang setiap kata kunci berubah, jadi tombol "Kelola Stok"
      // juga dipasang pada jalur ketukan: id barangnya dicatat saat jari menekan, bukan mengangkat.
      pasangAksiKetuk('#searchResults [data-search-manage]', (el) => el.dataset.searchManage, (id) => {
        tandaiKetukan(`kelola:${id}`);
        bukaKelolaStok(id);
      });
      document.querySelectorAll('[data-stock-filter]').forEach(btn => { btn.onclick = () => { $('fStatus').value = btn.dataset.stockFilter; $('qInput').value = ''; $('fCat').value = $('fBrand').value = 'ALL'; renderInventory(); }; });

      /* Dashboard & Quick Triggers */
      const openStockWithStatus = (status) => { $('qInput').value = ''; $('fCat').value = $('fBrand').value = 'ALL'; $('fStatus').value = status; renderInventory(); switchView('viewStock'); };
      document.querySelectorAll('[data-kpi]').forEach(t => { t.onclick = () => openStockWithStatus(t.dataset.kpi); });
      $('dashCriticalBtn').onclick = () => openStockWithStatus('CRITICAL');
      $('smartGoStock').onclick = () => openStockWithStatus('CRITICAL');
      $('dashKasirBtn').onclick = () => switchView('viewCart');
      $('goLowBtn').onclick = () => openStockWithStatus('CRITICAL');

      /* Store Modal */
      $('settingsEditStoreBtn').onclick = () => { $('storeInput').value = storeName; openModal('storeModal'); };
      $('storeForm').onsubmit = (e) => { e.preventDefault(); const prev = storeName; applyStoreName($('storeInput').value); addLog(`Nama toko: "${prev}" -> "${storeName}"`, 'EDIT'); closeModal('storeModal'); toast('Nama toko tersimpan'); };

      /* Export CSV Modal */
