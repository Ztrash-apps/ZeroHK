const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('cada perfil incluye búsqueda de botones por todos sus campos útiles', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(html, /id="toggleSearchBtn"/);
  assert.match(html, /id="buttonSearchInput"/);
  assert.match(renderer, /button\.label, button\.hotkey, actionDescription\(button\.action\)/);
  assert.match(renderer, /\.\.\.\(button\.variants \|\| \[\]\), button\.imagePath/);
  assert.match(renderer, /normalize\('NFD'\)/);
});

test('la captura de mouse usa una zona amplia sin cuadrícula de selección', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(html, /id="mouseCapturePad"/);
  assert.doesNotMatch(html, /id="mouseButtons"/);
  assert.doesNotMatch(renderer, /getElementById\('mouseButtons'\)|\$\('mouseButtons'\)/);
});

test('los nombres largos de la vista previa se desplazan sin barra visible', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  const styles = fs.readFileSync('styles-zeroone.css', 'utf8');
  assert.match(renderer, /class="preview-label"/);
  assert.match(renderer, /--marquee-distance/);
  assert.match(styles, /@keyframes preview-marquee/);
  assert.match(styles, /scrollbar-width:none/);
  assert.match(styles, /\.preview-button \{ min-width:0;max-width:100%;min-height:56px;padding:8px;overflow:hidden/);
  assert.match(styles, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(styles, /\.preview::\-webkit-scrollbar/);
});

test('los perfiles largos se desplazan sin ensanchar la barra lateral', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  const styles = fs.readFileSync('styles-zeroone.css', 'utf8');
  assert.match(renderer, /class="profile-name-scroll"/);
  assert.match(renderer, /--profile-marquee-distance/);
  assert.match(styles, /\.profiles-list \{ min-width:0;.*overflow-x:hidden!important/);
  assert.match(styles, /@keyframes profile-name-marquee/);
});

test('la vista previa tiene desplazamiento vertical independiente', () => {
  const styles = fs.readFileSync('styles-zeroone.css', 'utf8');
  assert.match(styles, /\.preview-panel \{[\s\S]*grid-template-rows:auto minmax\(0,1fr\) auto;[\s\S]*height:calc\(100vh - 40px\);[\s\S]*overflow-y:hidden/);
  assert.match(styles, /\.preview \{[\s\S]*overflow-y:auto/);
  assert.match(styles, /overscroll-behavior:contain/);
  assert.match(styles, /\.preview-panel \.tip \{ margin:12px 0 0/);
});

test('cada botón de vista previa navega hasta su acción', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(renderer, /element\.addEventListener\('click', \(\) => focusActionCard\(button\.id\)\)/);
  assert.match(renderer, /scrollIntoView\(\{ behavior: 'smooth', block: 'center' \}\)/);
  assert.match(renderer, /action-card-target/);
});
