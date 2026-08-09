const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('ZeroHK se configura como aplicación de escritorio sin superficies web', () => {
  const source = fs.readFileSync('main.js', 'utf8');
  assert.match(source, /autoHideMenuBar:\s*true/);
  assert.match(source, /devTools:\s*false/);
  assert.match(source, /navigateOnDragDrop:\s*false/);
  assert.match(source, /setMenu\(null\)/);
  assert.match(source, /setMenuBarVisibility\(false\)/);
  assert.match(source, /Menu\.setApplicationMenu\(null\)/);
  assert.match(source, /setWindowOpenHandler\(\(\) => \(\{ action: 'deny' \}\)\)/);
  assert.match(source, /context-menu.*preventDefault/);
  assert.match(source, /devtools-opened.*closeDevTools/);
  assert.match(source, /mainWindow\.maximize\(\)/);
});

test('la X de Windows no queda bloqueada por un diálogo web invisible', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.doesNotMatch(renderer, /beforeunload/);
  assert.doesNotMatch(renderer, /returnValue\s*=\s*['"]{2}/);
});
