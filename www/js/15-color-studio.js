(() => {
'use strict';
const $=id=>document.getElementById(id),dialog=$('colorPickerDialog'),open=$('warnaPickerOpenBtn'),native=$('warnaManualInput');
if(!dialog||!open||!native)return;
const hue=$('colorHueInput'),sat=$('colorSaturationInput'),light=$('colorLightnessInput'),hex=$('colorPickerHex'),outsideHex=$('warnaManualHex'),preview=$('colorPickerPreviewSwatch'),previewHex=$('colorPickerPreviewHex'),swatch=$('warnaPickerSwatch'),closeButton=dialog.querySelector('.color-picker-close');
 // A fixed element inside transformed/filtered settings cards can be trapped below bottom-nav.
 // Portal it to body once so its z-index is compared at the document root.
 if(dialog.parentNode!==document.body)document.body.appendChild(dialog);
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),clean=v=>/^#?[0-9a-f]{6}$/i.test(String(v||'').trim())?'#'+String(v).trim().replace(/^#/,'').toUpperCase():null;
const rgbToHsl=v=>{const x=clean(v)||'#3557D8',r=parseInt(x.slice(1,3),16)/255,g=parseInt(x.slice(3,5),16)/255,b=parseInt(x.slice(5,7),16)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let H=0,S=0,L=(max+min)/2;if(d){S=d/(1-Math.abs(2*L-1));if(max===r)H=60*(((g-b)/d)%6);else if(max===g)H=60*((b-r)/d+2);else H=60*((r-g)/d+4)}return [Math.round((H+360)%360),Math.round(S*100),Math.round(L*100)]};
const hslToHex=(h,s,l)=>{h=((+h%360)+360)%360;s=clamp(+s,0,100)/100;l=clamp(+l,0,100)/100;const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;let r=0,g=0,b=0;if(h<60)[r,g,b]=[c,x,0];else if(h<120)[r,g,b]=[x,c,0];else if(h<180)[r,g,b]=[0,c,x];else if(h<240)[r,g,b]=[0,x,c];else if(h<300)[r,g,b]=[x,0,c];else [r,g,b]=[c,0,x];return '#'+[r,g,b].map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase()};
let current='#3557D8',lastFocus=null;
const paint=(v,fromHex=false)=>{current=clean(v)||current;if(fromHex){const a=rgbToHsl(current);hue.value=a[0];sat.value=a[1];light.value=a[2]}hex.value=current;preview.style.background=current;previewHex.textContent=current;swatch.style.background=current;$('colorHueValue').textContent=hue.value+'°';$('colorSaturationValue').textContent=sat.value+'%';$('colorLightnessValue').textContent=light.value+'%';dialog.style.setProperty('--picker-color',current)};
const fromSliders=()=>paint(hslToHex(hue.value,sat.value,light.value));
const openDialog=()=>{lastFocus=document.activeElement;paint(native.value||outsideHex.value||current,true);dialog.hidden=false;document.body.classList.add('color-picker-open');if(closeButton)closeButton.focus({preventScroll:true});};
const closeDialog=()=>{dialog.hidden=true;document.body.classList.remove('color-picker-open');if(lastFocus?.focus)lastFocus.focus({preventScroll:true})};
open.addEventListener('click',openDialog);[hue,sat,light].forEach(el=>el.addEventListener('input',fromSliders));hex.addEventListener('input',()=>{const v=clean(hex.value);if(v)paint(v,true)});hex.addEventListener('blur',()=>hex.value=current);
dialog.querySelectorAll('[data-color-preset]').forEach(b=>b.addEventListener('click',()=>paint(b.dataset.colorPreset,true)));dialog.querySelectorAll('[data-color-close]').forEach(b=>b.addEventListener('click',closeDialog));
$('colorPickerApplyBtn').addEventListener('click',()=>{native.value=current;outsideHex.value=current;native.dispatchEvent(new Event('input',{bubbles:true}));native.dispatchEvent(new Event('change',{bubbles:true}));closeDialog()});
native.addEventListener('input',()=>{outsideHex.value=native.value;swatch.style.background=native.value});
const applyHex=()=>{const v=clean(outsideHex.value);if(!v){outsideHex.setAttribute('aria-invalid','true');return}outsideHex.removeAttribute('aria-invalid');native.value=v;native.dispatchEvent(new Event('input',{bubbles:true}));native.dispatchEvent(new Event('change',{bubbles:true}));paint(v,true)};
$('warnaManualTerapkanBtn').addEventListener('click',applyHex,true);outsideHex.addEventListener('input',()=>{const v=clean(outsideHex.value);if(v){outsideHex.removeAttribute('aria-invalid');native.value=v;swatch.style.background=v}});outsideHex.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyHex()}});
document.addEventListener('keydown',e=>{if(!dialog.hidden&&e.key==='Escape'){e.preventDefault();closeDialog()}});
paint(native.value||'#3557D8',true);
})();
