const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('el selector de imagen está conectado entre interfaz, preload y proceso principal', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  const preload = fs.readFileSync('preload.js', 'utf8');
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(main, /ipcMain\.handle\('image:choose'/);
  assert.match(main, /png.*jpg.*jpeg.*webp.*gif.*bmp.*tif.*tiff.*svg.*ico.*avif.*heic.*heif/s);
  assert.match(preload, /chooseImage: \(\) => ipcRenderer\.invoke\('image:choose'\)/);
  assert.match(renderer, /class="button choose-image"/);
  assert.match(renderer, /window\.api\.chooseImage\(\)/);
  assert.match(renderer, /data-field="imagePath"[^>]+readonly/);
});

test('los desplegables usan el selector visual personalizable', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('styles-selects.css', 'utf8');
  assert.match(html, /styles-selects\.css/);
  assert.match(css, /appearance:\s*base-select/);
  assert.match(css, /::picker\(select\)/);
  assert.match(css, /option:checked/);
  assert.match(css, /position-area:\s*bottom span-right/);
  assert.match(css, /position-try-fallbacks:\s*none/);
  assert.match(css, /max-height:\s*min\(420px/);
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(renderer, /reserveDropdownSpace/);
  assert.match(renderer, /workspace\.scrollTop \+= desiredSpace - availableSpace/);
});
