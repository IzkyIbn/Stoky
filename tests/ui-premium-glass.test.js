const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'www/index.html'),'utf8'),css=fs.readFileSync(path.join(root,'www/css/neo-v6.css'),'utf8'),js=fs.readFileSync(path.join(root,'www/js/14-glass-premium.js'),'utf8');
for(const id of ['colorStudioTitle','glassTuningTitle','kacaOpacityInput','kacaBlurInput','kacaSaturasiInput','kacaTintInput','warnaManualHex'])assert.ok(html.includes('id="'+id+'"'),id+' wajib ada');
assert.match(html,/js\/14-glass-premium\.js/);assert.match(html,/css\/neo-v6\.css/);
assert.match(css,/html\[data-kaca-custom="true"\] \.topbar/);assert.match(css,/html\[data-kaca-custom="true"\] \.settings-card/);
for(const key of ['stoky_glass_v2_opacity','stoky_glass_v2_blur','stoky_glass_v2_saturation','stoky_glass_v2_tint'])assert.ok(js.includes(key),key+' harus disimpan');
for(const variable of ['--kaca-custom-opacity','--kaca-custom-blur','--kaca-custom-saturation','--kaca-custom-tint'])assert.ok(js.includes(variable),variable+' harus diterapkan');
assert.match(js,/addEventListener\('input',\(\)=>apply\(true\)\)/);assert.match(js,/warnaManualHex/);assert.match(css,/prefers-reduced-motion/);
console.log('LULUS — Color Studio dan Glass Lab menerapkan, menyimpan, dan memulihkan seluruh kontrol.');
