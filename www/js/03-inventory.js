// Daftar stok, filter, pencarian, analitik, riwayat
// Dimuat berurutan oleh index.html (skrip biasa, bukan modul, agar bisa dibuka langsung dari berkas).

// Kriteria pencarian (kata kunci, kategori, merek) dipakai bersama oleh halaman Cari dan tab Stok.
// Akibatnya tab Stok bisa hanya menampilkan sebagian baris tanpa sebab yang terlihat dari tab itu, dan
// tampak "nyangkut". Fungsi murni ini menyusun penjelasnya; dipisah supaya bisa diuji tanpa DOM.
function stockFilterNoteText(q, cat, brand) {
  const parts = [];
  const key = String(q || '').trim();
  if (key) parts.push(`kata kunci “${key.length > 40 ? key.slice(0, 40) + '…' : key}”`);
  if (cat && cat !== 'ALL') parts.push(`kategori ${cat}`);
  if (brand && brand !== 'ALL') parts.push(`merek ${brand}`);
  return parts.join(' · ');
}

// Folder kategori pada tab Stok. Foldernya dibentuk dari field `category` yang sudah ada, jadi
// kategori baru otomatis jadi folder sendiri tanpa mengubah struktur data yang tersimpan.
// Fungsi murni (tanpa DOM) supaya aturannya bisa diuji tanpa peramban.
function folderKategoriBarang(list, urutanKategori) {
  const resmi = Array.isArray(urutanKategori) ? urutanKategori : [];
  const peta = new Map();
  (Array.isArray(list) ? list : []).forEach(it => {
    if (!it || typeof it !== 'object') return;
    const nama = String(it.category == null ? '' : it.category).trim() || FOLDER_LAINNYA;
    if (!peta.has(nama)) peta.set(nama, []);
    peta.get(nama).push(it);
  });
  const semuaNama = [...peta.keys()];
  const urutResmi = resmi.filter(c => peta.has(c));
  const urutBaru = semuaNama.filter(c => !resmi.includes(c)).sort((a, b) => a.localeCompare(b, 'id'));
  return [...urutResmi, ...urutBaru].map(nama => ({ nama, barang: peta.get(nama), jumlah: peta.get(nama).length }));
}

// Jenis gambar kecil di dalam folder mengikuti nama kategorinya supaya isi folder langsung dikenali.
function jenisIkonKategori(nama) {
  const k = String(nama == null ? '' : nama).trim().toLowerCase();
  if (/lcd|layar|screen|display/.test(k)) return 'layar';
  if (/baterai|battery|\bbat\b/.test(k)) return 'baterai';
  if (/fleks|flex/.test(k)) return 'fleksibel';
  if (/papan|cas\b|charger|pcb|\bic\b/.test(k)) return 'papan';
  if (/tombol|button|\bkey\b/.test(k)) return 'tombol';
  if (/akses|accessor|casing|tempered|pelindung/.test(k)) return 'aksesoris';
  return 'folder';
}

// Ikon folder dua warna sebagai SVG (bukan emoji) supaya tetap tajam di semua kerapatan layar Android.
function ikonFolderSvg(nama) {
  const glif = {
    layar: '<rect class="glif" x="9" y="14.4" width="9.2" height="6" rx="1.3"/><path class="glif" d="M11.2 17.4h4.8"/>',
    baterai: '<rect class="glif" x="9.4" y="14.6" width="9.6" height="5.8" rx="1.6"/><path class="glif" d="M19.6 16.6v1.8"/>',
    fleksibel: '<path class="glif" d="M9.4 20.2c2.2 0 2.9-5.1 5.2-5.1s3 5.1 5.2 5.1"/>',
    papan: '<rect class="glif" x="10.6" y="14.8" width="7.2" height="5.6" rx="1.2"/><path class="glif" d="M10.6 16.4H9.2M10.6 18.8H9.2M17.8 16.4h1.4M17.8 18.8h1.4"/>',
    tombol: '<path class="glif" d="M14.2 14.4v2.6"/><path class="glif" d="M11.6 15.8a3 3 0 1 0 5.2 0"/>',
    aksesoris: '<path class="glif" d="M11 14.8h6.4a1.4 1.4 0 0 1 1.4 1.4v2.6a1.4 1.4 0 0 1-1.4 1.4H11z"/><path class="glif" d="M11 17.5h8.8"/>',
    folder: '<path class="glif" d="M11.2 20.2h6.6"/>'
  }[jenisIkonKategori(nama)];
  return '<svg class="folder-ico" viewBox="0 0 28 28" aria-hidden="true" focusable="false">'
    + '<path class="badan" d="M3 8.6a2.8 2.8 0 0 1 2.8-2.8h4.9c.82 0 1.6.36 2.13.98l.92 1.08c.37.44.92.7 1.5.7h7.05A2.8 2.8 0 0 1 25 11.36v9.44A2.8 2.8 0 0 1 22.2 23.6H5.8A2.8 2.8 0 0 1 3 20.8z"/>'
    + '<path class="depan" d="M3 13.5h22v7.3a2.8 2.8 0 0 1-2.8 2.8H5.8A2.8 2.8 0 0 1 3 20.8z"/>'
    + glif + '</svg>';
}

// Bawaannya semua folder terbuka supaya isi stok langsung terlihat; yang disimpan hanya nama folder
// yang sedang ditutup. Fungsi murni ini yang dipakai penguji maupun klik pengguna.
let folderTertutup = new Set();
function toggleFolderTertutup(daftarTertutup, nama) {
  const set = new Set(daftarTertutup || []);
  const key = String(nama == null ? '' : nama).trim() || FOLDER_LAINNYA;
  if (set.has(key)) set.delete(key); else set.add(key);
  return [...set];
}
// Dipakai saat "Kelola Stok" dari tab Cari atau saat barang baru disimpan: foldernya dibuka supaya
// barang yang dituju benar-benar terlihat, bukan tersembunyi di balik folder yang tertutup.
function bukaFolderKategori(nama) {
  folderTertutup.delete(String(nama == null ? '' : nama).trim() || FOLDER_LAINNYA);
  return folderTertutup;
}

      const thresholdLow = it => Math.max(0, Math.floor(Number(it?.min_qty ?? stockSettings.low) || 0));
      const thresholdSafe = it => Math.max(thresholdLow(it) + 1, Math.floor(Number(it?.safe_qty ?? stockSettings.safe) || 0));
      const statusOf = it => {
        const qty = Math.max(0, Number(it?.qty) || 0);
        if (qty <= 0) return 'OUT';
        if (qty <= thresholdLow(it)) return 'LOW';
        if (qty < thresholdSafe(it)) return 'WATCH';
        return 'OK';
      };
      const statusLabel = status => ({ OUT: 'Habis', LOW: 'Menipis', WATCH: 'Belum aman', OK: 'Aman' }[status] || '—');
      const statusBadgeClass = status => status === 'OUT' ? 'out' : status === 'LOW' ? 'low' : status === 'WATCH' ? 'watch' : 'ok';
      // Satu barang boleh kompatibel dengan beberapa merek, mis. "Oppo/Realme".
      // Hasilnya di-cache per barang: tiap render memanggil fungsi ini untuk baris tabel, kartu pencarian,
      // dan filter merek, padahal isinya hanya berubah bila nama/catatan/merek barang berubah.
      // Cache memakai WeakMap supaya tidak menambah kolom ke data barang (backup & CSV tetap bersih).
      const brandCache = new WeakMap();
      const brandSignature = (it) => `${it.name || ''}\u0000${it.notes || ''}\u0000${it.phone_brand || ''}\u0000${it.brand || ''}\u0000${it.part_brand || ''}`;
      const detectBrands = (it, part) => {
        const source = `${it.name || ''} ${it.notes || ''}`;
        const detected = (part ? PART_BRAND_ALIASES : PHONE_BRAND_ALIASES).filter(([, re]) => re.test(source)).map(([brand]) => brand);
        const manualField = part ? it.part_brand : (it.phone_brand || it.brand);
        const manual = String(manualField || '').split(/[;,/|]+/).map(v => canonicalBrand(v, part)).filter(Boolean);
        const unique = new Map();
        [...manual, ...detected].forEach(v => { const key = v.toLocaleLowerCase('id-ID'); if (v && !unique.has(key)) unique.set(key, v); });
        return [...unique.values()];
      };
      const cachedBrands = (it, part) => {
        if (!it || typeof it !== 'object') return detectBrands(it || {}, part);
        const sig = brandSignature(it);
        const hit = brandCache.get(it);
        const store = hit && hit.sig === sig ? hit : { sig, phone: undefined, part: undefined };
        const key = part ? 'part' : 'phone';
        if (!store[key]) store[key] = detectBrands(it, part);
        if (store !== hit) brandCache.set(it, store);
        return store[key];
      };
      const getItemBrands = (it) => cachedBrands(it, false);
      const getPartBrands = (it) => cachedBrands(it, true);
      const getFiltered = () => {
        const q = $('qInput').value.trim().toLowerCase(), cat = $('fCat').value, br = $('fBrand').value, st = $('fStatus').value;
        // Merek dibandingkan tanpa peduli huruf besar/kecil: barang bermerek "Itel" tetap muncul saat
        // filter "itel" dipilih, jadi chip merek tidak pernah tampak kosong.
        const brKey = brandKey(br);
        return items.filter(it => (cat === 'ALL' || it.category === cat) && (br === 'ALL' || getItemBrands(it).some(b => brandKey(b) === brKey)) && (st === 'ALL' || (st === 'CRITICAL' ? statusOf(it) !== 'OK' : statusOf(it) === st)) &&
          (!q || it.name.toLowerCase().includes(q) || (it.sku || '').toLowerCase().includes(q) || (it.brand || '').toLowerCase().includes(q) || (it.part_brand || '').toLowerCase().includes(q) || (it.notes || '').toLowerCase().includes(q) || getItemBrands(it).some(b => b.toLowerCase().includes(q)) || getPartBrands(it).some(b => b.toLowerCase().includes(q))));
      };

      const saveRecent = () => {
        try { localStorage.setItem(K_RECENT, JSON.stringify(recentQ)); } catch (_) {}
      };

      const pushRecent = (q) => {
        const clean = String(q || '').trim(); if (clean.length < 2) return;
        recentQ = [clean, ...recentQ.filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
        saveRecent();
      };

      // Daftar merek untuk filter: daftar resmi ditambah merek yang benar-benar tersimpan di data pengguna,
      // supaya merek apa pun yang sudah ada tidak pernah hilang dari pilihan filter.
      const brandOptions = () => {
        const seen = new Map(BRANDS.map(b => [brandKey(b), b]));
        items.forEach(it => getItemBrands(it).forEach(b => { const k = brandKey(b); if (b && !seen.has(k)) seen.set(k, b); }));
        return [...seen.values()];
      };

      const renderChips = () => {
        // Riwayat pencarian: setiap item bisa dipakai lagi atau dihapus sendiri.
        const recentOut = [];
        if (recentQ.length) {
          recentOut.push('<div class="recent-head"><span class="chip-lbl">Pencarian Terakhir</span><button class="recent-clear-btn" type="button" data-clear-recent>Hapus semua</button></div>');
          recentQ.forEach((q, i) => recentOut.push(
            `<span class="recent-chip"><button class="recent-query" type="button" data-qchip="${esc(q)}">${esc(q)}</button><button class="recent-remove" type="button" data-remove-recent="${i}" aria-label="Hapus pencarian ${esc(q)}" title="Hapus">&times;</button></span>`
          ));
        }
        $('chipsRow').innerHTML = recentOut.join('');
        $('chipsRow').classList.toggle('hidden', recentQ.length === 0);

        // Kategori dan merek sekarang berupa tombol yang langsung menerapkan filter.
        const activeCat = $('fCat').value;
        const activeBrand = $('fBrand').value;
        $('categoryButtons').innerHTML =
          `<button class="filter-option ${activeCat === 'ALL' ? 'active' : ''}" type="button" data-filter-cat="ALL" aria-pressed="${activeCat === 'ALL'}">Semua</button>` +
          CATS.map(c => `<button class="filter-option ${activeCat === c ? 'active' : ''}" type="button" data-filter-cat="${esc(c)}" aria-pressed="${activeCat === c}">${esc(c)}</button>`).join('');
        $('brandButtons').innerHTML =
          `<button class="filter-option ${activeBrand === 'ALL' ? 'active' : ''}" type="button" data-filter-brand="ALL" aria-pressed="${activeBrand === 'ALL'}">Semua</button>` +
          brandOptions().map(b => `<button class="filter-option ${activeBrand === b ? 'active' : ''}" type="button" data-filter-brand="${esc(b)}" aria-pressed="${activeBrand === b}">${esc(b)}</button>`).join('');
      };

      const closePopovers = () => { $('invPopover').classList.remove('open'); $('cartPopover').classList.remove('open'); invIdx = -1; cartIdx = -1; };
      const renderPopover = (popId, q, idx, mode) => {
        const pop = $(popId), term = String(q || '').trim().toLowerCase();
        if (!term) { pop.classList.remove('open'); return; }
        const matches = items.filter(it => it.name.toLowerCase().includes(term) || (it.sku || '').toLowerCase().includes(term) || (it.brand || '').toLowerCase().includes(term) || (it.part_brand || '').toLowerCase().includes(term) || getItemBrands(it).some(b => b.toLowerCase().includes(term)) || getPartBrands(it).some(b => b.toLowerCase().includes(term))).slice(0, 7);
        if (!matches.length) { pop.innerHTML = `<div class="pop-head"><span>Pencarian</span><span>0 hasil</span></div><div class="empty" style="padding:16px">Tidak ada barang cocok.</div>`; pop.classList.add('open'); return; }
        const showCost = mode !== 'CART' || cartMode === 'IN';
        pop.innerHTML = `<div class="pop-head"><span>Saran ${mode === 'CART' ? 'Kasir' : 'Inventaris'}</span><span>${matches.length} hasil &bull; Enter</span></div>` +
          matches.map((it, i) => `<button class="pop-item ${i === idx ? 'active' : ''}" type="button" data-mode="${mode}" data-id="${esc(it.id)}">
            <div class="pop-top"><div class="item-title item-name-wrap">${hl(it.name, q)}</div><span class="badge ${statusBadgeClass(statusOf(it))}">${it.qty} pcs · ${statusLabel(statusOf(it))}</span></div>
            <div class="pop-meta"><span class="pill pill-accent mono">${hl(it.sku, q)}</span><span>${esc(getItemBrands(it).join(' / ') || it.brand || '')}</span>${showCost ? `<span class="pop-cost num">Modal ${rp(it.buy_price)}</span>` : ''}<strong class="num" style="color:var(--text)">${rp(it.sell_price)}</strong></div>
          </button>`).join('');
        pop.classList.add('open');
      };

      const renderInventory = () => {
        let units = 0, ok = 0, low = 0, watch = 0, out = 0, cost = 0, sell = 0;
        for (const it of items) {
          units += it.qty; cost += it.qty * it.buy_price; sell += it.qty * it.sell_price;
          const s = statusOf(it); if (s === 'OUT') out++; else if (s === 'LOW') low++; else if (s === 'WATCH') watch++; else ok++;
        }
        const total = Math.max(1, items.length);
        const amanPct = items.length ? Math.round((ok / total) * 100) : 0;
        $('stockThresholdHint').textContent = `Default barang baru: menipis ≤${stockSettings.low} pcs · aman ≥${stockSettings.safe} pcs. Per barang bisa berbeda.`;
        $('kpiSku').textContent = items.length;
        $('kpiUnitsSub').textContent = `${units} pcs total`;
        $('kpiOk').textContent = ok;
        $('kpiLow').textContent = low + watch + out;
        $('kpiOutSub').textContent = `${low} menipis · ${watch} belum aman · ${out} habis`;
        $('kpiAsset').textContent = rp(cost);
        $('kpiMarginSub').textContent = `Margin: ${rp(sell - cost)}`;
        $('segOk').style.width = `${(ok / total) * 100}%`;
        $('segLow').style.width = `${((low + watch) / total) * 100}%`;
        $('segOut').style.width = `${(out / total) * 100}%`;
        $('healthText').textContent = `${amanPct}% aman`;
        $('healthRing').style.setProperty('--v4-ring-aman', `${amanPct}%`);

        const stVal = $('fStatus').value;
        document.querySelectorAll('[data-kpi]').forEach(tile => tile.classList.toggle('active-filter', tile.dataset.kpi === stVal));
        const filterCounts = { ALL: items.length, CRITICAL: low + watch + out, LOW: low, WATCH: watch, OUT: out };
        document.querySelectorAll('[data-stock-filter]').forEach(btn => {
          const active = btn.dataset.stockFilter === stVal;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
          const count = btn.querySelector('[data-filter-count]');
          if (count) count.textContent = filterCounts[btn.dataset.stockFilter] ?? 0;
        });
        const activeLabel = $('stockActiveFilterLabel');
        if (activeLabel) activeLabel.textContent = ({ ALL: 'Semua barang', CRITICAL: 'Perlu perhatian', LOW: 'Stok menipis', WATCH: 'Belum aman', OUT: 'Stok habis' })[stVal] || 'Filter aktif';

        const SEARCH_CARD_LIMIT = 80;   // batasi kartu yang digambar agar HP tetap lancar pada stok ribuan
        const qRaw = $('qInput').value.trim();
        $('qClearBtn').classList.toggle('hidden', qRaw.length === 0);
        const filtered = getFiltered();
        $('metaCount').textContent = `Menampilkan ${filtered.length} dari ${items.length} item`;
        // Jelaskan bila daftar ini sedang disaring oleh kriteria yang tidak terlihat dari tab Stok,
        // supaya jumlah baris yang sedikit tidak terbaca sebagai daftar yang macet.
        const filterNote = stockFilterNoteText(qRaw, $('fCat').value, $('fBrand').value);
        $('stockFilterNoteText').textContent = filterNote ? `Daftar ini ikut disaring kriteria dari tab Cari: ${filterNote}.` : '';
        $('stockFilterNote').classList.toggle('hidden', filterNote.length === 0);
        $('emptyState').classList.toggle('hidden', filtered.length > 0);
        const hasSearchCriteria = Boolean(qRaw || $('fCat').value !== 'ALL' || $('fBrand').value !== 'ALL' || $('fStatus').value !== 'ALL');
        $('searchCount').textContent = hasSearchCriteria ? `${filtered.length} hasil${qRaw ? ` untuk “${qRaw}”` : ' sesuai filter'}${filtered.length > SEARCH_CARD_LIMIT ? ` · menampilkan ${SEARCH_CARD_LIMIT} teratas, persempit kata kunci` : ''}` : `${items.length} produk tersedia untuk dicari`;
        $('searchEmpty').classList.toggle('hidden', hasSearchCriteria && filtered.length > 0);
        $('searchEmpty').textContent = !hasSearchCriteria ? 'Mulai dengan mengetik nama barang, SKU, atau merek.' : (filtered.length ? '' : 'Tidak ada barang yang cocok. Coba kata kunci atau filter lain.');
        $('searchResults').innerHTML = hasSearchCriteria ? filtered.slice(0, SEARCH_CARD_LIMIT).map(it => {
          const s = statusOf(it);
          return `<article class="search-result-card"><div class="search-result-top"><div class="item-name-wrap"><h3>${hl(it.name, qRaw)}</h3><span class="search-result-sku mono">${hl(it.sku, qRaw)}</span></div><span class="badge ${statusBadgeClass(s)}">${statusLabel(s)} · ${it.qty} pcs</span></div><div class="search-result-tags"><span class="pill">${esc(it.category)}</span>${[...getItemBrands(it), ...getPartBrands(it)].map(b => `<span class="pill">${esc(b)}</span>`).join('')}</div><div class="search-result-foot"><div class="search-prices"><div><span>Harga modal</span><strong class="num harga-modal">${rp(it.buy_price)}</strong></div><div><span>Harga jual</span><strong class="num harga-jual">${rp(it.sell_price)}</strong></div></div><button class="btn btn-sm btn-soft" type="button" data-search-manage="${esc(it.id)}">Kelola Stok</button></div></article>`;
        }).join('') : '';
        // Baris tabel dan kartu folder memakai penanda yang sama (data-row-id) supaya hitungan baris,
        // sorotan "Kelola Stok", dan uji yang sudah ada tetap bekerja di kedua mode.
        const barisBarang = (it) => {
          const s = statusOf(it);
          return `<tr data-row-id="${esc(it.id)}">
            <td class="td-name"><div class="item-title item-name-wrap">${hl(it.name, qRaw)}</div><div class="item-sub mono item-name-wrap">${hl(it.sku, qRaw)}${it.notes ? ' &bull; ' + esc(it.notes) : ''}</div></td>
            <td class="td-tags"><span class="pill">${esc(it.category)}</span>${[...getItemBrands(it), ...getPartBrands(it)].map(b => `<span class="pill">${esc(b)}</span>`).join('')}</td>
            <td class="td-prices text-right num harga-modal" data-harga="modal-baris"><span class="m-lbl">Modal: </span>${rp(it.buy_price)}</td>
            <td class="td-prices text-right num harga-jual" data-harga="jual-baris" style="font-weight:700"><span class="m-lbl">Jual: </span>${rp(it.sell_price)}</td>
            <td class="td-qty text-center"><div class="stepper"><button class="step-btn" type="button" data-act="dec" data-id="${esc(it.id)}">&minus;</button><span class="step-val num">${it.qty}</span><button class="step-btn" type="button" data-act="inc" data-id="${esc(it.id)}">+</button></div></td>
            <td class="td-status text-center"><span class="badge ${statusBadgeClass(s)}">${statusLabel(s)}</span><small class="threshold-note">Aman ≥${thresholdSafe(it)} · tipis ≤${thresholdLow(it)}</small></td>
            <td class="td-act text-right"><div class="row-acts">
              <button class="ico-btn" type="button" data-act="cart" data-id="${esc(it.id)}" title="Kasir">+</button>
              <button class="ico-btn" type="button" data-act="edit" data-id="${esc(it.id)}" title="Edit">&#9998;</button>
              <button class="ico-btn del" type="button" data-act="del" data-id="${esc(it.id)}" title="Hapus">&#128465;</button>
            </div></td>
          </tr>`;
        };
        const kartuBarangFolder = (it) => {
          const s = statusOf(it);
          return `<article class="folder-item" data-folder-item data-row-id="${esc(it.id)}">
            <div class="folder-item-head"><div class="item-name-wrap"><div class="folder-item-nama">${hl(it.name, qRaw)}</div><span class="folder-item-sku mono">${hl(it.sku, qRaw)}</span></div><span class="badge ${statusBadgeClass(s)}">${statusLabel(s)}</span></div>
            <div class="folder-item-meta"><span class="pill harga-modal">Modal ${rp(it.buy_price)}</span><span class="pill harga-jual">Jual ${rp(it.sell_price)}</span>${[...getItemBrands(it), ...getPartBrands(it)].map(b => `<span class="pill">${esc(b)}</span>`).join('')}<span class="item-sub">${Number(it.qty) || 0} pcs &bull; aman ≥${thresholdSafe(it)} &bull; tipis ≤${thresholdLow(it)}</span></div>
            <div class="folder-item-foot"><div class="stepper"><button class="step-btn" type="button" data-act="dec" data-id="${esc(it.id)}">&minus;</button><span class="step-val num">${it.qty}</span><button class="step-btn" type="button" data-act="inc" data-id="${esc(it.id)}">+</button></div><div class="row-acts">
              <button class="ico-btn" type="button" data-act="cart" data-id="${esc(it.id)}" title="Kasir">+</button>
              <button class="ico-btn" type="button" data-act="edit" data-id="${esc(it.id)}" title="Edit">&#9998;</button>
              <button class="ico-btn del" type="button" data-act="del" data-id="${esc(it.id)}" title="Hapus">&#128465;</button>
            </div></div>
          </article>`;
        };
        // Dua cara membaca daftar yang sama: folder per kategori (bawaan) atau tabel datar.
        const modeFolder = stockViewMode !== 'tabel';
        // Hindari kerja O(n) membangun grup kategori ketika mode tabel aktif.
        const grupFolder = modeFolder ? folderKategoriBarang(filtered, CATS) : [];
        $('stockFolders').innerHTML = modeFolder ? grupFolder.map((g, i) => {
          const terbuka = !folderTertutup.has(g.nama);
          const totalPcs = g.barang.reduce((a, x) => a + (Number(x.qty) || 0), 0);
          return `<section class="folder-group${terbuka ? ' terbuka' : ''}" role="listitem">
            <button class="folder-head" type="button" data-folder="${esc(g.nama)}" aria-expanded="${terbuka ? 'true' : 'false'}" aria-controls="folderIsi-${i}">
              <svg class="folder-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
              ${ikonFolderSvg(g.nama)}
              <span class="folder-teks"><span class="folder-nama">${esc(g.nama)}</span><span class="folder-rinci">${g.jumlah} barang &bull; ${totalPcs} pcs</span></span>
              <span class="folder-jumlah num">${g.jumlah}</span>
            </button>
            <div class="folder-isi" id="folderIsi-${i}">${terbuka ? g.barang.map(kartuBarangFolder).join('') : ''}</div>
          </section>`;
        }).join('') : '';
        $('tbody').innerHTML = modeFolder ? '' : filtered.map(barisBarang).join('');
        // Telusuri pilihan tampilan: mana yang aktif jelas terlihat, dan tombol buka/tutup semua
        // hanya berguna di mode folder sehingga ikut disembunyikan di mode tabel.
        [['stockViewFolder', modeFolder], ['stockViewTable', !modeFolder]].forEach(([id, aktif]) => {
          const btn = $(id);
          btn.classList.toggle('active', aktif);
          btn.setAttribute('aria-pressed', aktif ? 'true' : 'false');
        });
        $('stockTableWrap').classList.toggle('hidden', modeFolder);
        $('stockFolders').classList.toggle('hidden', !modeFolder || filtered.length === 0);
        $('folderToggleAll').classList.toggle('hidden', !modeFolder || filtered.length === 0);
        // Tombol yang sama dipakai untuk dua arah aksi, jadi warnanya ikut arah aksinya: merah saat
        // akan menutup semua folder, hijau saat akan membuka semuanya.
        const tombolSemua = $('folderToggleAll');
        const akanMembuka = grupFolder.some(g => folderTertutup.has(g.nama));
        tombolSemua.textContent = akanMembuka ? 'Buka semua' : 'Tutup semua';
        tombolSemua.classList.toggle('buka-semua', akanMembuka);
        tombolSemua.classList.toggle('tutup-semua', !akanMembuka);
        renderChips();
      };

      const renderCart = () => {
        $('cartPick').innerHTML = '<option value="">+ Pilih barang dari daftar...</option>' + items.map(it => `<option value="${esc(it.id)}">${esc(it.sku)} — ${esc(it.name)} (${it.qty})</option>`).join('');
        $('scanClearBtn').classList.toggle('hidden', $('scanInput').value.trim().length === 0);
        const totQty = cart.reduce((a, c) => a + c.qty, 0);
        [$('railBadge'), $('mobBadge')].forEach(b => { b.textContent = totQty; b.classList.toggle('hidden', totQty === 0); });
        $('checkoutBtn').disabled = cart.length === 0;
        $('sumMode').textContent = cartMode === 'OUT' ? 'Keluar / Jual' : 'Masuk / Restock';
        let cost = 0, sell = 0;
        $('cartEmpty').classList.toggle('hidden', cart.length > 0);
        $('cartList').innerHTML = cart.map(c => {
          const it = items.find(x => x.id === c.id); if (!it) return '';
          const up = cartMode === 'OUT' ? it.sell_price : it.buy_price;
          cost += c.qty * it.buy_price; sell += c.qty * it.sell_price;
          return `<div class="cart-row">
            <div><div class="item-title item-name-wrap">${esc(it.name)}</div><div class="item-sub mono">${esc(it.sku)} &bull; ${rp(up)} / pcs</div><div class="item-sub cart-stock">Stok saat ini: <strong>${Number(it.qty) || 0}</strong> pcs</div></div>
            <div class="cart-bottom"><strong class="num" style="color:var(--accent)">Subtotal: ${rp(up * c.qty)}</strong><div class="stepper"><button class="step-btn" type="button" data-ca="dec" data-id="${esc(c.id)}">&minus;</button><span class="step-val num">${c.qty}</span><button class="step-btn" type="button" data-ca="inc" data-id="${esc(c.id)}">+</button><button class="ico-btn del" type="button" data-ca="rem" data-id="${esc(c.id)}">&times;</button></div></div>
          </div>`;
        }).join('');
        $('sumQty').textContent = `${cart.length} item (${totQty} pcs)`;
        $('sumCost').textContent = rp(cost);
        $('sumMargin').textContent = cartMode === 'OUT' ? rp(sell - cost) : '-';
        $('sumTotal').textContent = rp(cartMode === 'OUT' ? sell : cost);
      };

      const renderAnalytics = () => {
        const map = {};
        items.forEach(it => {
          if (!map[it.category]) map[it.category] = { qty: 0, asset: 0, margin: 0 };
          map[it.category].qty += it.qty;
          map[it.category].asset += it.qty * it.buy_price;
          map[it.category].margin += it.qty * (it.sell_price - it.buy_price);
        });
        const maxA = Math.max(1, ...Object.values(map).map(v => v.asset));
        $('catBars').innerHTML = CATS.map(c => {
          const d = map[c] || { qty: 0, asset: 0, margin: 0 };
          return `<div class="bar-row"><div class="bar-head"><span>${esc(c)} (${d.qty} pcs)</span><span class="num">${rp(d.asset)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${Math.round(d.asset / maxA * 100)}%"></div></div><div class="bar-sub"><span>Modal tertanam</span><span class="num" style="color:var(--ok)">Margin potensial: ${rp(d.margin)}</span></div></div>`;
        }).join('');

        const critical = items.filter(it => statusOf(it) !== 'OK');
        const plan = critical.map(it => {
          const target = thresholdSafe(it);
          const need = Math.max(0, target - Number(it.qty || 0));
          return { it, target, need, spend: need * Number(it.buy_price || 0), out: Number(it.qty || 0) <= 0 };
        }).filter(x => x.need > 0).sort((a,b) => Number(b.out)-Number(a.out) || b.need-a.need || b.spend-a.spend);
        const totalUnits = plan.reduce((sum,x)=>sum+x.need,0);
        const totalSpend = plan.reduce((sum,x)=>sum+x.spend,0);
        $('smartRestockPcs').textContent = `${totalUnits} pcs`;
        $('smartRestockCost').textContent = rp(totalSpend);
        $('smartCriticalCount').textContent = `${critical.length} item`;
        if (!items.length) {
          $('smartSignalBadge').textContent = 'MENUNGGU DATA STOK';
          $('smartHeadline').textContent = 'Tambahkan stok untuk mulai dianalisis';
          $('smartNarrative').textContent = 'Dashboard akan menghitung kesehatan stok dan kebutuhan top-up dari data barang yang kamu masukkan.';
        } else if (critical.some(it => statusOf(it) === 'OUT')) {
          const outCount = critical.filter(it => statusOf(it) === 'OUT').length;
          $('smartSignalBadge').textContent = 'PERLU TINDAKAN';
          $('smartHeadline').textContent = `${outCount} SKU habis, prioritaskan pengisian`;
          $('smartNarrative').textContent = `Rencana top-up ${totalUnits} pcs agar stok kembali mencapai batas aman membutuhkan estimasi modal ${rp(totalSpend)}.`;
        } else if (critical.length) {
          $('smartSignalBadge').textContent = 'PANTAU STOK';
          $('smartHeadline').textContent = `${critical.length} SKU belum mencapai batas aman`;
          $('smartNarrative').textContent = `Pertimbangkan top-up ${totalUnits} pcs agar kembali ke stok aman; estimasi modal ${rp(totalSpend)}.`;
        } else {
          $('smartSignalBadge').textContent = 'KONDISI TERJAGA';
          $('smartHeadline').textContent = 'Semua SKU sudah mencapai batas aman';
          $('smartNarrative').textContent = 'Belum ada kebutuhan top-up berdasarkan ambang stok minimum yang tersimpan.';
        }
        $('lowList').innerHTML = plan.length ? plan.slice(0,6).map(({it,target,need,spend,out}) => `<div class="list-row restock-row"><div style="min-width:0;flex:1"><div class="item-title item-name-wrap">${esc(it.name)}</div><div class="item-sub mono">${esc(it.sku)} · perlu +${need} pcs${out ? ' · stok habis' : ''}</div><div class="restock-cost">Estimasi modal: ${rp(spend)}</div></div><span class="badge ${out ? 'out' : 'low'}">${it.qty} / ${target} pcs</span></div>`).join('') : '<div class="empty">Tidak ada restock prioritas, semua stok berada di atas batas minimum.</div>';
        if (plan.length > 6) $('lowList').insertAdjacentHTML('beforeend', `<div class="restock-more">+ ${plan.length - 6} SKU prioritas lainnya</div>`);

        const topCategory = Object.entries(map).sort((a,b)=>b[1].asset-a[1].asset)[0];
        if (topCategory) {
          $('smartNarrative').textContent += ` Modal stok terbesar saat ini ada di kategori ${topCategory[0]} (${rp(topCategory[1].asset)}).`;
          $('catBars').setAttribute('aria-label', `Kategori dengan modal stok terbesar saat ini: ${topCategory[0]}, ${rp(topCategory[1].asset)}`);
        }
      };

      const getFilteredLogs = () => {
        const f = $('logFilter').value, q = $('logSearch').value.trim().toLowerCase();
        return logs.filter(l => (f === 'ALL' || l.kind === f) && (!q || l.text.toLowerCase().includes(q) || l.ts.toLowerCase().includes(q)));
      };
      const renderLogs = () => {
        const list = getFilteredLogs();
        $('logEmpty').classList.toggle('hidden', list.length > 0);
        $('logList').innerHTML = list.map(l => `<div class="list-row"><span class="dot ${esc(l.dot)}"></span><div style="min-width:0;flex:1"><div class="item-name-wrap" style="font-weight:600">${esc(l.text)}</div><div class="mono" style="font-size:11px;color:var(--muted)">${esc(l.ts)} &bull; ${esc(l.kind)}</div></div></div>`).join('');
      };

      const renderAll = (options = {}) => { if (!options.skipSave) save(); renderInventory(); renderCart(); renderAnalytics(); renderLogs(); if (typeof renderSmartStockHealth === 'function') renderSmartStockHealth(); };

      // Perubahan pada tab/aplikasi lain disinkronkan otomatis, terutama saat layar Kasir sedang terbuka.
      window.addEventListener('storage', (event) => {
        if (event.newValue === null) forgetSavedData(event.key);
        if (event.key !== K_ITEMS) return;
        let updatedItems;
        try {
          updatedItems = event.newValue === null ? SEED.map(item => ({ ...item })) : JSON.parse(event.newValue);
        } catch (_) { return; }
        if (!Array.isArray(updatedItems) || updatedItems.some(item => !item || typeof item !== 'object' || item.id === undefined)) return;
        normalizeStockNumbers(updatedItems);
        items = updatedItems;
        const knownIds = new Set(items.map(item => item.id));
        cart = cart.filter(line => knownIds.has(line.id));
        renderAll();
      });
