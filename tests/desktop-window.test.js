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

test('la aplicación integra el logo y las fuentes de identidad', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(main, /assets', 'zerohk-icon-transparent\.png/);
  assert.match(html, /assets\/zerohk-icon\.png/);
  assert.match(html, /styles-branding\.css/);
  assert.match(html, /styles-zeroone\.css/);
  const branding = fs.readFileSync('styles-branding.css', 'utf8');
  assert.match(branding, /--logo-color:\s*var\(--accent-2\)/);
  assert.match(branding, /mix-blend-mode:\s*multiply/);
});

test('la X de Windows no queda bloqueada por un diálogo web invisible', () => {
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.doesNotMatch(renderer, /beforeunload/);
  assert.doesNotMatch(renderer, /returnValue\s*=\s*['"]{2}/);
});

test('la eliminación distingue perfil, barra AHK o ambos', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  const preload = fs.readFileSync('preload.js', 'utf8');
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  for (const id of ['deleteAppOnlyBtn', 'deleteAhkOnlyBtn', 'deleteBothBtn']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(preload, /profile:delete-ahk/);
  assert.match(main, /path\.dirname\(target\) !== generatedRoot/);
  assert.match(renderer, /deleteProfileAhk/);
});

test('permite recargar el AHK activo sin configurar un atajo', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const preload = fs.readFileSync('preload.js', 'utf8');
  const main = fs.readFileSync('main.js', 'utf8');
  const renderer = fs.readFileSync('renderer.js', 'utf8');
  assert.match(html, /id="reloadBtn"/);
  assert.match(preload, /ipcRenderer\.invoke\('ahk:reload', profile\)/);
  assert.match(main, /ipcMain\.handle\('ahk:reload'/);
  assert.match(renderer, /window\.api\.reloadAhk\(profile\)/);
});

test('al iniciar un perfil cierra cualquier otro AHK iniciado por ZeroHK', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  assert.match(main, /for \(const runningProfileId of \[\.\.\.runningProfiles\.keys\(\)\]\)/);
  assert.match(main, /runningProfileId !== profile\.id\) stopProfileRuntime\(runningProfileId\)/);
});

test('inicia con Windows y permanece en la bandeja del sistema', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  assert.match(main, /Menu, Tray/);
  assert.match(main, /setLoginItemSettings\(\{ openAtLogin: true, openAsHidden: true, args: \['--hidden'\] \}\)/);
  assert.match(main, /tray = new Tray/);
  assert.match(main, /event\.preventDefault\(\);[\s\S]*mainWindow\.hide\(\)/);
  assert.match(main, /Salir completamente/);
  assert.match(main, /for \(const profileId of \[\.\.\.runningProfiles\.keys\(\)\]\) stopProfileRuntime\(profileId\)/);
});

test('impide abrir una segunda instancia y enfoca la ventana existente', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  assert.match(main, /app\.requestSingleInstanceLock\(\)/);
  assert.match(main, /if \(!hasSingleInstanceLock\)[\s\S]*app\.quit\(\)/);
  assert.match(main, /app\.on\('second-instance',[\s\S]*showMainWindow\(\)/);
  assert.match(main, /mainWindow\.isMinimized\(\).*mainWindow\.restore\(\)/);
  assert.match(main, /mainWindow\.show\(\)[\s\S]*mainWindow\.focus\(\)/);
});
