// Geser antar tab (swipe) dengan animasi halus dan modern: berlaku untuk HP layar kecil/besar, tablet,
// dan desktop, termasuk sentuh, tetikus, dan trackpad dua jari. Berkas ini hanya MENAMBAH perilaku: tidak
// menyentuh perhitungan stok, kasir, tombol, atau isian, dan tidak pernah menghalangi scroll vertikal.
//
// Cara kerjanya (dua fase, supaya terasa seperti aplikasi ponsel zaman sekarang):
//   1) Saat jari/penunjuk bergerak mendatar, kolom utama MENGIKUTI posisi jari (transform + sedikit
//      meredup). Setelah melewati jarak bebas, tarikan diberi redaman supaya konten tidak terbang jauh.
//      Pil indikator di navigasi bawah ikut meluncur sebanding jarak geser.
//   2) Saat dilepas, kalau niatnya jelas (jarak cukup atau geseran cepat/flick) konten lama meluncur
//      keluar searah jari, tab baru masuk dari sisi seberang, dan halaman kembali ke atas. Kalau belum
//      cukup, konten kembali ke tempatnya dengan lembut (bukan menyentak).
// Semua animasi hanya memakai transform/opacity (murah di GPU, tidak memicu perhitungan ulang tata letak),
// dimatikan saat prefers-reduced-motion, dan pada layar kecil/sedang tetap ringan karena tanpa efek blur.
//
// Catatan penting untuk HP: browser hanya mengirimkan gerakan mendatar kalau kawasan utama sudah
// "memesan" sumbu mendatar lewat touch-action: pan-y (lihat www/css/styles.css dan SWIPE_TOUCH_ACTION).
// Tanpa itu Chrome/Android membatalkan gestur (pointercancel) begitu jari bergeser mendatar, sehingga
// geser antar tab tidak pernah jalan di HP walau di desktop terlihat normal.
//
// Wilayah yang memang bisa digeser mendatar (tabel lebar di layar besar, baris chip merek, tabel preview)
// TIDAK dikecualikan secara buta. Aturannya mengikuti kebiasaan aplikasi modern: selama wilayah itu masih
// bisa bergeser ke arah jari, ia yang bergeser (tab tidak pindah); begitu wilayah itu sudah mentok di tepi,
// geseran diteruskan menjadi pindah tab. Dengan begitu menyapu daftar stok tetap membuka tab sebelah,
// sedangkan menggeser baris chip tetap menggulir baris chip.
//
// Kalau wilayah itu masih bisa bergeser, pemilik gesturnya adalah wilayah tersebut: browser yang
// menggulirnya, dan kita sengaja tidak ikut campur. Kalau wilayah itu sudah mentok di tepi, gestur diambil
// alih berkas ini (touchmove non-pasif memanggil preventDefault) sehingga peramban tidak membatalkan gestur
// (pointercancel) dan tab tetap bisa dipindah dari atas tabel lebar sekali pun.
//
// Setelah tab berpindah, klik yang menyusul (mis. jari masih menempel di tombol) dibatalkan selama masa
// tenggang singkat supaya tidak ada tombol yang ikut tertekan. Dua batasnya penting: pembatalan hanya
// dipasang bila geseran itu benar-benar berpindah tab, dan klik di luar kolom utama (navigasi bawah & rail)
// selalu diteruskan, karena di sanalah orang memang menekan tab.
//
// Bagian murni (swipeIsHorizontal, swipeAxisLock, swipeTriggerPx, swipeDecide, swipeFollow, swipeEdges,
// swipeOrderOf, swipeNeighbor, swipeNeedsClickGuard) dipisah agar bisa diuji tanpa DOM (tests/swipe-tabs.test.js).

const SWIPE_MIN_PX = 56;              // jarak geser paling pendek untuk dianggap swipe (HP kecil)
const SWIPE_TRIGGER_RATIO = 0.17;     // atau 17% lebar layar, supaya di layar besar tidak terlalu sensitif
const SWIPE_TRIGGER_MAX_PX = 140;     // batas atas agar layar lebar tetap nyaman
const SWIPE_SLOP_PX = 10;             // ambang kecil sebelum arah gerakan ditentukan
const SWIPE_ANGLE_RATIO = 1.2;        // horizontal harus 1,2x lebih jauh dari vertikal, supaya scroll tetap aman
const SWIPE_LOCK_RATIO = 1.6;         // saat awal gerakan harus lebih tegas lagi, agar tarikan miring tetap jadi scroll
const SWIPE_FLICK_MIN_PX = 26;        // geseran cepat: jarak minimum supaya tetap dianggap sengaja
const SWIPE_FLICK_VELOCITY = 0.45;    // geseran cepat: kecepatan minimum (px/ms)
const SWIPE_FOLLOW_FREE_RATIO = 0.32;   // mengikuti jari penuh sampai 32% lebar layar
const SWIPE_FOLLOW_FREE_MIN_PX = 110;
const SWIPE_FOLLOW_CAP_RATIO = 0.12;    // lalu diberi redaman dengan batas tambahan 12% lebar layar
const SWIPE_FOLLOW_CAP_MIN_PX = 42;
const SWIPE_EDGE_PX = 2;              // toleransi "sudah di tepi" untuk wilayah yang bisa digeser mendatar
const SWIPE_SETTLE_MS = 210;          // konten kembali ke tempatnya saat geseran belum cukup
const SWIPE_OUT_MS = 150;             // konten lama meluncur keluar
const SWIPE_IN_MS = 210;              // tab baru masuk
const SWIPE_WHEEL_MIN_PX = 34;        // akumulasi geser trackpad dua jari
const SWIPE_WHEEL_GAP_MS = 380;       // jeda yang memutus satu gerakan trackpad
// Kawasan utama memesan sumbu mendatar untuk aplikasi, sedangkan scroll vertikal dan cubit-zoom tetap
// milik browser. Dipasang dari berkas ini juga (bukan hanya CSS) supaya perilakunya tetap benar walau CSS
// tertinggal di cache, dan supaya bisa diuji tanpa peramban.
const SWIPE_TOUCH_ACTION = 'pan-y pinch-zoom';
const SWIPE_CLICK_GUARD_MS = 450;     // klik yang menyusul setelah geser mendatar dibatalkan selama ini
const SWIPE_RAIL_ORDER = ['viewDashboard', 'viewSearch', 'viewStock', 'viewSuggestions', 'viewCart', 'viewLogs', 'viewSettings'];
const SWIPE_TAB_ORDER = ['viewSearch', 'viewStock', 'viewDashboard', 'viewCart', 'viewSettings'];

// Gerakan ini horizontal (bukan scroll vertikal)? Dipakai juga saat awal gerakan, jadi ambangnya kecil.
const swipeIsHorizontal = (dx, dy) => Math.abs(dx) >= SWIPE_SLOP_PX && Math.abs(dx) >= Math.abs(dy) * SWIPE_ANGLE_RATIO;
// Arah gerakan saat awal: 'h' = geser tab, 'v' = biarkan scroll, '' = belum jelas (masih di bawah ambang).
// Tarikan yang miring (mis. daftar ditarik ke bawah sambil sedikit menyamping) tetap dianggap scroll.
const swipeAxisLock = (dx, dy) => {
  const x = Math.abs(Number(dx) || 0), y = Math.abs(Number(dy) || 0);
  if (x < SWIPE_SLOP_PX && y < SWIPE_SLOP_PX) return '';
  return x >= SWIPE_SLOP_PX && x >= y * SWIPE_LOCK_RATIO ? 'h' : 'v';
};
// Jarak minimum sebelum tab benar-benar berpindah: 17% lebar layar, dijepit antara 56 px dan 140 px.
const swipeTriggerPx = width => Math.min(SWIPE_TRIGGER_MAX_PX, Math.max(SWIPE_MIN_PX, (Number(width) || 0) * SWIPE_TRIGGER_RATIO));
// Hasil gerakan: 1 = tab berikutnya (geser ke kiri), -1 = tab sebelumnya, 0 = bukan swipe tab.
// Geseran cepat (flick) juga dihitung sebagai niat pindah tab walau jaraknya belum mencapai ambang.
const swipeDecide = (dx, dy, width, vx) => {
  if (!swipeIsHorizontal(dx, dy)) return 0;
  const x = Number(dx) || 0, v = Number(vx) || 0;
  const far = Math.abs(x) >= swipeTriggerPx(width);
  const flick = Math.abs(x) >= SWIPE_FLICK_MIN_PX && Math.abs(v) >= SWIPE_FLICK_VELOCITY && (v > 0) === (x > 0);
  return far || flick ? (x < 0 ? 1 : -1) : 0;
};
// Konten mengikuti jari sampai jarak bebas, setelah itu diberi redaman (tidak pernah terbang jauh).
const swipeFollow = (dx, width) => {
  const x = Number(dx) || 0, w = Number(width) || 0, a = Math.abs(x);
  const free = Math.max(SWIPE_FOLLOW_FREE_MIN_PX, w * SWIPE_FOLLOW_FREE_RATIO);
  const cap = Math.max(SWIPE_FOLLOW_CAP_MIN_PX, w * SWIPE_FOLLOW_CAP_RATIO);
  if (a <= free) return x;
  const eased = cap * (1 - 1 / (1 + (a - free) / cap));
  return (x < 0 ? -1 : 1) * (free + eased);
};
// Wilayah yang bisa digeser mendatar (mis. tabel lebar) masih punya sisa geseran?
const swipeScrollable = d => !!d && Number(d.scrollWidth) - Number(d.clientWidth) > 8;
// Wilayah itu sudah mentok di tepi ke arah gerakan? (dx < 0 = jari ke kiri = perlu geser ke kanan)
const swipeAtEdge = (d, dx) => {
  const max = Math.max(0, Number(d.scrollWidth) - Number(d.clientWidth));
  const at = Math.max(0, Math.min(max, Number(d.scrollLeft) || 0));
  return dx < 0 ? at >= max - SWIPE_EDGE_PX : at <= SWIPE_EDGE_PX;
};
// Biarkan wilayah itu yang bergeser (jangan pindah tab) selama masih ada sisa geseran ke arah jari.
const swipeBlocksScroll = (scrollers, dx) => (Array.isArray(scrollers) ? scrollers : []).some(d => swipeScrollable(d) && !swipeAtEdge(d, dx));
// Urutan tab yang aktif dipakai: rail (layar lebar) atau bottom-nav (HP); jatuh ke daftar bawaan bila kosong.
const swipeOrderOf = (navViews, fallback) => {
  const clean = list => (Array.isArray(list) ? list : []).filter((v, i, arr) => typeof v === 'string' && v && arr.indexOf(v) === i);
  const nav = clean(navViews);
  return nav.length ? nav : clean(fallback);
};
// Tab tetangga pada urutan tersebut; '' bila sudah di ujung (tidak memutar).
const swipeNeighbor = (order, current, step) => {
  const list = Array.isArray(order) ? order : [];
  if (step !== 1 && step !== -1) return '';                  // arah tidak jelas: tidak memindah tab
  const i = list.indexOf(current), j = i + step;
  return i < 0 || !list[j] ? '' : list[j];
};

// Pembatalan klik hanya perlu dipasang bila geseran itu benar-benar berpindah tab. Geseran yang kembali
// ke tempat semula (belum sampai ambang) tidak boleh menelan klik berikutnya, karena tombol jadi terasa
// "nyangkut" selama masa tenggang. Dipisah sebagai fungsi murni supaya bisa diuji tanpa DOM.
const swipeNeedsClickGuard = step => step === 1 || step === -1;

(() => {
  try {
    const doc = typeof document === 'undefined' ? null : document;
    if (!doc || typeof doc.addEventListener !== 'function') return;
    const main = doc.querySelector('main.main-col');
    if (!main || typeof main.addEventListener !== 'function') return;
    const clock = () => { try { return performance.now(); } catch (_) { return Date.now(); } };
    const raf = fn => { try { return requestAnimationFrame(fn); } catch (_) { fn(); return 0; } };

    // Sumbu mendatar dipesan untuk aplikasi; tanpa ini gestur dibatalkan browser di HP.
    try { main.style.touchAction = SWIPE_TOUCH_ACTION; } catch (_) {}

    // Klik yang menyusul setelah geser mendatar dibatalkan supaya tombol di bawah jari tidak ikut tertekan.
    // Pengecualian: apa pun di luar kolom utama (navigasi bawah & rail tab) selalu diteruskan, sebab klik di
    // sana memang niat memindah tab. Tanpa pengecualian ini, satu geseran membuat tab terasa tidak merespons.
    let clickGuardUntil = 0;
    const clickGuard = e => {
      if (clock() > clickGuardUntil) return;
      const target = e && e.target;
      // Dikecualikan lebih dulu dan tanpa menghabiskan masa tenggang: ketukan tab di navigasi bawah tetap
      // sampai ke tujuannya, sementara klik nyasar berikutnya di kolom utama masih ikut dibatalkan.
      if (target && typeof main.contains === 'function' && !main.contains(target)) return;
      clickGuardUntil = 0;
      try { e.stopPropagation(); } catch (_) {}
      try { e.preventDefault(); } catch (_) {}
    };
    try { doc.addEventListener('click', clickGuard, true); } catch (_) {}

    const reduceMotion = () => { try { return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
    const viewWidth = () => (typeof window.innerWidth === 'number' ? window.innerWidth : 0);
    const viewsFrom = sel => { try { const list = doc.querySelectorAll(sel); return list && list.length ? Array.prototype.map.call(list, b => (b && b.getAttribute ? b.getAttribute('data-view') : '')) : []; } catch (_) { return []; } };
    const order = () => (viewWidth() >= 960
      ? swipeOrderOf(viewsFrom('.rail [data-view]'), SWIPE_RAIL_ORDER)
      : swipeOrderOf(viewsFrom('.bottom-nav [data-view]'), SWIPE_TAB_ORDER));
    const currentView = () => { try { const v = doc.querySelector('.view.active'); return v && typeof v.id === 'string' ? v.id : ''; } catch (_) { return ''; } };
    const modalOpen = () => { try { return !!doc.querySelector('.backdrop.open'); } catch (_) { return false; } };

    // Isian dan wilayah yang tampil sendiri (modal, popover, navigasi) tidak boleh memulai geser.
    // Tombol dan tautan sengaja TIDAK dikecualikan: di HP hampir seluruh layar tertutup kartu/tombol, dan
    // kalau tombol dikecualikan geser nyaris tidak bisa dipakai. Penekanan yang tidak sengaja dicegah
    // dengan membatalkan klik setelah geser mendatar (lihat CLICK GUARD di bawah).
    const SKIP = 'input,textarea,select,[contenteditable="true"],[data-swipe-ignore],.popover,.modal,.backdrop,.bottom-nav,.rail,.label-grid';
    const blockedStatic = el => { try { return !!(el && typeof el.closest === 'function' && el.closest(SKIP)); } catch (_) { return false; } };
    // Wilayah di dalam kawasan utama yang punya gulir mendatar sendiri (tabel lebar, baris chip, preview).
    const hScrollers = el => {
      const out = [];
      try {
        for (let n = el; n && n !== main; n = n.parentElement) {
          const st = typeof getComputedStyle === 'function' ? getComputedStyle(n) : null;
          if (st && /auto|scroll/.test(st.overflowX || '')) out.push(n);
        }
      } catch (_) {}
      return out;
    };
    const scrollerInfo = list => (list || []).map(n => { try { return { scrollLeft: n.scrollLeft, scrollWidth: n.scrollWidth, clientWidth: n.clientWidth }; } catch (_) { return { scrollLeft: 0, scrollWidth: 0, clientWidth: 0 }; } });
    const blockedForWheel = el => blockedStatic(el) || scrollerInfo(hScrollers(el)).some(swipeScrollable);

    // ----- pil indikator tab (mengikuti tab aktif dan geseran jari) -----
    const nav = doc.querySelector('.bottom-nav');
    let pill = null;
    const tabNodes = () => { try { return nav && typeof nav.querySelectorAll === 'function' ? Array.prototype.slice.call(nav.querySelectorAll('.m-tab')) : []; } catch (_) { return []; } };
    const tabGeom = tab => {
      const w = Math.max(18, Math.round((Number(tab.offsetWidth) || 0) * 0.42));
      return { x: (Number(tab.offsetLeft) || 0) + ((Number(tab.offsetWidth) || 0) - w) / 2, w };
    };
    const ensurePill = () => {
      if (pill || !nav || typeof nav.insertBefore !== 'function' || typeof doc.createElement !== 'function') return pill;
      try {
        pill = doc.createElement('span');
        pill.className = 'nav-indicator';
        pill.setAttribute('aria-hidden', 'true');
        nav.insertBefore(pill, nav.firstChild);
      } catch (_) { pill = null; }
      return pill;
    };
    let syncedView = null, syncedShift = 0;
    // shift: -1..1 = seberapa jauh pil ikut bergerak ke tab tetangga selagi jari menyeret.
    const syncIndicator = shift => {
      const p = ensurePill();
      if (!p || !p.style) return;
      const tabs = tabNodes();
      let i = -1;
      for (let k = 0; k < tabs.length; k++) if (tabs[k].classList && tabs[k].classList.contains('active')) { i = k; break; }
      if (i < 0) return;
      const k = Math.max(0, Math.min(1, Math.abs(Number(shift) || 0)));
      const view = currentView(), key = view + '|' + Math.round(k * 100);
      if (key === syncedView) return;                                  // tidak ada perubahan: tidak menyentuh DOM
      syncedView = key;
      const from = tabGeom(tabs[i]);
      const to = k > 0 ? tabGeom(tabs[i + (shift > 0 ? 1 : -1)] || tabs[i]) : null;
      const x = to ? from.x + (to.x - from.x) * k : from.x;
      const w = to ? from.w + (to.w - from.w) * k : from.w;
      try {
        if (reduceMotion()) p.style.transition = 'none';
        p.style.width = Math.round(w) + 'px';
        p.style.transform = 'translate3d(' + Math.round(x) + 'px,0,0)';
      } catch (_) {}
    };
    let syncQueued = 0;
    const queueSync = () => {
      if (syncQueued) return;
      try { syncQueued = raf(() => { syncQueued = 0; syncIndicator(0); }); } catch (_) { syncQueued = 0; }
    };
    try {
      if (typeof MutationObserver === 'function' && typeof doc.querySelectorAll === 'function') {
        const mo = new MutationObserver(queueSync);
        const watchable = list => { try { Array.prototype.forEach.call(list || [], n => mo.observe(n, { attributes: true, attributeFilter: ['class'] })); } catch (_) {} };
        watchable(doc.querySelectorAll('.view'));
        watchable(tabNodes());
      }
      if (typeof window.addEventListener === 'function') {
        window.addEventListener('resize', queueSync);
        window.addEventListener('orientationchange', queueSync);
      }
      syncIndicator(0);
    } catch (_) {}

    const evt = (name, fn, opts) => { try { main.addEventListener(name, fn, opts); } catch (_) { try { main.addEventListener(name, fn); } catch (__) {} } };
    let outTimer = 0, settleTimer = 0;
    const clearTransform = () => { try { main.style.transform = ''; main.style.opacity = ''; main.style.transition = ''; main.style.willChange = ''; } catch (_) {} };
    // Animasi keluar yang dibatalkan (mis. jari menyentuh layar lagi) tidak boleh meninggalkan pil indikator
    // menggantung di antara dua tab; pil selalu dikembalikan ke tab yang masih aktif.
    const stopAnimation = () => { clearTimeout(outTimer); clearTimeout(settleTimer); outTimer = 0; settleTimer = 0; syncIndicator(0); };
    const toTop = () => { try { if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); } catch (_) { try { window.scrollTo(0, 0); } catch (__) {} } };

    // Tab baru masuk dari sisi yang berlawanan dengan arah geser (kelas CSS, jadi dijalankan GPU).
    const enterView = (id, step) => {
      if (reduceMotion()) return;
      const v = doc.getElementById ? doc.getElementById(id) : null;
      if (!v || !v.classList) return;
      const cls = step > 0 ? 'swipe-in-next' : 'swipe-in-prev';
      try {
        v.classList.remove('swipe-in-next', 'swipe-in-prev');
        void v.offsetWidth;                                              // ulangi animasi walau kelasnya sama
        v.classList.add(cls);
        settleTimer = setTimeout(() => { try { v.classList.remove(cls); } catch (_) {} }, SWIPE_IN_MS + 60);
      } catch (_) {}
    };
    // Pindah tab: konten lama meluncur keluar searah jari, tab baru masuk, indikator ikut disinkronkan.
    const goTo = step => {
      const next = swipeNeighbor(order(), currentView(), step);
      if (!next || typeof switchView !== 'function') return false;
      const swap = () => {
        clearTransform();
        try { switchView(next); } catch (_) { return; }
        enterView(next, step);
        syncIndicator(0);
        toTop();
      };
      if (reduceMotion()) { swap(); return true; }
      const out = Math.max(90, Math.round((viewWidth() || 0) * 0.42));
      try {
        main.style.willChange = 'transform, opacity';
        main.style.transition = 'transform ' + SWIPE_OUT_MS + 'ms cubic-bezier(.4,0,.2,1), opacity ' + SWIPE_OUT_MS + 'ms linear';
        main.style.transform = 'translate3d(' + (step > 0 ? -out : out) + 'px,0,0)';
        main.style.opacity = '0.2';
      } catch (_) {}
      clearTimeout(outTimer);
      outTimer = setTimeout(swap, SWIPE_OUT_MS);
      return true;
    };
    // Geseran yang belum cukup: konten kembali ke tempatnya dengan lembut, bukan menyentak.
    const settleBack = () => {
      if (reduceMotion()) { clearTransform(); syncIndicator(0); return; }   // kurangi gerak: kembali seketika, tanpa animasi
      try {
        main.style.willChange = 'transform, opacity';
        main.style.transition = 'transform ' + SWIPE_SETTLE_MS + 'ms cubic-bezier(.22,.61,.36,1), opacity ' + SWIPE_SETTLE_MS + 'ms linear';
        main.style.transform = 'translate3d(0,0,0)';
        main.style.opacity = '1';
      } catch (_) {}
      clearTimeout(settleTimer);
      settleTimer = setTimeout(clearTransform, SWIPE_SETTLE_MS + 30);
      syncIndicator(0);
    };

    // ----- sentuh & tetikus (pointer events; jatuh ke touch/mouse bila browser belum mendukung) -----
    let st = null;
    const paint = () => {
      if (st) st.raf = 0;
      if (!st || !st.lock) return;
      const w = viewWidth(), trigger = Math.max(1, swipeTriggerPx(w));
      const off = swipeFollow(st.want, w);
      const limit = Math.max(1, Math.abs(swipeFollow(1e7, w)));       // jarak terjauh yang bisa dicapai tarikan
      try {
        main.style.transform = 'translate3d(' + Math.round(off) + 'px,0,0)';
        main.style.opacity = String(1 - 0.16 * Math.min(1, Math.abs(off) / trigger));   // meredup sedikit: kesan halaman menjauh
      } catch (_) {}
      syncIndicator(-off / limit);                                   // pil ikut bergerak sebanding geseran jari
    };
    const queuePaint = () => { if (!st || st.raf) return; st.raf = raf(paint); };
    const onDown = e => {
      if (!e) return;
      if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
      if (modalOpen() || blockedStatic(e.target)) return;
      stopAnimation();
      clearTransform();
      const t = clock();
      st = { id: e.pointerId, x: Number(e.clientX) || 0, y: Number(e.clientY) || 0, lock: '', want: 0, lastDx: 0, lastDy: 0, vx: 0, px: Number(e.clientX) || 0, ts: t, raf: 0, scrollers: scrollerInfo(hScrollers(e.target)) };
    };
    const startDrag = cur => {
      cur.lock = 'h';
      try { main.classList.add('swipe-dragging'); main.style.transition = 'none'; main.style.willChange = 'transform, opacity'; } catch (_) {}
    };
    // Tentukan pemilik gestur sekali saja per gerakan: 'h' = geser tab (berkas ini),
    // 'v' = scroll vertikal, 'native' = wilayah gulir mendatar di dalam aplikasi yang masih bisa bergeser.
    const lockGesture = (cur, dx, dy) => {
      if (cur.lock) return cur.lock;
      const axis = swipeAxisLock(dx, dy);
      if (!axis) return '';
      if (axis === 'v') { cur.lock = 'v'; return 'v'; }
      if (swipeBlocksScroll(cur.scrollers, dx)) { cur.lock = 'native'; return 'native'; }
      startDrag(cur);
      return 'h';
    };
    // Wilayah gulir mendatar ternyata sudah mentok ke arah jari: ambil alih gesturnya supaya tab tetap
    // bisa digeser (dipakai jalur sentuh maupun tetikus/trackpad). Jarak minimum dijaga supaya guliran
    // baris chip yang belum mentok tidak pernah berubah jadi pindah tab.
    const promoteFromNative = (cur, dx, x, y) => {
      if (!cur || cur.lock !== 'native') return false;
      if (swipeBlocksScroll(cur.scrollers, dx)) return false;
      if (Math.abs(dx) < SWIPE_FLICK_MIN_PX) return false;
      startDrag(cur);
      cur.x = Number(x) || 0; cur.y = Number(y) || 0;    // hitung ulang dari titik ambil alih: tarikan tidak melompat
      cur.want = 0; cur.vx = 0;
      return true;
    };
    const onMove = e => {
      if (!st || !e) return;
      if (st.id !== undefined && e.pointerId !== undefined && e.pointerId !== st.id) return;
      const x = Number(e.clientX) || 0, y = Number(e.clientY) || 0;
      const dx = x - st.x, dy = y - st.y;
      st.lastDx = dx; st.lastDy = dy;       // dipakai bila browser membatalkan gestur di tengah jalan
      const t = clock(), dt = Math.max(1, t - st.ts);
      st.vx = Math.abs(x - st.px) > 1 ? 0.7 * ((x - st.px) / dt) + 0.3 * st.vx : st.vx;   // kecepatan geser (px/ms)
      st.px = x; st.ts = t;
      const lock = lockGesture(st, dx, dy);
      if (!lock) return;
      if (lock !== 'h') {                   // scroll vertikal atau wilayah gulir mendatar: bukan urusan berkas ini
        promoteFromNative(st, dx, x, y);
        return;
      }
      st.want = dx;
      queuePaint();
    };
    const finish = (cur, dx, dy) => {
      try { main.classList.remove('swipe-dragging'); } catch (_) {}
      if (!cur || cur.lock !== 'h') { clearTransform(); syncIndicator(0); return false; }
      const step = swipeDecide(dx, dy, viewWidth(), cur.vx);
      if (!step) { settleBack(); return false; }              // belum cukup: tab tetap, klik berikutnya tidak dibatalkan
      if (swipeNeedsClickGuard(step)) clickGuardUntil = clock() + SWIPE_CLICK_GUARD_MS;
      return goTo(step);
    };
    const onUp = e => {
      const cur = st; st = null;
      if (!cur || !e) { try { main.classList.remove('swipe-dragging'); } catch (_) {} clearTransform(); return; }
      finish(cur, (Number(e.clientX) || 0) - cur.x, (Number(e.clientY) || 0) - cur.y);
    };
    // Browser bisa membatalkan gestur (pointercancel) saat memutuskan mengambil alih gulir. Posisi akhir
    // tidak bisa dipercaya (biasanya 0), jadi keputusan memakai gerakan terakhir yang sempat tercatat;
    // geseran yang sudah jelas mendatar tetap berfungsi, bukan diam-diam hilang.
    const onCancel = () => {
      const cur = st;
      // Browser membatalkan gestur saat mengambil alih gulir wilayah mendatar di dalam aplikasi: bukan
      // kegagalan, jadi gesturnya dibiarkan hidup supaya masih bisa diambil alih begitu wilayah itu mentok.
      if (cur && cur.lock === 'native') return;
      st = null;
      finish(cur, cur ? cur.lastDx : 0, cur ? cur.lastDy : 0);
    };
    const touchOf = (e, end) => {
      const list = (end ? e.changedTouches : e.touches) || [];
      const t = list[0];
      return { target: e.target, clientX: t ? t.clientX : 0, clientY: t ? t.clientY : 0, pointerId: 0 };
    };

    const pointerMode = typeof window.PointerEvent === 'function';
    // Satu-satunya penangan yang tidak pasif. Dipakai untuk mengambil alih gestur dari wilayah gulir
    // mendatar yang sudah mentok di tepi: tanpa preventDefault, peramban menganggap wilayah itulah pemilik
    // gesturnya lalu membatalkan gestur (pointercancel) sehingga geser tab gagal di atas tabel lebar.
    const onTouchMove = e => {
      if (!e) return;
      if (!pointerMode) onMove(touchOf(e));
      const t = (e.touches || [])[0];
      if (!st || !t) return;
      const dx = (Number(t.clientX) || 0) - st.x, dy = (Number(t.clientY) || 0) - st.y;
      if (!st.lock) {
        lockGesture(st, dx, dy);
      } else if (st.lock === 'native') {
        // Masih ada sisa guliran ke arah jari: biarkan wilayahnya yang bergerak (jangan pindah tab).
        if (!promoteFromNative(st, dx, st.x + dx, st.y + dy)) return;
      }
      if (st.lock === 'h') {
        // Jalur sentuh bisa tetap hidup walau pointer sudah dibatalkan peramban, jadi pengejaran jari
        // dan pencegahan guliran tetap dilakukan di sini juga.
        if (pointerMode) { st.want = dx; st.lastDx = dx; st.lastDy = dy; queuePaint(); }
        if (e.cancelable !== false) { try { e.preventDefault(); } catch (_) {} }
      }
    };
    if (pointerMode) {
      evt('pointerdown', onDown);
      evt('pointermove', onMove);
      evt('pointerup', onUp);
      evt('pointercancel', onCancel);
    } else {
      evt('mousedown', onDown);
      evt('mousemove', e => { if (st) onMove(e); });
      evt('mouseup', onUp);
      evt('mouseleave', onUp);
    }
    evt('touchstart', e => { if (!pointerMode) onDown(touchOf(e)); }, { passive: true });
    evt('touchmove', onTouchMove, { passive: false });
    // Di HP, peramban bisa membatalkan pointer (pointercancel) sementara aliran sentuh tetap berjalan.
    // Karena itu akhir sentuhan juga menutup gerakan supaya tidak ada sisa tarikan yang menggantung.
    const closeTouch = () => {
      if (!st) return;
      const cur = st; st = null;
      try { main.classList.remove('swipe-dragging'); } catch (_) {}
      if (cur.lock === 'h') finish(cur, cur.lastDx, cur.lastDy); else { clearTransform(); syncIndicator(0); }
    };
    evt('touchend', e => { if (!pointerMode) onUp(touchOf(e, true)); else closeTouch(); }, { passive: true });
    evt('touchcancel', () => { if (!pointerMode) onCancel(); else closeTouch(); }, { passive: true });

    // ----- trackpad/roda tetikus mendatar: deltaX saja, deltaX dominan, dan tidak saat scroll vertikal -----
    let wheelAcc = 0, lastWheel = 0;
    const onWheel = e => {
      if (!e || modalOpen() || blockedForWheel(e.target)) return;
      const dx = Number(e.deltaX) || 0, dy = Number(e.deltaY) || 0;
      if (Math.abs(dx) < 1 || Math.abs(dx) < Math.abs(dy) * SWIPE_ANGLE_RATIO) { wheelAcc = 0; return; }
      const t = clock();
      if (t - lastWheel > SWIPE_WHEEL_GAP_MS || wheelAcc * dx < 0) wheelAcc = 0;
      lastWheel = t; wheelAcc += dx;
      if (Math.abs(wheelAcc) < SWIPE_WHEEL_MIN_PX) return;
      const forward = wheelAcc > 0;                                    // geser ke kiri = tab berikutnya
      wheelAcc = 0;
      goTo(forward ? 1 : -1);
    };
    evt('wheel', onWheel, { passive: true });
  } catch (_) {}
})();
