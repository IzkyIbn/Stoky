/* Custom glass controls — isolated from inventory/business logic. */
(() => {
  'use strict';
  const root=document.documentElement;
  const $=id=>document.getElementById(id);
  const opacity=$('kacaOpacityInput'),blur=$('kacaBlurInput');
  if(!opacity||!blur)return;
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,Number(v)));
  const save=(key,value)=>{try{localStorage.setItem(key,String(value));}catch(_){}};
  const remove=key=>{try{localStorage.removeItem(key);}catch(_){}};
  const opacityOut=$('kacaOpacityValue'),blurOut=$('kacaBlurValue');
  const apply=(persist)=>{
    const alpha=clamp(opacity.value,55,98),strength=clamp(blur.value,0,2.5);
    opacity.value=String(alpha);blur.value=String(strength);
    root.setAttribute('data-kaca','sedang');
    root.setAttribute('data-kaca-custom','true');
    root.style.setProperty('--kaca-custom-opacity',alpha+'%');
    root.style.setProperty('--kaca-custom-alpha',String(alpha/100));
    root.style.setProperty('--kaca-custom-blur',String(strength));
    if(opacityOut)opacityOut.textContent=alpha+'%';
    if(blurOut)blurOut.textContent=strength.toFixed(1)+'×';
    if(persist){save('stoky_kaca_custom_opacity',alpha);save('stoky_kaca_custom_blur',strength);}
  };
  const restore=()=>{
    try{
      const a=Number(localStorage.getItem('stoky_kaca_custom_opacity'));
      const b=Number(localStorage.getItem('stoky_kaca_custom_blur'));
      if(Number.isFinite(a)&&a>=55&&a<=98&&Number.isFinite(b)&&b>=0&&b<=2.5){
        opacity.value=String(a);blur.value=String(b);apply(false);
      }
    }catch(_){}
  };
  const clear=(resetPreset)=>{
    remove('stoky_kaca_custom_opacity');remove('stoky_kaca_custom_blur');
    root.removeAttribute('data-kaca-custom');
    root.style.removeProperty('--kaca-custom-opacity');
    root.style.removeProperty('--kaca-custom-alpha');
    root.style.removeProperty('--kaca-custom-blur');
    opacity.value='82';blur.value='1';
    if(resetPreset){
      root.setAttribute('data-kaca','sedang');
      save('stok_hp_v4_tampilan_kaca','sedang');
      document.querySelectorAll('#kacaOptions [data-kaca-opsi]').forEach(button=>{
        const active=button.getAttribute('data-kaca-opsi')==='sedang';
        button.setAttribute('aria-checked',active?'true':'false');
        button.tabIndex=active?0:-1;
      });
    }
    if(opacityOut)opacityOut.textContent='82%';
    if(blurOut)blurOut.textContent='1.0×';
  };
  opacity.addEventListener('input',()=>apply(false));
  blur.addEventListener('input',()=>apply(false));
  opacity.addEventListener('change',()=>apply(true));
  blur.addEventListener('change',()=>apply(true));
  const reset=$('glassTuningResetBtn');
  if(reset)reset.addEventListener('click',()=>clear(true));
  document.querySelectorAll('#kacaOptions [data-kaca-opsi]').forEach(button=>{
    button.addEventListener('click',()=>clear(false));
  });
  restore();
})();
