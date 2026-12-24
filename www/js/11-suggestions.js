// Saran transparan dan dinamis dari data lokal. Tidak pernah mengubah kuantitas stok.
const K_SUGGESTION_LIST = 'stok_hp_v4_suggestion_restock_list';
const suggestionEscape = value => esc(value == null ? '' : String(value));
const suggestionLoadList = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(K_SUGGESTION_LIST) || '[]');
    return Array.isArray(parsed) ? parsed.filter(x => x && typeof x.id === 'string') : [];
  } catch (_) { return []; }
};
const suggestionSourceLinks = keys => (keys || []).map(key => {
  const source = SUGGESTION_SOURCES[key];
  if (!source) return '';
  return `<a class="suggest-source-link" href="${suggestionEscape(source.url)}" target="_blank" rel="noopener noreferrer">${suggestionEscape(source.label)} ↗</a>`;
}).join('');
const suggestionConfidenceClass = item => /rendah/i.test(item.confidence || '') ? 'low' : /tinggi/i.test(item.confidence || '') ? 'high' : 'mid';
const suggestionCategoryMatch = (inventory, item) => {
  const category = String(inventory?.category || '').toLowerCase();
  const name = String(inventory?.name || '').toLowerCase();
  const itemCats = item.inventoryCategories || [];
  return itemCats.some(word => category.includes(word) || name.includes(word));
};
const suggestionBoundaryMatch = (text, term) => {
  const safe = String(term).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!safe) return false;
  try { return new RegExp(`(^|[^a-z0-9])${safe}(?=$|[^a-z0-9])`, 'i').test(text); } catch (_) { return false; }
};
const suggestionInventoryMatches = item => {
  if (!Array.isArray(items) || !(item.inventoryTerms || []).length) return [];
  return items.filter(stock => {
    if (!stock || !suggestionCategoryMatch(stock, item)) return false;
    const text = [stock.sku, stock.name, stock.category, stock.brand, stock.notes].filter(Boolean).join(' ');
    return item.inventoryTerms.some(term => suggestionBoundaryMatch(text, term));
  });
};
const suggestionThreshold = stock => {
  const fallback = typeof stockSettings === 'object' && stockSettings && Number.isFinite(Number(stockSettings.low)) ? Number(stockSettings.low) : 3;
  const raw = Number(stock.min_qty);
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
};
const suggestionInventorySignal = item => {
  const matches = suggestionInventoryMatches(item);
  if (!matches.length) return { matches: [], rank: 0, label: 'Belum ada SKU kategori/model yang cocok terdeteksi di stok' };
  const rows = matches.map(stock => {
    const qty = Number(stock.qty);
    const safeQty = Number.isFinite(qty) ? qty : null;
    const threshold = suggestionThreshold(stock);
    return { stock, qty: safeQty, threshold, low: safeQty !== null && safeQty <= threshold };
  });
  const low = rows.some(row => row.low);
  const high = rows.some(row => row.qty !== null && row.qty > row.threshold);
  const label = low ? 'Ada SKU cocok di bawah/tepat ambang stok' : high ? 'SKU cocok terdeteksi, stok di atas ambang' : 'SKU cocok terdeteksi; jumlah belum terbaca';
  return { matches: rows, rank: low ? 1 : 0, label };
};
const suggestionEvidenceCount = item => (item.partEvidenceSources || []).filter(key => !!SUGGESTION_SOURCES[key]).length;
const suggestionPriority = item => {
  const stock = suggestionInventorySignal(item);
  const confidence = /rendah/i.test(item.confidence || '') ? 0 : /tinggi/i.test(item.confidence || '') ? 2 : 1;
  return stock.rank * 10000 + suggestionEvidenceCount(item) * 100 + confidence;
};
const suggestionCard = item => {
const signal=suggestionInventorySignal(item),models=(item.models||[]).map(model=>`<span class="suggest-model-chip"><span>${suggestionEscape(model.name)}</span><code>${suggestionEscape(model.code)}</code></span>`).join(''),evidenceCount=suggestionEvidenceCount(item),stockRows=signal.matches.map(({stock,qty,threshold})=>`<div class="suggest-stock-row"><strong>${suggestionEscape(stock.name||stock.sku||'SKU toko')}</strong><span>${qty==null?'qty tidak terbaca':`${qty} unit`} · ambang ${threshold}</span></div>`).join(''),low=signal.rank===1,label=item.category==='lcd'?'DISPLAY':item.category==='battery'?'POWER':'COMPONENT',component=item.component||(item.category==='lcd'?'Rakitan LCD / display':'Komponen sparepart'),partLabel=item.category==='battery'?'Model baterai':'Kode part',partCode=item.batteryModel||item.partModel||'Kode part perlu diverifikasi';
return `<article class="suggest-card suggest-card-modern" data-suggestion-id="${suggestionEscape(item.id)}">
<div class="suggest-card-top"><span class="suggest-kind ${item.category==='lcd'?'lcd':item.category==='battery'?'battery':'other'}"><i></i>${label}</span><span class="suggest-confidence ${suggestionConfidenceClass(item)}">Bukti ${suggestionEscape(item.confidence)}</span></div>
<div class="suggest-device-hero"><span class="suggest-device-glyph" aria-hidden="true">${item.category==='lcd'?'▣':item.category==='battery'?'▰':'⌁'}</span><div><span class="suggest-field-kicker">PERANGKAT</span><h3>${suggestionEscape(item.deviceName||item.brand||'Belum ditentukan')}</h3><p>${suggestionEscape(item.seriesName||'Seri perlu diverifikasi')}</p></div></div>
<div class="suggest-part-highlight"><div><span class="suggest-field-kicker">KOMPONEN YANG DISARANKAN</span><strong>${suggestionEscape(component)}</strong></div><code aria-label="${suggestionEscape(partLabel)}: ${suggestionEscape(partCode)}">${suggestionEscape(partLabel)} · ${suggestionEscape(partCode)}</code></div>
<div class="suggest-compatibility"><div class="suggest-section-label"><span>MODEL UNIT KOMPATIBEL</span><small>${(item.models||[]).length} varian</small></div><div class="suggest-model-list">${models||'<span class="suggest-model-chip"><span>Belum tervalidasi</span><code>Perlu cek fisik</code></span>'}</div></div>
<div class="suggest-stock-panel" data-priority="${low?'stock-low':'catalog'}"><div class="suggest-stock-head"><span class="suggest-stock-icon">${low?'↘':'◉'}</span><div><span class="suggest-field-kicker">KESESUAIAN STOK TOKO</span><strong>${suggestionEscape(signal.label)}</strong></div></div>${stockRows||`<p>Belum ada SKU yang cocok terdeteksi. Sinyal ini membaca data stok lokal, bukan riwayat penjualan.</p>`}</div>
<div class="suggest-card-details"><details class="suggest-detail"><summary>Alasan &amp; relevansi</summary><p>${suggestionEscape(item.reason)}</p></details><details class="suggest-detail caution"><summary>Peringatan kompatibilitas</summary><p>${suggestionEscape(item.caution)}</p></details></div>
<div class="suggest-card-foot"><span>${evidenceCount} referensi kode/model · ${suggestionEscape(SUGGESTION_RESEARCH_DATE)}</span><button class="btn btn-primary suggest-save-btn" type="button" data-save-suggestion="${suggestionEscape(item.id)}">Simpan kandidat</button></div><div class="suggest-sources"><span>SUMBER REFERENSI</span>${suggestionSourceLinks(item.sources)}</div><p class="suggest-confidence-note">${suggestionEscape(item.confidenceNote)}</p></article>`;
};
const suggestionRenderSaved = () => {
  const list = suggestionLoadList();
  $('suggestSavedCount').textContent = `${list.length} item`; const savedSummary=$('suggestionSavedSummary');if(savedSummary)savedSummary.textContent=String(list.length);
  $('suggestionSavedList').innerHTML = list.length ? list.map(entry => {
    const modelList = Array.isArray(entry.models) ? entry.models.map(m => `${m.name || ''} ${m.code || ''}`.trim()).join(' · ') : String(entry.models || '');
    const battery = entry.batteryModel ? ` · Baterai ${entry.batteryModel}` : '';
    const title = entry.deviceName ? `${entry.deviceName} · ${entry.component || entry.category}` : entry.title;
    return `<div class="suggest-saved-row"><div><strong>${suggestionEscape(title)}</strong><span>${suggestionEscape(entry.category)} · ${suggestionEscape(entry.seriesName || '')} · ${suggestionEscape(modelList)}${suggestionEscape(battery)} · disimpan ${suggestionEscape(new Date(entry.addedAt).toLocaleDateString('id-ID'))}</span></div><button class="btn btn-sm" type="button" data-remove-suggestion="${suggestionEscape(entry.id)}" aria-label="Hapus ${suggestionEscape(title)} dari daftar">Hapus dari daftar</button></div>`;
  }).join('') : '<div class="suggest-saved-empty">Belum ada kandidat. Pilih “Simpan kandidat restock” lalu konfirmasi untuk menambah pengingat.</div>';
  const saved = new Set(list.map(x => x.id));
  document.querySelectorAll('[data-save-suggestion]').forEach(button => {
    const already = saved.has(button.dataset.saveSuggestion);
    button.disabled = already;
    button.textContent = already ? 'Sudah di daftar' : 'Simpan kandidat restock';
    button.setAttribute('aria-label', already ? 'Kandidat sudah tersimpan' : `Simpan ${button.closest('.suggest-card')?.querySelector('.suggest-identity-field strong')?.textContent || 'kandidat'} ke daftar restock`);
  });
};
const suggestionRender = () => {
  const total=SUGGESTION_ITEMS.length,low=SUGGESTION_ITEMS.filter(item=>suggestionInventorySignal(item).rank===1).length;
  const totalEl=$('suggestionTotalCount'),lowEl=$('suggestionLowCount');if(totalEl)totalEl.textContent=String(total);if(lowEl)lowEl.textContent=String(low);
  const groups = { lcd: $('suggestionCardsLCD'), battery: $('suggestionCardsBattery'), other: $('suggestionCardsOther') };
  Object.entries(groups).forEach(([category, container]) => {
    if (!container) return;
    const candidates = SUGGESTION_ITEMS.filter(item => item.category === category).slice().sort((a, b) => suggestionPriority(b) - suggestionPriority(a));
    container.innerHTML = candidates.map(suggestionCard).join('');
    const count = document.querySelector(`[data-suggestion-count="${category}"]`);
    if (count) count.textContent = `${candidates.length} kandidat`;
  });
  $('suggestionSources').innerHTML = `<p>Ditinjau ${suggestionEscape(SUGGESTION_RESEARCH_DATE)}. Jumlah sumber hanya menunjukkan referensi kode/model, bukan angka penjualan. Sumber resmi dipisahkan dari katalog/marketplace pihak ketiga.</p>${Object.values(SUGGESTION_SOURCES).map(source => `<a class="suggest-source-link" href="${suggestionEscape(source.url)}" target="_blank" rel="noopener noreferrer">${suggestionEscape(source.label)} ↗</a>`).join('')}`;
  suggestionRenderSaved();
};
const suggestionSaveConfirmed = id => {
  const item = SUGGESTION_ITEMS.find(x => x.id === id);
  if (!item) return;
  const list = suggestionLoadList();
  if (list.some(x => x.id === item.id)) { toast('Kandidat ini sudah ada di daftar restock.'); return; }
  const title = `${item.deviceName || item.brand} · ${item.component || 'Sparepart'}`;
  openConfirm('Simpan kandidat restock?', `Simpan “${title}” ke daftar pengingat? Ini hanya menyimpan kandidat lokal, tidak menambah SKU dan tidak mengubah jumlah stok.`, () => {
    const current = suggestionLoadList();
    if (current.some(x => x.id === item.id)) return;
    current.unshift(suggestionRestockEntry(item));
    try { localStorage.setItem(K_SUGGESTION_LIST, JSON.stringify(current)); }
    catch (_) { toast('Penyimpanan penuh. Kandidat belum tersimpan.'); return; }
    suggestionRenderSaved();
    toast('Kandidat disimpan. Jumlah stok tidak berubah.');
  });
};
const suggestionRemoveConfirmed = id => {
  const entry = suggestionLoadList().find(x => x.id === id);
  if (!entry) return;
  openConfirm('Hapus dari daftar kandidat?', `Hapus “${entry.title}” dari daftar pengingat? Jumlah stok tidak berubah.`, () => {
    try { localStorage.setItem(K_SUGGESTION_LIST, JSON.stringify(suggestionLoadList().filter(x => x.id !== id))); }
    catch (_) { toast('Tidak dapat memperbarui daftar.'); return; }
    suggestionRenderSaved();
    toast('Kandidat dihapus dari daftar.');
  });
};
// Tombol simpan/hapus saran ada di dalam daftar yang digambar ulang, termasuk saat tab Saran baru
// dibuka (suggestionRender dijadwalkan setelah tab muncul). Bila daftar digambar ulang antara jari
// menekan dan mengangkat, peristiwa "click" tidak pernah sampai ke tombol sehingga tombolnya tampak
// nyangkut. Karena itu aksi yang sama dipasang juga di jalur ketukan, dengan penanda supaya satu
// ketukan tidak dihitung dua kali oleh jalur click (lihat pasangAksiKetuk di 02-core.js).
const tanganiSimpanSaran = (event) => {
  const button = event.target.closest('[data-save-suggestion]');
  if (!button || button.disabled) return;
  const id = button.dataset.saveSuggestion;
  if (sudahDitanganiKetukan(`saran:${id}`)) return;
  suggestionSaveConfirmed(id);
};
const tanganiHapusSaran = (event) => {
  const button = event.target.closest('[data-remove-suggestion]');
  if (!button) return;
  const id = button.dataset.removeSuggestion;
  if (sudahDitanganiKetukan(`pengingat:${id}`)) return;
  suggestionRemoveConfirmed(id);
};
['suggestionCardsLCD', 'suggestionCardsBattery', 'suggestionCardsOther'].forEach(wadah => {
  const el = $(wadah); if (el) el.addEventListener('click', tanganiSimpanSaran);
});
$('suggestionSavedList').addEventListener('click', tanganiHapusSaran);
pasangAksiKetuk('[data-save-suggestion]', el => (el.disabled ? null : el.dataset.saveSuggestion), id => {
  tandaiKetukan(`saran:${id}`);
  suggestionSaveConfirmed(id);
});
pasangAksiKetuk('[data-remove-suggestion]', el => el.dataset.removeSuggestion, id => {
  tandaiKetukan(`pengingat:${id}`);
  suggestionRemoveConfirmed(id);
});
document.addEventListener('click', event => {
  if (event.target.closest('[data-view="viewSuggestions"]')) setTimeout(suggestionRender, 0);
});
suggestionRender();
