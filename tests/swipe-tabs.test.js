// Jalankan: node tests/swipe-tabs.test.js   (butuh Node 18+, tanpa dependensi)
// Uji fitur geser antar tab (v1.6.21): bagian murni (ambang, arah, tetangga tab, wilayah gulir mendatar)
// dan sambungannya ke DOM (sentuh/tetikus/trackpad, tarikan mengikuti jari, pil indikator, modal,
// preferensi kurangi gerak). Fokus tambahan: regresi "geser di daftar Stok tidak pindah tab" yang
// dilaporkan dari HP.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message); } };

const root = path.join(__dirname, '..');
const file = 'www/js/13-swipe-tabs.js';
const src = fs.readFileSync(path.join(root, file), 'utf8');
const css = fs.readFileSync(path.join(root, 'www/css/styles.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');

// Bagian murni dijalankan tanpa DOM: blok sambungan (IIFE) berhenti sendiri karena document tidak ada.
const pure = vm.createContext({});
vm.runInContext(src, pure, { filename: file });
const run = expr => vm.runInContext(expr, pure);
const list = expr => JSON.parse(run(`JSON.stringify(${expr})`));

// ---------------------------------------------------------------------------------------------
// DOM tiruan: cukup untuk sentuh/tetikus/roda, kelas, tata letak wilayah gulir mendatar, dan pil
// indikator. Tidak menirukan mesin tata letak; nilai gulir diatur langsung oleh tiap uji.
// ---------------------------------------------------------------------------------------------
function harness(opts = {}) {
  const width = opts.width === undefined ? 393 : opts.width, reduce = !!opts.reduceMotion;
  const switched = [], scrolled = [], inserted = [];
  const clock = (() => {
    let now = 1000, seq = 0, q = [];
    return {
      now: () => now,
      setTimeout: (fn, ms) => { const id = ++seq; q.push({ id, at: now + (Number(ms) || 0), fn }); return id; },
      clearTimeout: id => { q = q.filter(t => t.id !== id); },
      advance(ms) { now += ms; for (let guard = 0; guard < 50; guard++) { const due = q.filter(t => t.at <= now).sort((a, b) => a.at - b.at); if (!due.length) break; q = q.filter(t => t.at > now); due.forEach(t => t.fn()); } }
    };
  })();

  const el = (tag, o = {}) => {
    const node = {
      tagName: tag.toUpperCase(), children: [], offsetLeft: o.left || 0, offsetWidth: o.w === undefined ? 1 : o.w,
      scrollLeft: o.scrollLeft || 0, scrollWidth: o.scrollWidth || 0, clientWidth: o.clientWidth || 0,
      overflowX: o.overflowX || 'visible', attrs: o.attrs || {}, style: {}, classes: new Set((o.cls || '').split(' ').filter(Boolean)),
      setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      closest(sel) { for (let n = this; n; n = n.parentElement) if (matches(n, sel)) return n; return null; }
    };
    node.classList = {
      add: (...v) => v.forEach(c => node.classes.add(c)), remove: (...v) => v.forEach(c => node.classes.delete(c)),
      contains: c => node.classes.has(c), toggle: (c, on) => { if (on) node.classes.add(c); else node.classes.delete(c); }
    };
    Object.defineProperty(node, 'className', { get: () => [...node.classes].join(' '), set: v => { node.classes = new Set(String(v).split(' ').filter(Boolean)); } });
    if (o.parent) { node.parentElement = o.parent; o.parent.children.push(node); }
    return node;
  };
  const matches = (n, sel) => String(sel).split(',').some(raw => {
    const s = raw.trim();
    if (!s) return false;
    if (s === 'button' || s === 'a') return n.tagName === s.toUpperCase();
    if (s === '[contenteditable="true"]') return n.attrs.contenteditable === 'true';
    if (s.startsWith('.')) return n.classes.has(s.slice(1));
    if (s.startsWith('[data-swipe-ignore]')) return 'data-swipe-ignore' in n.attrs;
    return false;
  });

  const main = el('main', { cls: 'main-col' });
  main.handlers = {};
  main.addEventListener = function (name, fn) { (this.handlers[name] ||= []).push(fn); };
  const views = {}, viewNode = id => (views[id] ||= (() => {
    const v = el('section', { cls: id === (opts.current === undefined ? 'viewStock' : opts.current) ? 'view active' : 'view', w: 360 });
    v.id = id; return v;
  })());
  const bottomTabs = (opts.navViews || ['viewSearch', 'viewStock', 'viewDashboard', 'viewCart', 'viewSettings']).map((v, i) => {
    const t = el('button', { cls: 'm-tab' + (v === (opts.current === undefined ? 'viewStock' : opts.current) ? ' active' : ''), left: i * 74, w: 74, attrs: { 'data-view': v } });
    return t;
  });
  const railTabs = (opts.railViews || ['viewDashboard', 'viewSearch', 'viewStock', 'viewSuggestions', 'viewCart', 'viewLogs', 'viewSettings']).map(v => el('button', { cls: 'rail-btn', attrs: { 'data-view': v } }));
  const nav = el('nav', { cls: 'bottom-nav' });
  nav.querySelectorAll = sel => (sel === '.m-tab' ? bottomTabs : []);
  nav.insertBefore = (n, first) => { inserted.push(n); nav.children.unshift(n); return n; };

  const docHandlers = {};
  const doc = {
    addEventListener(name, fn) { (docHandlers[name] ||= []).push(fn); },
    querySelector(sel) {
      if (sel === 'main.main-col') return main;
      if (sel === '.view.active') return viewNode(opts.current === undefined ? 'viewStock' : opts.current);
      if (sel === '.backdrop.open') return opts.modal ? el('div') : null;
      if (sel === '.bottom-nav') return nav;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.view') return Object.values(views);
      if (sel === '.rail [data-view]') return railTabs;
      if (sel === '.bottom-nav [data-view]') return bottomTabs;
      return [];
    },
    getElementById(id) { return id in views ? views[id] : (views[id] = Object.assign(el('section', { cls: 'view' }), { id })); },
    createElement(tag) { return el(tag); }
  };

  const g = {
    console, document: doc, assert,
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    performance: { now: () => clock.now() },
    requestAnimationFrame: fn => clock.setTimeout(() => fn(clock.now()), 16),
    getComputedStyle: n => ({ overflowX: (n && n.overflowX) || 'visible' }),
    MutationObserver: function MutationObserver() { this.observe = () => {}; this.disconnect = () => {}; },
    window: {
      innerWidth: width, matchMedia: () => ({ matches: reduce }),
      scrollTo: o => scrolled.push(o), addEventListener: () => {}
    }
  };
  if (!opts.tanpaPointer) g.window.PointerEvent = function PointerEvent() {};
  vm.createContext(g);
  g.switchView = id => { switched.push(id); Object.values(views).forEach(v => v.classes.delete('active')); viewNode(id).classes.add('active'); };
  vm.runInContext(src, g, { filename: file });

  const fire = (name, ev) => (main.handlers[name] || []).forEach(fn => fn(ev));
  const target = (o = {}) => el('div', { parent: o.parent || main, cls: o.cls || '', attrs: o.attrs || {} });
  return {
    switched, scrolled, inserted, nav, main, views, viewNode, target, fire, clock, bottomTabs, railTabs,
    fireDoc: (name, ev) => (docHandlers[name] || []).forEach(fn => fn(ev)),
    touchAt: (id, x, y) => ({ pointerId: id, clientX: x, clientY: y, target: target(), cancelable: true, touches: [{ clientX: x, clientY: y }] })
  };
}
const pointer = (type, x, y, tgt, extra) => Object.assign({ pointerType: type, pointerId: 1, button: 0, clientX: x, clientY: y, target: tgt || { closest: () => null } }, extra || {});
const drag = (h, from, to, tgt, extra) => {
  const t = tgt || { closest: () => null };
  h.fire('pointerdown', pointer('touch', from[0], from[1], t, extra));
  h.fire('pointermove', pointer('touch', to[0], to[1], t, extra));
  h.fire('pointerup', pointer('touch', to[0], to[1], t, extra));
  h.clock.advance(600);
};
// Wilayah gulir mendatar seperti .table-scroll / baris chip: punya sisa guliran sendiri.
const scroller = (attrs = {}) => {
  const box = { overflowX: 'auto', scrollWidth: attrs.scrollWidth === undefined ? 900 : attrs.scrollWidth, clientWidth: attrs.clientWidth === undefined ? 320 : attrs.clientWidth, scrollLeft: attrs.scrollLeft || 0 };
  return box;
};
const insideScroller = h => { const box = h.target(); Object.assign(box, scroller(h.scrollerOpts || {})); const cell = h.target({ parent: box }); return cell; };

console.log('Geser antar tab: aturan gerakan');
test('arah gerakan: hanya gerakan mendatar yang dianggap geser tab', () => {
  assert.equal(run('swipeIsHorizontal(60, 5)'), true);
  assert.equal(run('swipeIsHorizontal(-60, 5)'), true);
  assert.equal(run('swipeIsHorizontal(60, 70)'), false, 'gerakan miring 60x70 masih dianggap scroll vertikal');
  assert.equal(run('swipeIsHorizontal(9, 0)'), false, 'di bawah ambang awal: belum menentukan arah');
});
test('kunci arah saat awal gerakan lebih tegas, supaya tarikan miring tetap jadi scroll', () => {
  assert.equal(run('swipeAxisLock(4, 3)'), '', 'masih di bawah ambang: belum ada pemilik gestur');
  assert.equal(run('swipeAxisLock(12, 0)'), 'h');
  assert.equal(run('swipeAxisLock(-30, 4)'), 'h');
  assert.equal(run('swipeAxisLock(30, 40)'), 'v');
  assert.equal(run('swipeAxisLock(40, 30)'), 'v', 'rasio 1,6 belum terpenuhi: tetap dianggap scroll');
  assert.equal(run('swipeAxisLock(100, 50)'), 'h');
  assert.equal(run('swipeAxisLock(0, 0)'), '');
});
test('ambang jarak: 17% lebar layar, dijepit 56-140 px, jadi nyaman di HP kecil sampai desktop', () => {
  assert.equal(run('swipeTriggerPx(320)'), 56);
  assert.equal(Math.round(run('swipeTriggerPx(800)')), 136);
  assert.equal(run('swipeTriggerPx(2000)'), 140);
  assert.equal(run('swipeTriggerPx(0)'), 56, 'lebar tidak terbaca tetap punya ambang minimum');
  assert.equal(run('swipeTriggerPx("abc")'), 56);
});
test('keputusan geser: ke kiri tab berikutnya, ke kanan tab sebelumnya, kurang jauh tidak pindah', () => {
  assert.equal(run('swipeDecide(-120, 4, 360)'), 1);
  assert.equal(run('swipeDecide(120, 4, 360)'), -1);
  assert.equal(run('swipeDecide(-40, 4, 360)'), 0);
  assert.equal(run('swipeDecide(-200, -320, 360)'), 0, 'gerakan dominan vertikal tidak memindah tab');
});
test('geseran cepat (flick) pendek tetap pindah, asal arah dan kecepatannya sejalan', () => {
  assert.equal(run('swipeDecide(-40, 2, 360, -0.9)'), 1, 'flick cepat ke kiri');
  assert.equal(run('swipeDecide(40, 2, 360, 0.9)'), -1, 'flick cepat ke kanan');
  assert.equal(run('swipeDecide(-40, 2, 360, 0.2)'), 0, 'pelan: jarak pendek belum cukup');
  assert.equal(run('swipeDecide(-40, 2, 360, 0.9)'), 0, 'kecepatan berlawanan arah dengan geseran: bukan flick');
  assert.equal(run('swipeDecide(-20, 2, 360, -0.9)'), 0, 'terlalu pendek walau cepat: dianggap ketukan miring');
  assert.equal(run('swipeDecide(-40, -40, 360, -0.9)'), 0, 'gerakan miring bukan flick tab');
});
test('tarikan mengikuti jari, lalu diberi redaman supaya konten tidak terbang jauh', () => {
  assert.equal(run('swipeFollow(0, 360)'), 0);
  assert.equal(run('swipeFollow(80, 360)'), 80, 'di dalam jarak bebas: mengikuti jari apa adanya');
  assert.equal(run('swipeFollow(-115, 360)'), -115);
  const free = Math.max(110, 360 * 0.32), cap = Math.max(42, 360 * 0.12);
  const just = run('swipeFollow(116, 360)');
  assert.ok(just > 115 && just < 120, 'tepat setelah jarak bebas masih mendekati jarak jari: ' + just);
  const jauh = run('swipeFollow(4000, 360)');
  assert.ok(jauh > 150 && jauh <= free + cap + 1, 'jarak sangat jauh tetap dibatasi di sekitar ' + (free + cap) + ': ' + jauh);
  assert.ok(run('swipeFollow(300, 360)') < 300, 'di luar jarak bebas diberi redaman');
  assert.ok(run('swipeFollow(-300, 360)') < 0, 'arah tarikan tetap dipertahankan');
  assert.ok(run('swipeFollow(300, 360)') > run('swipeFollow(200, 360)'), 'tarikan tetap naik perlahan, tidak mengunci');
});
test('wilayah gulir mendatar: penghalang hanya saat masih ada sisa guliran ke arah jari', () => {
  const bisa = { scrollWidth: 900, clientWidth: 320, scrollLeft: 0 }, mentok = { scrollWidth: 900, clientWidth: 320, scrollLeft: 580 };
  const kosong = { scrollWidth: 320, clientWidth: 320, scrollLeft: 0 };
  assert.equal(run('swipeScrollable(' + JSON.stringify(bisa) + ')'), true);
  assert.equal(run('swipeScrollable(' + JSON.stringify(kosong) + ')'), false, 'tabel yang sudah muat bukan wilayah gulir');
  assert.equal(run('swipeAtEdge(' + JSON.stringify(mentok) + ', -30)'), true, 'geser ke kiri, guliran sudah di ujung kanan');
  assert.equal(run('swipeAtEdge(' + JSON.stringify(bisa) + ', -30)'), false);
  assert.equal(run('swipeAtEdge(' + JSON.stringify(bisa) + ', 30)'), true, 'geser ke kanan, guliran sudah di ujung kiri');
  assert.equal(run('swipeAtEdge(' + JSON.stringify({ scrollWidth: 900, clientWidth: 320, scrollLeft: 9999 }) + ', -30)'), true, 'nilai gulir di luar batas tetap aman');
  assert.equal(run('swipeBlocksScroll([' + JSON.stringify(bisa) + '], -30)'), true, 'baris chip masih bisa digeser: tab tidak ikut pindah');
  assert.equal(run('swipeBlocksScroll([' + JSON.stringify(mentok) + '], -30)'), false, 'baris chip sudah mentok: tab boleh pindah');
  assert.equal(run('swipeBlocksScroll([], -30)'), false);
  assert.equal(run('swipeBlocksScroll(null, -30)'), false);
  assert.equal(run('swipeBlocksScroll([' + JSON.stringify(mentok) + ',' + JSON.stringify(bisa) + '], -30)'), true, 'satu wilayah masih bisa bergeser sudah cukup untuk menahan');
});
test('urutan tab: daftar dari DOM dipakai lebih dulu, daftar bawaan hanya cadangan', () => {
  assert.deepEqual(list('swipeOrderOf(["b","a","b","",null], ["x"])'), ['b', 'a']);
  assert.deepEqual(list('swipeOrderOf([], ["x","y"])'), ['x', 'y']);
  assert.deepEqual(list('swipeOrderOf(null, ["x"])'), ['x']);
  assert.deepEqual(list('swipeOrderOf("bukan daftar", [])'), []);
});
test('tetangga tab: tidak memutar di ujung, dan tab tak dikenal tidak memindah apa pun', () => {
  const order = '["viewSearch","viewStock","viewDashboard"]';
  assert.equal(run(`swipeNeighbor(${order}, "viewStock", 1)`), 'viewDashboard');
  assert.equal(run(`swipeNeighbor(${order}, "viewStock", -1)`), 'viewSearch');
  assert.equal(run(`swipeNeighbor(${order}, "viewSearch", -1)`), '');
  assert.equal(run(`swipeNeighbor(${order}, "viewDashboard", 1)`), '');
  assert.equal(run(`swipeNeighbor(${order}, "viewCart", 1)`), '');
  assert.equal(run(`swipeNeighbor(${order}, "viewStock", 0)`), '');
  assert.equal(run(`swipeNeighbor(${order}, "viewStock", 2)`), '', 'arah ganjil tidak dipakai');
});

console.log('Geser antar tab: sambungan ke aplikasi');
test('geser ke kiri di layar lebar memindah ke tab berikutnya, tab baru masuk dengan animasi', () => {
  const h = harness({ width: 1200, current: 'viewStock' });
  drag(h, [900, 400], [760, 404]);
  assert.deepEqual(h.switched, ['viewSuggestions']);
  assert.equal(h.viewNode('viewSuggestions').classes.has('swipe-in-next'), true, 'tab baru masuk dari sisi seberang');
  assert.equal(h.viewNode('viewSuggestions').classes.has('swipe-in-prev'), false);
  assert.equal(h.main.classes.has('swipe-dragging'), false, 'kelas seret dibersihkan setelah dilepas');
  assert.equal(h.main.style.transform, '', 'transformasi dikembalikan setelah animasi keluar');
  assert.deepEqual(h.scrolled, [{ top: 0, behavior: 'smooth' }], 'halaman kembali ke atas tanpa lompat kasar');
});
test('geser ke kanan memindah ke tab sebelumnya dengan arah animasi berlawanan', () => {
  const h = harness({ width: 1200, current: 'viewStock' });
  drag(h, [300, 400], [460, 396]);
  assert.deepEqual(h.switched, ['viewSearch']);
  assert.equal(h.viewNode('viewSearch').classes.has('swipe-in-prev'), true);
  assert.equal(h.viewNode('viewSearch').classes.has('swipe-in-next'), false);
});
test('saat menyeret, konten MENGIKUTI jari dan pil indikator ikut meluncur', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const t = { closest: () => null };
  const pil = () => h.inserted[0];
  const posPil = () => Number(/translate3d\((-?\d+)px/.exec(pil().style.transform)[1]);
  const xPilSekarang = () => { const i = h.bottomTabs.findIndex(t2 => t2.classes.has('active')); const w = Number(pil().style.width.replace('px', '')); return Math.round(i * 74 + (74 - w) / 2); };
  assert.equal(pil().classes.has('nav-indicator'), true, 'pil indikator tab dipasang di navigasi bawah');
  assert.equal(posPil(), xPilSekarang(), 'awalnya pil tepat di bawah tab aktif');
  h.fire('pointerdown', pointer('touch', 300, 400, t));
  h.clock.advance(120);
  h.fire('pointermove', pointer('touch', 240, 402, t));
  h.clock.advance(20);
  assert.equal(h.main.classes.has('swipe-dragging'), true);
  assert.equal(h.main.style.transform, 'translate3d(-60px,0,0)', 'konten mengikuti jari di dalam jarak bebas');
  assert.ok(Number(h.main.style.opacity) < 1, 'konten sedikit meredup seperti halaman menjauh');
  assert.ok(posPil() > xPilSekarang(), 'pil mulai bergerak ke arah tab tujuan: ' + pil().style.transform);
  h.fire('pointermove', pointer('touch', 60, 402, t));
  h.clock.advance(20);
  const jari = Number(/translate3d\((-?\d+)px/.exec(h.main.style.transform)[1]);
  assert.ok(jari < 0 && Math.abs(jari) < 240, 'tarikan jauh diberi redaman, bukan mengikuti jari penuh: ' + jari);
  h.fire('pointerup', pointer('touch', 60, 402, t));
  h.clock.advance(600);
  assert.deepEqual(h.switched, ['viewDashboard'], 'di HP tab di sebelah Stock adalah Dashboard');
  assert.equal(h.main.style.transform, '');
  assert.equal(posPil(), xPilSekarang(), 'pil berhenti tepat di bawah tab yang aktif sekarang');
});
test('geseran pendek yang belum cukup: konten kembali ke tempatnya, tab tidak pindah', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const t = { closest: () => null };
  h.fire('pointerdown', pointer('touch', 300, 400, t));
  h.clock.advance(140);
  h.fire('pointermove', pointer('touch', 270, 402, t));       // pelan: 30 px dalam 140 ms
  h.fire('pointerup', pointer('touch', 268, 402, t));
  assert.deepEqual(h.switched, [], 'geser 32 px yang pelan belum dianggap niat pindah tab');
  assert.equal(h.main.style.transform, 'translate3d(0,0,0)', 'konten meluncur kembali dengan lembut');
  h.clock.advance(400);
  assert.equal(h.main.style.transform, '', 'setelah kembali, gaya tarikan dibersihkan');
});
test('scroll vertikal tidak pernah dipindah tab, dan isian tidak memicu geser', () => {
  const h = harness({ width: 1200 });
  h.fire('pointerdown', pointer('touch', 400, 500));
  h.fire('pointermove', pointer('touch', 404, 660));
  h.fire('pointerup', pointer('touch', 404, 660));
  h.clock.advance(600);
  assert.deepEqual(h.switched, [], 'gerakan vertikal membiarkan scroll berjalan');
  assert.equal(h.main.style.transform, '', 'konten tidak ikut bergeser');
  const input = { closest: sel => (String(sel).indexOf('input') >= 0 ? { tag: 'INPUT' } : null) };
  drag(h, [900, 400], [700, 400], input);
  assert.deepEqual(h.switched, [], 'gerakan yang dimulai di isian tidak memindah tab');
});
test('modal/ambang stok yang terbuka menahan geser dan roda trackpad', () => {
  const modal = harness({ width: 1200, modal: true });
  drag(modal, [900, 400], [700, 400]);
  assert.deepEqual(modal.switched, [], 'selagi ada dialog terbuka, tidak ada pindah tab');
  modal.fire('wheel', { deltaX: 60, deltaY: 2, target: { closest: () => null } });
  assert.deepEqual(modal.switched, [], 'roda trackpad juga ditahan saat dialog terbuka');
});
test('tabel lebar dan baris chip: digeser dulu isinya, tab hanya pindah setelah mentok di tepi', () => {
  const bisa = harness({ width: 1200, current: 'viewSearch' });
  bisa.scrollerOpts = { scrollWidth: 900, clientWidth: 320, scrollLeft: 0 };
  const chip = insideScroller(bisa);
  drag(bisa, [900, 400], [700, 400], chip);
  assert.deepEqual(bisa.switched, [], 'baris chip masih bisa digeser: jangan pindah tab');
  assert.equal(bisa.main.style.transform, '', 'tidak ada tarikan yang menggantung');
  const mentok = harness({ width: 1200, current: 'viewSearch' });
  mentok.scrollerOpts = { scrollWidth: 900, clientWidth: 320, scrollLeft: 580 };
  const chip2 = insideScroller(mentok);
  drag(mentok, [900, 400], [700, 400], chip2);
  assert.deepEqual(mentok.switched, ['viewStock'], 'baris chip sudah mentok: geser diteruskan jadi pindah tab');
});
test('regresi HP: geser dari daftar Stok tetap pindah tab walau barisnya ada di dalam tabel', () => {
  // Keluhan asli: di HP, geser mendatar di daftar Stok tidak memindah tab karena tabel (yang di layar
  // kecil tidak bisa digeser mendatar) ikut dikecualikan secara buta. Sekarang hanya wilayah yang
  // benar-benar masih bisa digeser mendatar yang menahan gestur.
  const h = harness({ width: 393, current: 'viewStock' });
  const tabel = h.target(); tabel.overflowX = 'visible'; tabel.scrollWidth = 700; tabel.clientWidth = 360;
  const baris = h.target({ parent: tabel });
  drag(h, [320, 700], [90, 704], baris);
  assert.deepEqual(h.switched, ['viewDashboard'], 'geser di dalam tabel yang tidak bisa digeser mendatar harus pindah tab');
  const h2 = harness({ width: 393, current: 'viewStock' });
  const local = h.target();
  drag(h2, [320, 560], [80, 566], local);
  assert.deepEqual(h2.switched, ['viewDashboard'], 'geser di kartu barang juga pindah tab');
});
test('HP: peramban membatalkan pointer di tengah geser, tab tetap pindah memakai gerakan terakhir', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const t = { closest: () => null };
  h.fire('pointerdown', pointer('touch', 330, 400, t));
  h.fire('pointermove', pointer('touch', 210, 402, t));
  h.fire('pointercancel', pointer('touch', 0, 0, t));
  h.clock.advance(600);
  assert.deepEqual(h.switched, ['viewDashboard'], 'geser yang sudah jelas mendatar tidak hilang saat pointercancel');
  assert.equal(h.main.style.transform, '');
  assert.equal(h.main.classes.has('swipe-dragging'), false, 'kelas seret tidak tertinggal');
});
test('sisa gestur tidak pernah menggantung: akhir sentuhan selalu menutup gerakan', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const t = { closest: () => null };
  const down = h.touchAt(1, 330, 400); down.target = t;
  h.fire('pointerdown', pointer('touch', 330, 400, t));
  h.fire('pointermove', pointer('touch', 220, 402, t));
  h.fire('pointercancel', pointer('touch', 0, 0, t));
  h.fire('touchend', Object.assign({}, down, { touches: [] }));
  h.clock.advance(600);
  assert.equal(h.main.classes.has('swipe-dragging'), false, 'kelas seret tidak tertinggal');
  assert.equal(h.main.style.transform, '', 'transformasi tidak tertinggal');
  h.fire('touchcancel', { touches: [] });
  assert.equal(h.main.style.transform, '', 'pembatalan sentuhan juga bersih');
});
test('jalur sentuh yang tidak memakai pointer events tetap bekerja (peramban lama)', () => {
  const h = harness({ width: 393, current: 'viewStock', tanpaPointer: true });
  const t = { closest: () => null };
  const ev = (x, y, extra) => Object.assign({ target: t, cancelable: true, touches: [{ clientX: x, clientY: y }] }, extra || {});
  let prevented = 0;
  h.fire('touchstart', ev(320, 400));
  h.fire('touchmove', Object.assign(ev(200, 402), { preventDefault: () => prevented++ }));
  h.fire('touchend', Object.assign(ev(200, 402), { changedTouches: [{ clientX: 200, clientY: 402 }] }));
  h.clock.advance(600);
  assert.deepEqual(h.switched, ['viewDashboard']);
  assert.ok(prevented >= 1, 'guliran mendatar ditahan supaya tab bisa pindah');
});
test('trackpad/tetikus: dua jari ke kiri mengumpul 40 px lalu pindah tab', () => {
  const h = harness({ width: 1200, current: 'viewSearch' });
  h.fire('wheel', { deltaX: 20, deltaY: 2, target: { closest: () => null } });
  assert.deepEqual(h.switched, [], 'akumulasi belum cukup');
  h.fire('wheel', { deltaX: 20, deltaY: 2, target: { closest: () => null } });
  h.clock.advance(200);
  assert.deepEqual(h.switched, ['viewStock']);
  const v = harness({ width: 1200 });
  v.fire('wheel', { deltaX: 4, deltaY: 120, target: { closest: () => null } });
  v.fire('wheel', { deltaX: 4, deltaY: 130, target: { closest: () => null } });
  assert.deepEqual(v.switched, [], 'roda vertikal tidak boleh memindah tab');
  const chip = harness({ width: 1200, current: 'viewSearch' });
  chip.scrollerOpts = { scrollWidth: 900, clientWidth: 320, scrollLeft: 0 };
  const t = insideScroller(chip);
  chip.fire('wheel', { deltaX: 60, deltaY: 2, target: t });
  assert.deepEqual(chip.switched, [], 'roda mendatar di atas baris chip menggulir barisnya, bukan pindah tab');
});
test('urutan tab mengikuti navigasi yang terlihat, dan berhenti di ujung (tidak memutar)', () => {
  const h = harness({ width: 1200, current: 'tabB', railViews: ['tabA', 'tabB', 'tabC'] });
  drag(h, [900, 400], [700, 400]);
  assert.deepEqual(h.switched, ['tabC']);
  const end = harness({ width: 1200, current: 'tabC', railViews: ['tabA', 'tabB', 'tabC'] });
  drag(end, [900, 400], [700, 400]);
  assert.deepEqual(end.switched, [], 'tab paling kanan tidak memutar ke tab pertama');
  const back = harness({ width: 400, current: 'tabA', navViews: ['tabA', 'tabB'] });   // HP: urutan dari navigasi bawah
  drag(back, [300, 400], [180, 400]);
  assert.deepEqual(back.switched, ['tabB'], 'di HP ambangnya lebih pendek, tapi tetap butuh niat geser');
});
test('klik yang menyusul setelah geser mendatar dibatalkan supaya tombol di bawah jari tidak ikut tertekan', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const tombol = { closest: sel => (String(sel).split(',').indexOf('button') >= 0 ? { tag: 'BUTTON' } : null) };
  h.fire('pointerdown', pointer('touch', 330, 400, tombol));
  h.clock.advance(60);
  h.fire('pointermove', pointer('touch', 150, 402, tombol));
  h.fire('pointerup', pointer('touch', 150, 402, tombol));
  h.clock.advance(200);          // animasi keluar selesai, jendela pembatalan klik masih berjalan
  assert.deepEqual(h.switched, ['viewDashboard'], 'geser dari atas tombol tetap berpindah tab');
  let stopped = 0, prevented = 0;
  h.fireDoc('click', { stopPropagation: () => stopped++, preventDefault: () => prevented++ });
  assert.equal(stopped, 1, 'klik setelah geser tidak diteruskan ke tombol di bawah jari');
  assert.equal(prevented, 1);
  h.clock.advance(500);          // di luar jendela pembatalan klik (450 ms)
  h.fireDoc('click', { stopPropagation: () => stopped++, preventDefault: () => prevented++ });
  assert.equal(stopped, 1, 'klik berikutnya yang bukan bagian dari geser tetap normal');
  const ketuk = harness({ width: 393, current: 'viewStock' });
  ketuk.fire('pointerdown', pointer('touch', 300, 400));
  ketuk.fire('pointerup', pointer('touch', 302, 402));
  let s2 = 0;
  ketuk.fireDoc('click', { stopPropagation: () => s2++, preventDefault: () => {} });
  assert.equal(s2, 0, 'ketukan biasa harus tetap sampai ke tombol');
});
test('prefers-reduced-motion: tab tetap berpindah, animasi dimatikan, halaman naik seketika', () => {
  const h = harness({ width: 1200, current: 'viewStock', reduceMotion: true });
  drag(h, [900, 400], [700, 400]);
  assert.deepEqual(h.switched, ['viewSuggestions']);
  assert.equal(h.viewNode('viewSuggestions').classes.has('swipe-in-next'), false, 'tanpa animasi saat pengguna memilih kurangi gerak');
  assert.deepEqual(h.scrolled, [{ top: 0, behavior: 'auto' }]);
  const t = { closest: () => null };
  const h2 = harness({ width: 393, current: 'viewStock', reduceMotion: true });
  h2.fire('pointerdown', pointer('touch', 300, 400, t));
  h2.clock.advance(140);
  h2.fire('pointermove', pointer('touch', 240, 402, t));
  h2.clock.advance(20);
  assert.equal(h2.main.style.transform, 'translate3d(-60px,0,0)', 'tarikan langsung mengikuti jari tetap boleh');
  h2.fire('pointerup', pointer('touch', 240, 402, t));
  h2.clock.advance(600);
  assert.deepEqual(h2.switched, [], 'geseran 60 px yang pelan tetap tidak pindah tab');
  assert.equal(h2.main.style.transform, '', 'tanpa animasi kembali: gaya tarikan langsung dibersihkan');
  assert.equal(h2.inserted[0].style.transition, 'none', 'pil indikator tidak ikut beranimasi');
});
test('pil indikator tidak terus-menerus menulis DOM saat tidak ada perubahan', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const pil = h.inserted[0];
  assert.ok(pil, 'pil dipasang sekali saja');
  const before = pil.style.transform;
  h.fire('wheel', { deltaX: 1, deltaY: 0, target: { closest: () => null } });
  h.clock.advance(60);
  assert.equal(pil.style.transform, before, 'geseran di bawah ambang tidak mengubah posisi pil');
  assert.equal(h.inserted.length, 1, 'pil tidak dibuat berulang');
});

console.log('Geser antar tab: berkas aplikasi');
test('index.html memuat berkas geser paling akhir, dan navigasi berada di luar kolom yang dianimasikan', () => {
  const order = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(order.includes('js/13-swipe-tabs.js'), 'berkas geser ikut dimuat');
  assert.ok(order.indexOf('js/13-swipe-tabs.js') > order.indexOf('js/12-smart-stock.js'), 'dimuat paling akhir');
  assert.ok(order.indexOf('js/13-swipe-tabs.js') > order.indexOf('js/03-inventory.js'), 'switchView dan tab sudah ada saat berkas ini jalan');
  const main = html.indexOf('<main class="main-col">'), nav = html.indexOf('class="bottom-nav"');
  assert.ok(main >= 0 && nav > main && html.indexOf('</main>') < nav, 'navigasi bawah berada di luar kolom utama yang dianimasikan');
  assert.ok(/class="rail"/.test(html) && html.indexOf('class="rail"') < main, 'rail juga di luar kolom utama');
});
test('berkas geser tidak menyentuh data stok, penyimpanan, atau kasir', () => {
  assert.ok(!/localStorage|innerHTML|addToCart|renderCart|save\(\)/.test(src), 'tidak ada efek samping ke data');
  assert.ok(!/\bitems\b/.test(src), 'tidak membaca daftar barang');
});
test('lapisan pengaman: isian dan tampilan mandiri dikecualikan, sentuh & tetikus & roda semuanya terpasang', () => {
  const skip = /const SKIP = '([^']+)'/.exec(src)[1].split(',');
  for (const sel of ['input', 'textarea', 'select', '[contenteditable="true"]', '.popover', '.modal', '.backdrop', '.bottom-nav', '.rail'])
    assert.ok(skip.includes(sel), `daftar pengecualian memuat ${sel}`);
  // Tabel lebar dan baris chip TIDAK lagi dikecualikan secara buta: keduanya ditangani lewat pemeriksaan
  // sisa guliran (swipeBlocksScroll), supaya geser di daftar Stok tetap bisa pindah tab di HP.
  assert.ok(!skip.includes('.table-scroll') && !skip.includes('.filter-buttons'), 'wilayah gulir mendatar tidak dikecualikan buta');
  assert.ok(!skip.includes('button') && !skip.includes('a'), 'tombol dan tautan boleh memulai geser');
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel'])
    assert.ok(src.indexOf(ev) >= 0, `penanganan ${ev} ada (sentuh, tetikus, dan trackpad)`);
  assert.ok(/prefers-reduced-motion: reduce/.test(src), 'preferensi kurangi gerak dihormati');
  assert.ok(/SWIPE_SCROLLABLE_MIN_PX|scrollWidth\) - Number\(d\.clientWidth\) > 8/.test(src), 'wilayah gulir mendatar diperiksa dari sisa gulirannya');
  assert.ok(/Math\.abs\(dx\) >= Math\.abs\(dy\) \* SWIPE_ANGLE_RATIO/.test(src), 'arah mendatar lebih ketat dari vertikal');
  assert.ok(/passive: false/.test(src), 'penangan sentuh yang mengambil alih gestur tidak pasif');
});
test('animasi geser ada di CSS: tarikan, tab masuk, pil indikator, dan dimatikan saat kurangi gerak/dicetak', () => {
  assert.ok(/\.main-col\.swipe-dragging\{transition:none!important\}/.test(css), 'tidak ada transisi yang melawan tarikan jari');
  assert.ok(/\.view\.swipe-in-next\{animation:view-in-next/.test(css));
  assert.ok(/\.view\.swipe-in-prev\{animation:view-in-prev/.test(css));
  assert.ok(/@keyframes view-in-next\{from\{transform:translate3d\(26%,0,0\);opacity:\.25\}/.test(css));
  assert.ok(/@keyframes view-in-prev\{from\{transform:translate3d\(-26%,0,0\);opacity:\.25\}/.test(css));
  assert.ok(/\.bottom-nav \.nav-indicator\{position:absolute[^}]*pointer-events:none/.test(css));
  assert.ok(/@media\(prefers-reduced-motion:reduce\)\{[^}]*swipe-in-next[^}]*animation:none/.test(css), 'kurangi gerak: animasi geser dimatikan');
  assert.ok(/@media print\{[^}]*swipe-in-next[^}]*animation:none/.test(css), 'saat dicetak animasi dimatikan');
  assert.ok(/\.bottom-nav\{position:fixed/.test(css), 'navigasi bawah jadi acuan posisi pil indikator');
  const frames = css.slice(css.indexOf('@keyframes view-in-next'), css.indexOf('.bottom-nav .nav-indicator'));
  assert.ok(!/blur|filter|box-shadow/.test(frames), 'animasi tab hanya transform + opacity, tanpa efek berat');
  assert.ok(/animation:view-in-(next|prev) \.21s cubic-bezier/.test(css), 'durasi singkat dengan easing halus');
});
test('kode animasi hanya memakai transform/opacity (murah untuk GPU)', () => {
  const writes = [...src.matchAll(/style\.(\w+)\s*=/g)].map(m => m[1]);
  for (const w of writes) assert.ok(['transform', 'opacity', 'transition', 'willChange', 'touchAction', 'width'].includes(w), `tidak menulis properti tata letak: ${w}`);
});

console.log('Geser antar tab: regresi tab terasa "nyangkut"');
test('aturan pembatalan klik: hanya geseran yang benar-benar berpindah tab', () => {
  assert.equal(run('swipeNeedsClickGuard(1)'), true, 'geser ke tab berikutnya: klik yang menyusul dibatalkan');
  assert.equal(run('swipeNeedsClickGuard(-1)'), true, 'geser ke tab sebelumnya juga dibatalkan');
  assert.equal(run('swipeNeedsClickGuard(0)'), false, 'geseran yang belum memutuskan apa pun tidak membatalkan klik');
  assert.equal(run('swipeNeedsClickGuard("")'), false);
});
test('geseran yang batal (kembali ke tempat semula) tidak menelan klik berikutnya', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const t = { closest: () => null };
  h.fire('pointerdown', pointer('touch', 330, 400, t));
  h.clock.advance(300);                                   // gerakan pelan: bukan flick
  h.fire('pointermove', pointer('touch', 290, 402, t));
  h.fire('pointerup', pointer('touch', 290, 402, t));
  h.clock.advance(200);
  assert.deepEqual(h.switched, [], 'geseran 40 px pelan belum cukup: tab tetap');
  let stopped = 0, prevented = 0;
  h.fireDoc('click', { stopPropagation: () => stopped++, preventDefault: () => prevented++ });
  assert.equal(stopped, 0, 'klik setelah geseran yang batal tetap sampai ke tombol');
  assert.equal(prevented, 0);
});
test('klik di navigasi bawah selalu diteruskan walau baru saja menggeser', () => {
  const h = harness({ width: 393, current: 'viewStock' });
  const t = { closest: () => null };
  h.fire('pointerdown', pointer('touch', 330, 400, t));
  h.clock.advance(60);
  h.fire('pointermove', pointer('touch', 150, 402, t));    // geseran nyata: pindah tab
  h.fire('pointerup', pointer('touch', 150, 402, t));
  h.clock.advance(200);
  assert.deepEqual(h.switched, ['viewDashboard'], 'masih berpindah tab seperti sebelumnya');
  let stopped = 0;
  h.main.contains = () => false;                           // sasaran di luar kolom utama: navigasi bawah / rail
  h.fireDoc('click', { target: h.bottomTabs[0], stopPropagation: () => stopped++, preventDefault: () => {} });
  assert.equal(stopped, 0, 'ketukan tab di navigasi bawah tidak ditelan masa tenggang');
  h.main.contains = () => true;                            // sasaran di dalam kolom utama: tombol di bawah jari
  h.fireDoc('click', { target: h.target(), stopPropagation: () => stopped++, preventDefault: () => {} });
  assert.equal(stopped, 1, 'klik tombol di kolom utama tetap dibatalkan setelah geser');
});
test('jari menyentuh lagi di tengah animasi keluar: pil indikator tidak menggantung di antara dua tab', () => {
  const h = harness({ width: 393, current: 'viewSearch' });
  const t = { closest: () => null };
  h.fire('pointerdown', pointer('touch', 330, 400, t));
  h.clock.advance(60);
  h.fire('pointermove', pointer('touch', 120, 402, t));    // niat jelas: pindah ke tab berikutnya
  h.fire('pointerup', pointer('touch', 120, 402, t));
  h.clock.advance(40);                                     // animasi keluar baru berjalan sebagian
  h.fire('pointerdown', pointer('touch', 200, 400, t));    // pengguna menyentuh layar lagi: animasi dibatalkan
  const pil = h.inserted[0];
  const posPil = () => Number(/translate3d\((-?\d+)px/.exec(pil.style.transform)[1]);
  const iAktif = h.bottomTabs.findIndex(x => x.classes.has('active'));
  const wPil = Number(pil.style.width.replace('px', ''));
  assert.equal(posPil(), Math.round(iAktif * 74 + (74 - wPil) / 2), 'pil kembali tepat di bawah tab yang masih aktif');
  h.fire('pointerup', pointer('touch', 200, 400, t));
  h.clock.advance(600);
  assert.deepEqual(h.switched, [], 'animasi yang dibatalkan tidak memindahkan tab');
  assert.equal(posPil(), Math.round(iAktif * 74 + (74 - wPil) / 2), 'pil tetap di tab aktif setelah sentuhan kedua selesai');
});

console.log(`\n${pass} lulus, ${fail} gagal`);
if (fail) process.exit(1);
