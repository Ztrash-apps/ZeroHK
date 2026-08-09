const test = require('node:test');
const assert = require('node:assert/strict');
const capture = require('../hotkey-capture');

function keyboardEvent(code, modifiers = {}) {
  return {
    code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
    getModifierState: name => name === 'AltGraph' && Boolean(modifiers.altGraph),
    ...modifiers
  };
}

test('convierte Ctrl Alt y Ñ a sintaxis estable de AHK', () => {
  const result = capture.fromEvent(keyboardEvent('Semicolon', { ctrlKey: true, altKey: true }));
  assert.equal(result.ahk, '^!SC027');
  assert.equal(result.label, 'Ctrl + Alt + Ñ');
});

test('convierte Shift F2 desde el teclado físico', () => {
  assert.deepEqual(capture.fromEvent(keyboardEvent('F2', { shiftKey: true })), { ahk: '+F2', label: 'Mayús + F2', code: 'F2' });
});

test('convierte Alt Gr y una tecla española desde el teclado visual', () => {
  assert.equal(capture.compose({ altgr: true }, 'BracketLeft').ahk, '<^>!SC01A');
});

test('ignora modificadores pulsados sin una tecla final', () => {
  assert.equal(capture.fromEvent(keyboardEvent('ControlLeft', { ctrlKey: true })), null);
});

test('convierte Ctrl y clic lateral a sintaxis AHK', () => {
  const result = capture.fromMouseEvent(keyboardEvent('', { button: 3, ctrlKey: true }));
  assert.equal(result.ahk, '^XButton1');
  assert.equal(result.label, 'Ctrl + Botón lateral 1');
});

test('convierte Alt y rueda abajo a sintaxis AHK', () => {
  assert.equal(capture.composeMouse({ alt: true }, 'WheelDown').ahk, '!WheelDown');
});

test('acepta símbolos españoles como atajos completos', () => {
  assert.equal(capture.isComplete('º'), true);
  assert.equal(capture.isComplete('+'), true);
  assert.equal(capture.isComplete('SC029'), true);
  assert.equal(capture.isComplete('^!º'), true);
});

test('rechaza combinaciones formadas solamente por modificadores', () => {
  assert.equal(capture.isComplete('^!'), false);
  assert.equal(capture.isComplete('<^>!'), false);
  assert.equal(capture.isComplete('#'), false);
});
