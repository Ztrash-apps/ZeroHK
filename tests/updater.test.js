const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdaterController } = require('../updater');

function fixture(packaged = true) {
  const autoUpdater = new EventEmitter();
  autoUpdater.checkForUpdates = async () => {};
  autoUpdater.downloadUpdate = async () => {};
  autoUpdater.quitAndInstall = () => {};
  const states = [];
  const app = { isPackaged: packaged, getVersion: () => '0.2.0' };
  return { autoUpdater, states, controller: createUpdaterController({ app, autoUpdater, send: state => states.push(state), schedule: () => ({ unref() {} }) }) };
}

test('no consulta GitHub desde el modo de desarrollo', async () => {
  const { controller, autoUpdater } = fixture(false);
  let called = false; autoUpdater.checkForUpdates = async () => { called = true; };
  assert.equal((await controller.check()).status, 'development');
  assert.equal(called, false);
});

test('expone disponibilidad, progreso y descarga terminada', () => {
  const { controller, autoUpdater } = fixture();
  autoUpdater.emit('update-available', { version: '0.3.0', releaseName: 'ZeroHK 0.3.0' });
  assert.equal(controller.getState().status, 'available');
  autoUpdater.emit('download-progress', { percent: 48.6, transferred: 486, total: 1000 });
  assert.equal(controller.getState().progress, 48.6);
  autoUpdater.emit('update-downloaded', { version: '0.3.0' });
  assert.equal(controller.getState().status, 'downloaded');
});

test('sólo instala después de completar la descarga', () => {
  const { controller, autoUpdater } = fixture();
  assert.throws(() => controller.install(), /todavía no está lista/);
  autoUpdater.emit('update-downloaded', { version: '0.3.0' });
  let installed = false; autoUpdater.quitAndInstall = () => { installed = true; };
  controller.install();
  assert.equal(installed, true);
});

test('configura descarga manual e instalación al cerrar', () => {
  const { autoUpdater } = fixture();
  assert.equal(autoUpdater.autoDownload, false);
  assert.equal(autoUpdater.autoInstallOnAppQuit, true);
  assert.equal(autoUpdater.allowPrerelease, false);
});

test('oculta errores técnicos de GitHub cuando falta latest.yml', () => {
  const { controller, autoUpdater } = fixture();
  autoUpdater.emit('error', new Error('Cannot find latest.yml: HttpError: 404 with stack and headers'));
  const state = controller.getState();
  assert.equal(state.status, 'error');
  assert.equal(state.error, 'GitHub no encontró los archivos de actualización de esta versión.');
  assert.doesNotMatch(state.error, /HttpError|headers|stack/);
});
