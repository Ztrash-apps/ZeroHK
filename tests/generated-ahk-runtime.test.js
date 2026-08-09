const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { buildProfileAhk } = require('../ahk-generator');

test('AutoHotkey v2 acepta un perfil con todas las acciones nuevas', { skip: process.platform !== 'win32' }, t => {
  const executable = ['C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe', 'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey32.exe'].find(fs.existsSync);
  if (!executable) return;
  const profile = {
    name: 'Validación', settings: { autoSend: false, imageLoadDelay: 2200 },
    buttons: [
      { hotkey: '^1', action: 'text', variants: ['Usuario {portapapeles} · {hora}'] },
      { hotkey: '^2', action: 'image_text', imagePath: 'C:\\imagen.png', variants: ['Descripción'] },
      { hotkey: '^3', action: 'greeting_time', greeting: { morning: ['Día'], afternoon: ['Tarde'], night: ['Noche'], emojis: ['🙂'], emojiProbability: 80 } },
      { hotkey: '^4', action: 'no_action' }
    ]
  };
  const source = buildProfileAhk(profile).replace('#SingleInstance Force', '#SingleInstance Force\nExitApp()');
  const file = path.join(os.tmpdir(), `zerohk-validation-${process.pid}.ahk`);
  try {
    fs.writeFileSync(file, source, 'utf8');
    const result = spawnSync(executable, ['/ErrorStdOut', file], { encoding: 'utf8', timeout: 10000, windowsHide: true });
    if (result.error?.code === 'EPERM') return t.skip('El sandbox no permite iniciar AutoHotkey.');
    assert.equal(result.status, 0, result.stdout || result.stderr);
  } finally {
    fs.rmSync(file, { force: true });
  }
});
