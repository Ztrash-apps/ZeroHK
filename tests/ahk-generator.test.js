const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { buildProfileAhk, normalizeFileName, profileOutputPath, parseProfileAhk } = require('../ahk-generator');

test('genera una llamada RunWait válida para AutoHotkey v2', () => {
  const result = buildProfileAhk({
    name: 'TITO',
    buttons: [{ label: 'Imagen', hotkey: '+b', action: 'image_text', imagePath: "C:\\Fotos\\O'Brien.jpg", variants: ['Hola'] }]
  });
  assert.match(result, /safeImagePath := StrReplace\(imagePath, "'", "''"\)/);
  assert.match(result, /command := "powershell\.exe .*Set-Clipboard -LiteralPath/);
  assert.match(result, /RunWait\(command, , "Hide"\)/);
  assert.doesNotMatch(result, /RunWait\('/);
});

test('escapa comillas y saltos de línea en mensajes', () => {
  const result = buildProfileAhk({ buttons: [{ hotkey: '^1', variants: ['Hola "mundo"\notra línea'] }] });
  assert.match(result, /Hola ""mundo""`notra línea/);
});

test('normaliza nombres de archivo peligrosos o inválidos', () => {
  assert.equal(normalizeFileName('  ventas:*  '), 'ventas_');
  assert.equal(normalizeFileName('...'), 'perfil');
  assert.equal(profileOutputPath('C:\\salida', { name: '../TITO' }), path.join('C:\\salida', '.._TITO.ahk'));
});

test('un perfil ZeroHK conserva sus datos al generar e importar', () => {
  const profile = { id: 'original', name: 'Ventas', version: 4, buttons: [{ id: 'one', label: 'Saludo', hotkey: '^1', action: 'text', variants: ['Hola'], imagePath: '' }] };
  assert.deepEqual(parseProfileAhk(buildProfileAhk(profile)), profile);
});

test('importa archivos antiguos generados sin metadatos', () => {
  const oldFile = '; Perfil generado: Antiguo\n\n; Saludo - +b\n+b:: {\n    variants := [\n        "Hola"\n    ]\n    sendRandom(variants)\n}\n';
  const profile = parseProfileAhk(oldFile);
  assert.equal(profile.name, 'Antiguo');
  assert.equal(profile.buttons[0].hotkey, '+b');
  assert.deepEqual(profile.buttons[0].variants, ['Hola']);
});

test('genera acciones nativas de control AutoHotkey', () => {
  const actions = [
    ['reload_script', 'Reload()'],
    ['exit_script', 'ExitApp()'],
    ['pause_script', 'Pause(-1)'],
    ['suspend_hotkeys', 'Suspend(-1)']
  ];
  for (const [action, instruction] of actions) {
    const source = buildProfileAhk({ buttons: [{ label: action, hotkey: '^!r', action }] });
    assert.match(source, new RegExp(instruction.replace(/[()]/g, '\\$&')));
    assert.doesNotMatch(source.split('sendRandom(variants)')[0], /variants :=/);
  }
});
