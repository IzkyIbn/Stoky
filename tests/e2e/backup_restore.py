import json, re, sys, tempfile, os
from playwright.sync_api import sync_playwright
URL=os.environ.get('STOKY_WEB','http://127.0.0.1:8765/index.html')
errs=[]; results=[]
def ok(name,cond,info=''):
    results.append((name,bool(cond),info)); print(('PASS' if cond else 'FAIL'),name,info if not cond else '')
def toast(p): return p.inner_text('#toast')
def diabaikan(pesan):
    # 'An invalid form control with name=... is not focusable' datang dari validasi form bawaan
    # peramban saat audit menekan tombol "Simpan" milik modal yang sedang tertutup (pemakai asli
    # tidak bisa menekannya, jadi bukan galat pemakaian). favicon tidak pernah disajikan server uji.
    # CsvExport.save sengaja dibuat melempar Error('x') pada fase backup native untuk menguji
    # pesan gagal dan pemulihan tombol; console.error dari injeksi kegagalan spesifik ini diharapkan.
    return ('favicon' in pesan
            or 'An invalid form control with name=' in pesan
            or ('Error: x' in pesan and 'CsvExport.save' in pesan))
with sync_playwright() as pw:
    b=pw.chromium.launch(); ctx=b.new_context(viewport={'width':1280,'height':900},accept_downloads=True)
    p=ctx.new_page()
    p.on('pageerror',lambda e:errs.append('pageerror: '+str(e)))
    p.on('console',lambda m:errs.append('console.error: '+m.text) if m.type=='error' and not diabaikan(m.text) else None)
    p.on('dialog',lambda d:d.accept())
    p.goto(URL); p.wait_for_load_state('load')
    p.evaluate("switchView('viewStock')")
    n0=p.evaluate("items.length"); ok('aplikasi memuat data contoh',n0==7,n0)
    # A. backup (jalur web)
    with p.expect_download() as dl: p.click('#backupJsonBtn')
    d=dl.value; path=os.path.join(tempfile.gettempdir(),d.suggested_filename); d.save_as(path)
    ok('nama file backup berformat backup-toko-YYYY-MM-DD.json',re.fullmatch(r'backup-toko-sparepart-\d{4}-\d{2}-\d{2}\.json',d.suggested_filename),d.suggested_filename)
    data=json.load(open(path)); ok('isi backup: 7 barang + stockSettings + meta',len(data['items'])==7 and data['stockSettings']=={'low':3,'safe':6} and data['meta']['schema']==2)
    p.wait_for_timeout(100); ok('toast sukses backup','Backup disimpan' in toast(p),toast(p))
    ok('log BACKUP tercatat',p.evaluate("logs[0].text.startsWith('Backup JSON (7')"))
    # B. ubah data lalu restore -> harus kembali
    p.evaluate("items.splice(0,3); items[0].qty=99; stockSettings={low:1,safe:2}; renderAll()")
    ok('data sengaja diubah',p.evaluate("items.length")==4)
    p.set_input_files('#restoreJsonInput',path); p.wait_for_selector('#confirmModal.open')
    msg=p.inner_text('#cfMsg'); ok('konfirmasi restore menyebut jumlah lama & baru','4 barang' in msg and '7 barang' in msg,msg)
    ok('belum ada yang berubah sebelum konfirmasi',p.evaluate("items.length")==4)
    # D. batal
    p.click("#confirmModal button:has-text('Batal')"); ok('batal: data tetap',p.evaluate("items.length")==4)
    # restore lagi, lanjut
    p.set_input_files('#restoreJsonInput',path); p.wait_for_selector('#confirmModal.open'); p.click('#cfOk'); p.wait_for_timeout(100)
    ok('restore: 7 barang kembali',p.evaluate("items.length")==7)
    ok('restore: ambang global kembali',p.evaluate("stockSettings.low===3&&stockSettings.safe===6"))
    ok('restore: tersimpan di localStorage',p.evaluate("JSON.parse(localStorage.getItem('stok_hp_v4_items')).length")==7)
    ok('restore: keranjang dikosongkan',p.evaluate("cart.length")==0)
    ok('toast restore','Restore berhasil' in toast(p),toast(p))
    # C. file rusak
    bad=os.path.join(tempfile.gettempdir(),'rusak.json'); open(bad,'w').write('{bukan json')
    p.set_input_files('#restoreJsonInput',bad); p.wait_for_timeout(150)
    ok('file rusak: pesan jelas, data utuh, tanpa dialog',('JSON' in toast(p)) and p.evaluate("items.length")==7 and not p.evaluate("document.getElementById('confirmModal').classList.contains('open')"),toast(p))
    p.set_input_files('#restoreJsonInput',path); p.wait_for_selector('#confirmModal.open'); ok('pilih ulang file yang sama tetap bekerja',True); p.click("#confirmModal button:has-text('Batal')")
    # restore dgn nama toko
    d2=dict(data); d2['meta']=dict(data['meta'],storeName='Toko Baru'); f2=os.path.join(tempfile.gettempdir(),'b2.json'); json.dump(d2,open(f2,'w'))
    p.set_input_files('#restoreJsonInput',f2); p.wait_for_selector('#confirmModal.open'); p.click('#cfOk'); p.wait_for_timeout(100)
    ok('nama toko dari backup diterapkan',p.inner_text('#storeNameDisplay')=='Toko Baru')
    # keyboard pada label Restore
    p.evaluate("window.__c=0; document.getElementById('restoreJsonInput').addEventListener('click',e=>{window.__c++;e.preventDefault()})")
    p.focus('.restore-json-action'); p.keyboard.press('Enter'); p.keyboard.press(' ')
    ok('label Restore: Enter dan Spasi memicu pemilih file (2 klik pada input)',p.evaluate('window.__c')==2,p.evaluate('window.__c'))
    # E. stok kosong
    p.evaluate("items=[]; renderAll()"); p.click('#backupJsonBtn'); p.wait_for_timeout(100); ok('stok kosong: backup ditolak dengan pesan','Belum ada barang' in toast(p),toast(p))
    # F. jalur native (APK)
    p.evaluate("items=SEED.map(x=>({...x})); renderAll()")
    p.evaluate("""window.__calls=[]; window.__ret={saved:true}; window.Capacitor={isNativePlatform:()=>true,Plugins:{CsvExport:{save:async a=>{window.__calls.push(a);return window.__ret}}}}""")
    p.click('#backupJsonBtn'); p.wait_for_timeout(150)
    c=p.evaluate("window.__calls[0]"); ok('native: dipanggil dengan mimeType JSON + .json',c and c['mimeType']=='application/json' and c['filename'].endswith('.json') and json.loads(c['content'])['items'].__len__()==7,c and c['filename'])
    p.evaluate("window.__ret={saved:false}; logs=[]"); p.click('#backupJsonBtn'); p.wait_for_timeout(150)
    ok('native dibatalkan: toast batal & tidak ada log sukses','dibatalkan' in toast(p) and p.evaluate("logs.length")==0,toast(p))
    p.evaluate("window.Capacitor.Plugins.CsvExport.save=async()=>{throw new Error('x')};0"); p.click('#backupJsonBtn'); p.wait_for_timeout(150)
    ok('native error: pesan gagal & tombol bisa dipakai lagi','gagal' in toast(p) and p.evaluate("backupBusy")==False,toast(p))
    errs_backup=list(errs)
    # === AUDIT SEMUA TOMBOL ===
    # Identitas tombol diambil sekali, lalu elemennya dicari ulang tepat sebelum diklik. Cara lama
    # memakai nomor urut hasil query: begitu satu aksi menggambar ulang daftarnya, nomor itu
    # menunjuk tombol lain atau tidak ada sama sekali, sehingga audit melaporkan kegagalan palsu.
    p.goto(URL); p.wait_for_load_state('load'); errs.clear()
    p.evaluate("window.Capacitor=undefined")
    kunci=p.evaluate("""[...document.querySelectorAll('button')].map((b,i)=>{b.setAttribute('data-audit',String(i));return {i,id:b.id,txt:(b.textContent||'').trim().slice(0,28),aria:b.getAttribute('aria-label')||b.title||''}})""")
    print('jumlah tombol:',len(kunci))
    bad=[]; lewat=[]
    for bt in kunci:
        nama=('#'+bt['id']) if bt['id'] else (bt['txt'] or bt['aria'] or ('tombol %d'%bt['i']))
        if bt['id']=='cfOk':
            lewat.append((nama,'tombol konfirmasi, sudah diuji di fase backup')); continue
        before=len(errs)
        try:
            # Tombol di tampilan/modal yang sedang tersembunyi tetap diklik: klik programatik
            # memang jalan di elemen tersembunyi, dan di situlah galat JS paling mudah ketahuan.
            hasil=p.evaluate("""(i)=>{const b=document.querySelector('[data-audit="'+i+'"]');
                 if(!b) return 'hilang setelah daftar digambar ulang';
                 if(b.disabled) return 'sedang nonaktif';
                 b.click(); return 'diklik';}""",bt['i'])
        except Exception as e:
            hasil='galat klik: '+str(e)[:60]
        p.wait_for_timeout(40)
        if hasil!='diklik':
            lewat.append((nama,hasil)); continue
        if len(errs)>before: bad.append((nama,errs[before:]))
        # modal yang terbuka ditutup dan tab dikembalikan agar konteks tiap tombol sama
        p.evaluate("document.querySelectorAll('.modal.open,.modal-backdrop.open,[id$=Modal].open').forEach(m=>m.classList.remove('open'));")
        p.evaluate("switchView('viewDashboard')")
    if lewat: print('tombol dilewati:',lewat)
    ok('tombol yang bisa diklik jalan tanpa error JS (%d diklik, %d dilewati)'%(len(kunci)-len(lewat),len(lewat)),not bad,bad)
    ok('tiap tombol yang dilewati punya alasan wajar (hilang/nonaktif)',
       all(any(sebab in alasan for sebab in ('hilang','nonaktif','tidak terlihat','sudah diuji')) for _,alasan in lewat),lewat)
    # tombol tanpa nama aksesibel
    noname=p.evaluate("""[...document.querySelectorAll('button')].filter(b=>!(b.textContent||'').trim() && !b.getAttribute('aria-label') && !b.title).map(b=>b.id||b.className)""")
    ok('semua tombol punya nama aksesibel (teks/aria-label/title)',not noname,noname)
    b.close()
print('\nERR backup phase:',errs_backup); print('ERR audit phase:',errs)
fails=[r for r in results if not r[1]]; print('\n%d lulus, %d gagal'%(len(results)-len(fails),len(fails))); sys.exit(1 if fails else 0)
