'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert'),root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www/index.html'),'utf8'),css=fs.readFileSync(path.join(root,'www/css/neo-v7.css'),'utf8'),css8=fs.readFileSync(path.join(root,'www/css/neo-v8.css'),'utf8'),inv=fs.readFileSync(path.join(root,'www/js/03-inventory.js'),'utf8'),picker=fs.readFileSync(path.join(root,'www/js/15-color-studio.js'),'utf8');
const checks=[
['UI v7 dimuat sekali',(html.match(/css\/neo-v7\.css/g)||[]).length===1],
['color lab dimuat sekali',(html.match(/js\/15-color-studio\.js/g)||[]).length===1],
['filter status aksesibel',/data-stock-filter="ALL" aria-pressed="true"/.test(html)&&/data-filter-count/.test(html)],
['jumlah filter dinamis',/filterCounts\s*=/.test(inv)&&/stockActiveFilterLabel/.test(inv)],
['mode tabel melewati grouping',/const grupFolder = modeFolder \? folderKategoriBarang\(filtered, CATS\) : \[\]/.test(inv)],
['color lab memakai dialog HSL',/role="dialog"/.test(html)&&/colorHueInput/.test(html)&&/colorSaturationInput/.test(html)&&/colorLightnessInput/.test(html)],
['color lab mendukung HEX dan preset',/colorPickerHex/.test(html)&&/data-color-preset/.test(html)&&/hslToHex/.test(picker)],
['teks responsif dan list containment',/overflow-wrap:anywhere/.test(css)&&/content-visibility:auto/.test(css)],
['blur item list dimatikan untuk performa',/\.folder-item[^{}]*\{[^}]*backdrop-filter:none/.test(css)&&/\.folder-group[^{}]*\{[^}]*backdrop-filter:none/.test(css)]
],\n['color picker tidak memfokuskan input HEX saat dibuka',/closeButton\\.focus\\(/.test(picker)&&!/hex\\.focus\\(/.test(picker)],\n['kasir memiliki intro dan workspace terpisah',/cart-intro/.test(html)&&/cart-composer/.test(html)&&/cart-summary/.test(html)],\n['pencarian memakai workspace modern',/search-workspace/.test(html)&&/tap-filter-group/.test(css8)],\n['filter sentuh minimal 44px',/filter-option\\{[^}]*min-height:44px/.test(css8)],\n['navigasi kaca memakai blur ringan',/bottom-nav\\{[^}]*blur\\(14px\\)/.test(css8)]];let fail=0;for(const [n,ok] of checks){console.log((ok?'✓ ':'✗ ')+n);if(!ok)fail++}console.log((checks.length-fail)+' lulus, '+fail+' gagal');process.exit(fail?1:0);
