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
