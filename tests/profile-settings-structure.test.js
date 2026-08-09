const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('cada perfil expone configuración de envío y tiempos de imagen', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  for (const id of ['settingSendMode', 'settingBeforePasteDelay', 'settingImageClipboardDelay', 'settingImageLoadDelay', 'settingImageTextDelay', 'settingRestoreDelay']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(renderer, /autoSend:\s*false/);
  assert.match(renderer, /data-field="autoSend"/);
  assert.match(renderer, /data-field="autoSendMode"/);
  assert.doesNotMatch(html, /id="settingAutoSend"/);
  assert.match(html, /\{clip\}/);
  assert.match(html, /\{hora\}/);
  assert.match(html, /\{antes\}/);
  assert.match(html, /\{hm\}/);
  assert.match(html, /\{hma\}/);
  assert.match(html, /\{nl\}/);
  assert.match(renderer, /data-insert-variable="\{clip\}"/);
  assert.match(renderer, /data-tooltip-title="Portapapeles"/);
  assert.match(renderer, /data-tooltip-example="Ejemplo · 21:00"/);
  assert.match(renderer, /showVariableTooltip/);
  assert.match(html, /id="variableTooltip"/);
  assert.match(renderer, /setRangeText/);
  assert.match(renderer, /class="template-highlight"/);
  assert.match(renderer, /function highlightedTemplate/);
});

test('los botones nuevos se insertan al principio para configurarlos rápido', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(renderer, /profile\.buttons\.unshift\(/);
  assert.doesNotMatch(renderer, /profile\.buttons\.push\(\{ id: newId\(\), label: 'Nueva acción'/);
  assert.match(renderer, /firstElementChild\?\.scrollIntoView/);
});

test('la interfaz incluye saludo por horario y acción reservada', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(renderer, /value="greeting_time"/);
  assert.match(renderer, /data-greeting="morning"/);
  assert.match(renderer, /data-greeting="afternoon"/);
  assert.match(renderer, /data-greeting="night"/);
  assert.match(renderer, /value="no_action"/);
});
