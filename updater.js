function createUpdaterController({ app, autoUpdater, send, schedule = setTimeout }) {
  let state = { status: app.isPackaged ? 'idle' : 'development', version: app.getVersion(), progress: 0 };
  let checking = false;

  function readableError(error) {
    const message = String(error?.message || error || '');
    if (/404|latest\.yml|Cannot find latest release artifacts/i.test(message)) {
      return 'GitHub no encontró los archivos de actualización de esta versión.';
    }
    if (/sha512|checksum mismatch/i.test(message)) {
      return 'Los archivos de la actualización no coinciden. Esperá la próxima versión.';
    }
    if (/network|ENOTFOUND|ECONN|TIMEDOUT|internet/i.test(message)) {
      return 'No se pudo conectar con GitHub. Revisá tu conexión.';
    }
    return 'No se pudo comprobar la actualización. Intentá nuevamente más tarde.';
  }

  function publish(patch) {
    state = { ...state, ...patch };
    send({ ...state });
    return { ...state };
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => publish({ status: 'checking', progress: 0, error: null }));
  autoUpdater.on('update-available', info => {
    checking = false;
    publish({ status: 'available', availableVersion: info.version, releaseName: info.releaseName || '', progress: 0 });
  });
  autoUpdater.on('update-not-available', info => {
    checking = false;
    publish({ status: 'current', availableVersion: info?.version || app.getVersion(), progress: 0 });
  });
  autoUpdater.on('download-progress', progress => publish({
    status: 'downloading',
    progress: Math.max(0, Math.min(100, Number(progress.percent) || 0)),
    transferred: Number(progress.transferred) || 0,
    total: Number(progress.total) || 0
  }));
  autoUpdater.on('update-downloaded', info => publish({
    status: 'downloaded', availableVersion: info.version, progress: 100
  }));
  autoUpdater.on('error', error => {
    checking = false;
    publish({ status: 'error', error: readableError(error), progress: 0 });
  });

  async function check() {
    if (!app.isPackaged) return publish({ status: 'development' });
    if (checking || ['downloading', 'downloaded'].includes(state.status)) return { ...state };
    checking = true;
    try { await autoUpdater.checkForUpdates(); }
    catch (error) { checking = false; publish({ status: 'error', error: readableError(error), progress: 0 }); }
    return { ...state };
  }

  async function download() {
    if (!app.isPackaged) return publish({ status: 'development' });
    if (state.status !== 'available') throw new Error('No hay una actualización disponible para descargar.');
    publish({ status: 'downloading', progress: 0 });
    await autoUpdater.downloadUpdate();
    return { ...state };
  }

  function install() {
    if (state.status !== 'downloaded') throw new Error('La actualización todavía no está lista para instalar.');
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  }

  function startAutomaticChecks() {
    if (!app.isPackaged) return;
    const first = schedule(() => check(), 15000);
    first?.unref?.();
    const repeat = setInterval(() => check(), 6 * 60 * 60 * 1000);
    repeat.unref?.();
  }

  return { getState: () => ({ ...state }), check, download, install, startAutomaticChecks };
}

module.exports = { createUpdaterController };
