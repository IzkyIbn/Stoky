/* Stoky Glass Lab — live, persistent material controls. */
(() => {
  'use strict';
  const root=document.documentElement,$=id=>document.getElementById(id);
  const opacity=$('kacaOpacityInput'),blur=$('kacaBlurInput'),saturation=$('kacaSaturasiInput'),tint=$('kacaTintInput');
  if(!opacity||!blur||!saturation||!tint)return;
  const KEYS={opacity:'stoky_glass_v2_opacity',blur:'stoky_glass_v2_blur',saturation:'stoky_glass_v2_saturation',tint:'stoky_glass_v2_tint'};
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,Number(v)));
  const validHex=v=>/^#[0-9a-f]{6}$/i.test(String(v||''));
  const save=(k,v)=>{try{localStorage.setItem(k,String(v));}catch(_){}},remove=k=>{try{localStorage.removeItem(k);}catch(_){}};
  const out=(id,v)=>{const el=$(id);if(el)el.textContent=v;};
  const apply=(persist=true)=>{
  const a=clamp(opacity.value,30,98),b=clamp(blur.value,0,3),s=clamp(saturation.value,50,200),t=validHex(tint.value)?tint.value.toLowerCase():'#d6a84f';
  opacity.value=String(a);blur.value=String(b);saturation.value=String(s);tint.value=t;
  root.setAttribute('data-kaca','sedang');root.setAttribute('data-kaca-custom','true');
  if(root.style && typeof root.style.setProperty === 'function'){
    root.style.setProperty('--kaca-custom-opacity',a+'%');root.style.setProperty('--kaca-custom-alpha',String(a/100));
    root.style.setProperty('--kaca-custom-blur',String(b));root.style.setProperty('--kaca-custom-saturation',s+'%');root.style.setProperty('--kaca-custom-tint',t);
  }
  out('kacaOpacityValue',a+'%');out('kacaBlurValue',b.toFixed(1)+'×');out('kacaSaturasiValue',s+'%');out('kacaTintValue',t.toUpperCase());out('glassPreviewStatus',a+'% · '+b.toFixed(1)+'×');
  if(persist){save(KEYS.opacity,a);save(KEYS.blur,b);save(KEYS.saturation,s);save(KEYS.tint,t);}
  };
  const restore=()=>{
  try{const a=localStorage.getItem(KEYS.opacity),b=localStorage.getItem(KEYS.blur),s=localStorage.getItem(KEYS.saturation),t=localStorage.getItem(KEYS.tint);
    if(a!==null&&Number.isFinite(Number(a)))opacity.value=String(clamp(a,30,98));
    if(b!==null&&Number.isFinite(Number(b)))blur.value=String(clamp(b,0,3));
    if(s!==null&&Number.isFinite(Number(s)))saturation.value=String(clamp(s,50,200));
    if(validHex(t))tint.value=t;
  }catch(_){} apply(false);
  };
  [opacity,blur,saturation,tint].forEach(el=>{el.addEventListener('input',()=>apply(true));el.addEventListener('change',()=>apply(true));});
  const reset=$('glassTuningResetBtn');
  if(reset)reset.addEventListener('click',()=>{
  Object.values(KEYS).forEach(remove);opacity.value='82';blur.value='1';saturation.value='120';tint.value='#d6a84f';
  apply(false);root.removeAttribute('data-kaca-custom');
  if(root.style && typeof root.style.removeProperty === 'function')['--kaca-custom-opacity','--kaca-custom-alpha','--kaca-custom-blur','--kaca-custom-saturation','--kaca-custom-tint'].forEach(k=>root.style.removeProperty(k));
  root.setAttribute('data-kaca','sedang');save('stok_hp_v4_tampilan_kaca','sedang');
  });
  document.querySelectorAll('#kacaOptions [data-kaca-opsi]').forEach(button=>button.addEventListener('click',()=>{
  Object.values(KEYS).forEach(remove);root.removeAttribute('data-kaca-custom');
  if(root.style)['--kaca-custom-opacity','--kaca-custom-alpha','--kaca-custom-blur','--kaca-custom-saturation','--kaca-custom-tint'].forEach(k=>root.style.removeProperty(k));
  }));
  const color=$('warnaManualInput'),hex=$('warnaManualHex');
  if(color&&hex){
  const sync=()=>{hex.value=color.value.toUpperCase();};
  const dispatch=(type)=>color.dispatchEvent(new Event(type,{bubbles:true}));
  color.addEventListener('input',sync);color.addEventListener('change',sync);
  hex.addEventListener('input',()=>{if(validHex(hex.value)){color.value=hex.value.toLowerCase();dispatch('input');}});
  hex.addEventListener('change',()=>{if(validHex(hex.value)){color.value=hex.value.toLowerCase();dispatch('input');dispatch('change');}});
  const resetColor=$('warnaManualResetBtn');if(resetColor)resetColor.addEventListener('click',()=>setTimeout(sync,0));
  sync();
  }
  restore();
})();
