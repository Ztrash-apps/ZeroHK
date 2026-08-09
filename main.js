const { app, BrowserWindow, ipcMain, dialog, Menu, Tray, clipboard } = require('electron');
const { spawn, spawnSync } = require('child_process');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const { buildProfileAhk, profileOutputPath, parseProfileAhk } = require('./ahk-generator');
const { createUpdaterController } = require('./updater');
const { ZeroHKSyncService } = require('./sync-service');

const WRITABLE_DIR = app.isPackaged ? app.getPath('userData') : __dirname;
const DATA_DIR = path.join(WRITABLE_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'profiles.json');
const GENERATED_DIR = path.join(WRITABLE_DIR, 'generated');
const runningProfiles = new Map();
let mainWindow;
let updaterController;
let syncService;
let tray;
let isQuitting = false;
let pendingSecondInstance = false;
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  isQuitting = true;
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!app.isReady()) { pendingSecondInstance = true; return; }
    showMainWindow();
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  if (tray) return;
  tray = new Tray(path.join(__dirname, 'assets', 'zerohk-icon-transparent.png'));
  tray.setToolTip('ZeroHK · AHK Studio');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir ZeroHK', click: showMainWindow },
    { type: 'separator' },
    { label: 'Salir completamente', click: () => { isQuitting = true; app.quit(); } }
  ]));
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
}

function ensureData() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({ profiles: [] }, null, 2), 'utf8');
}

function readProfilesData() {
  ensureData();
  try { const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); return data && Array.isArray(data.profiles) ? data : { profiles: [] }; }
  catch { return { profiles: [] }; }
}

function writeProfilesData(payload) {
  ensureData();
  const safePayload = payload && Array.isArray(payload.profiles) ? payload : { profiles: [] };
  const tempFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(safePayload, null, 2), 'utf8');
  fs.renameSync(tempFile, DATA_FILE);
  return safePayload;
}

function findAutoHotkey() {
  const candidates = [
    process.env.AUTOHOTKEY_EXE,
    'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe',
    'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey32.exe',
    'C:\\Program Files\\AutoHotkey\\AutoHotkey.exe'
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate));
}

function controlScriptPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'ahk-control.ahk')
    : path.join(__dirname, 'ahk-control.ahk');
}

function notifyRuntime(profileId, state) {
  if (!mainWindow?.isDestroyed()) mainWindow.webContents.send('ahk:status', { profileId, state });
}

function writeProfile(profile) {
  ensureData();
  if (!profile || !Array.isArray(profile.buttons)) throw new Error('El perfil no es válido.');
  const outPath = profileOutputPath(GENERATED_DIR, profile);
  fs.writeFileSync(outPath, buildProfileAhk(profile), 'utf8');
  return outPath;
}

function stopProfileRuntime(profileId) {
  const runtime = runningProfiles.get(profileId);
  if (!runtime) return;
  const executable = findAutoHotkey();
  if (executable) {
    const result = spawnSync(executable, [controlScriptPath(), String(runtime.child.pid), 'exit'], { windowsHide: true });
    if (result.status !== 0 && !runtime.child.killed) runtime.child.kill();
  } else if (!runtime.child.killed) runtime.child.kill();
  runningProfiles.delete(profileId);
  notifyRuntime(profileId, 'stopped');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1040,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    title: 'ZeroHK',
    icon: path.join(__dirname, 'assets', 'zerohk-icon-transparent.png'),
    backgroundColor: '#09060f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
      navigateOnDragDrop: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false
    }
  });
  mainWindow.setMenu(null);
  mainWindow.setMenuBarVisibility(false);

  const contents = mainWindow.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.on('context-menu', event => event.preventDefault());
  contents.on('devtools-opened', () => contents.closeDevTools());
  contents.on('page-title-updated', event => {
    event.preventDefault();
    if (!mainWindow.isDestroyed()) mainWindow.setTitle('ZeroHK');
  });
  mainWindow.once('ready-to-show', () => {
    if (mainWindow.isDestroyed()) return;
    mainWindow.maximize();
    if (!process.argv.includes('--hidden')) mainWindow.show();
  });
  mainWindow.on('close', event => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on('minimize', event => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.loadFile('index.html');
}

app.setName('ZeroHK');
app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return;
  Menu.setApplicationMenu(null);
  app.setAppUserModelId('com.ztrash.zerohk');
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true, args: ['--hidden'] });
  ensureData();
  syncService = new ZeroHKSyncService({
    dataDir: DATA_DIR,
    readLocal: readProfilesData,
    writeLocal: writeProfilesData,
    notify: value => { if (!mainWindow?.isDestroyed()) mainWindow.webContents.send('sync:status', value); }
  });
  createWindow();
  createTray();
  updaterController = createUpdaterController({
    app,
    autoUpdater,
    send: updateState => {
      if (!mainWindow?.isDestroyed()) mainWindow.webContents.send('update:status', updateState);
    }
  });
  updaterController.startAutomaticChecks();
  syncService.initialize();
  if (pendingSecondInstance) { pendingSecondInstance = false; showMainWindow(); }
  app.on('activate', showMainWindow);
});
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  isQuitting = true;
  for (const profileId of [...runningProfiles.keys()]) stopProfileRuntime(profileId);
});

ipcMain.handle('update:get-state', async () => updaterController?.getState() || { status: 'starting', version: app.getVersion(), progress: 0 });
ipcMain.handle('update:check', async () => updaterController.check());
ipcMain.handle('update:download', async () => updaterController.download());
ipcMain.handle('update:install', async () => updaterController.install());

ipcMain.handle('profiles:load', async () => {
  return readProfilesData();
});

ipcMain.handle('profiles:save', async (_event, payload, options = {}) => {
  const safePayload = writeProfilesData(payload);
  const sync = syncService?.device.groups?.length ? await syncService.pushLocal(safePayload, options) : null;
  return { ok: true, sync };
});

ipcMain.handle('sync:get-status', async () => syncService.refreshStatus());
ipcMain.handle('sync:create-code', async (_event, options) => syncService.createCode(options));
ipcMain.handle('sync:join', async (_event, code) => syncService.join(code));
ipcMain.handle('sync:leave-group', async (_event, groupId) => syncService.leaveGroup(groupId));
ipcMain.handle('sync:cleanup-legacy', async () => syncService.cleanupLegacyProfiles());
ipcMain.handle('sync:pull', async () => ({ state: await syncService.pullRemote(), groups: syncService.device.groups }));
ipcMain.handle('clipboard:write-text', async (_event, value) => { clipboard.writeText(String(value || '')); return { ok: true }; });

ipcMain.handle('profile:export-ahk', async (_event, profile) => ({ ok: true, path: writeProfile(profile) }));
ipcMain.handle('profile:delete-ahk', async (_event, profile) => {
  if (!profile?.id || typeof profile.name !== 'string') throw new Error('El perfil no es válido.');
  stopProfileRuntime(profile.id);
  const generatedRoot = path.resolve(GENERATED_DIR);
  const target = path.resolve(profileOutputPath(GENERATED_DIR, profile));
  if (path.dirname(target) !== generatedRoot) throw new Error('La ruta de la barra no es segura.');
  const existed = fs.existsSync(target);
  if (existed) fs.unlinkSync(target);
  return { ok: true, removed: existed, path: target };
});

ipcMain.handle('profile:import', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Importar perfil en ZeroHK', properties: ['openFile'],
    filters: [{ name: 'Perfiles ZeroHK', extensions: ['ahk', 'json'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, 'utf8');
  let profile;
  if (path.extname(filePath).toLowerCase() === '.json') {
    const parsed = JSON.parse(content);
    profile = Array.isArray(parsed.profiles) ? parsed.profiles[0] : parsed;
    if (!profile || !Array.isArray(profile.buttons)) throw new Error('El JSON no contiene un perfil válido.');
  } else {
    profile = parseProfileAhk(content, path.basename(filePath, path.extname(filePath)));
  }
  return { canceled: false, profile, path: filePath };
});

ipcMain.handle('image:choose', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir imagen para ZeroHK',
    properties: ['openFile'],
    filters: [
      { name: 'Todas las imágenes', extensions: ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'dib', 'tif', 'tiff', 'svg', 'ico', 'avif', 'heic', 'heif'] },
      { name: 'Todos los archivos', extensions: ['*'] }
    ]
  });
  return result.canceled || !result.filePaths[0]
    ? { canceled: true }
    : { canceled: false, path: result.filePaths[0] };
});

ipcMain.handle('ahk:start', async (_event, profile) => {
  const executable = findAutoHotkey();
  if (!executable) throw new Error('No se encontró AutoHotkey v2. Instalalo o configurá AUTOHOTKEY_EXE.');
  const current = runningProfiles.get(profile.id);
  if (current && !current.child.killed) return { state: current.paused ? 'paused' : 'running', path: current.path };
  for (const runningProfileId of [...runningProfiles.keys()]) {
    if (runningProfileId !== profile.id) stopProfileRuntime(runningProfileId);
  }
  const scriptPath = writeProfile(profile);
  const child = spawn(executable, [scriptPath], { windowsHide: true, stdio: 'ignore' });
  const runtime = { child, path: scriptPath, paused: false };
  runningProfiles.set(profile.id, runtime);
  child.once('exit', () => { if (runningProfiles.get(profile.id) === runtime) { runningProfiles.delete(profile.id); notifyRuntime(profile.id, 'stopped'); } });
  child.once('error', error => { runningProfiles.delete(profile.id); notifyRuntime(profile.id, 'stopped'); console.error(error); });
  notifyRuntime(profile.id, 'running');
  return { state: 'running', path: scriptPath, pid: child.pid };
});

ipcMain.handle('ahk:toggle-pause', async (_event, profileId) => {
  const runtime = runningProfiles.get(profileId);
  if (!runtime) throw new Error('Este perfil no está iniciado.');
  const executable = findAutoHotkey();
  const result = spawnSync(executable, [controlScriptPath(), String(runtime.child.pid), 'pause'], { windowsHide: true });
  if (result.status !== 0) throw new Error('AutoHotkey no respondió al cambio de pausa.');
  runtime.paused = !runtime.paused;
  const state = runtime.paused ? 'paused' : 'running';
  notifyRuntime(profileId, state);
  return { state };
});

ipcMain.handle('ahk:reload', async (_event, profile) => {
  const current = runningProfiles.get(profile?.id);
  if (!current) throw new Error('Este perfil no está iniciado.');
  const executable = findAutoHotkey();
  if (!executable) throw new Error('No se encontró AutoHotkey v2.');
  stopProfileRuntime(profile.id);
  const scriptPath = writeProfile(profile);
  const child = spawn(executable, [scriptPath], { windowsHide: true, stdio: 'ignore' });
  const runtime = { child, path: scriptPath, paused: false };
  runningProfiles.set(profile.id, runtime);
  child.once('exit', () => { if (runningProfiles.get(profile.id) === runtime) { runningProfiles.delete(profile.id); notifyRuntime(profile.id, 'stopped'); } });
  child.once('error', error => { if (runningProfiles.get(profile.id) === runtime) runningProfiles.delete(profile.id); notifyRuntime(profile.id, 'stopped'); console.error(error); });
  notifyRuntime(profile.id, 'running');
  return { state: 'running', path: scriptPath, pid: child.pid };
});

ipcMain.handle('ahk:stop', async (_event, profileId) => {
  const runtime = runningProfiles.get(profileId);
  if (!runtime) return { state: 'stopped' };
  stopProfileRuntime(profileId);
  return { state: 'stopped' };
});
