// State aplikasi dan fungsi bantu (toast, simpan, modal, log)
// Dimuat berurutan oleh index.html (skrip biasa, bukan modul, agar bisa dibuka langsung dari berkas).
      let storeName = 'Toko Sparepart';
      let stockSettings = { ...STOCK_SETTINGS_DEFAULT };
      let selectedReceiptFiles = [];
      let photoOcrTexts = [];
      let items = [], logs = [], cart = [], cartMode = 'OUT', prevItems = [], recentQ = [];
      let expScope = 'ALL', confirmFn = null, toastTimer = null, invIdx = -1, cartIdx = -1;

      const $ = (id) => document.getElementById(id);
      const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
      const rp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
      const slugify = (s) => String(s || 'toko').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'toko';

      const hl = (text, q) => {
        const raw = String(text ?? ''), term = String(q ?? '').trim();
        if (!term) return esc(raw);
        const re = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
        return raw.split(re).map((p, i) => (i % 2 === 1 ? `<mark class="hl">${esc(p)}</mark>` : esc(p))).join('');
      };

      const toast = (msg) => {
        const el = $('toast'); el.textContent = msg; el.classList.add('show');
        clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
      };

      const save = () => {
        try { localStorage.setItem(K_ITEMS, JSON.stringify(items)); localStorage.setItem(K_STORE, storeName); localStorage.setItem(K_STOCK_SETTINGS, JSON.stringify(stockSettings)); } catch (_) {}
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

