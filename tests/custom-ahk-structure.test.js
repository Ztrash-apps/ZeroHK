const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('la interfaz permite revisar y editar acciones AHK conservadas', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  const styles = fs.readFileSync('styles-dynamic-actions.css', 'utf8');
  assert.match(renderer, /value="custom_ahk"/);
  assert.match(renderer, /data-field="rawAhk"/);
  assert.match(renderer, /custom-ahk-field/);
  assert.match(styles, /\.custom-ahk-field/);
});
