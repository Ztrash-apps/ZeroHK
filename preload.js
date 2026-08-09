const { contextBridge, ipcRenderer, clipboard } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadProfiles: () => ipcRenderer.invoke('profiles:load'),
  saveProfiles: (payload, options) => ipcRenderer.invoke('profiles:save', payload, options),
  exportProfileAhk: profile => ipcRenderer.invoke('profile:export-ahk', profile),
  importProfile: () => ipcRenderer.invoke('profile:import'),
  deleteProfileAhk: profile => ipcRenderer.invoke('profile:delete-ahk', profile),
  chooseImage: () => ipcRenderer.invoke('image:choose'),
  getSyncStatus: () => ipcRenderer.invoke('sync:get-status'),
  createSyncCode: options => ipcRenderer.invoke('sync:create-code', options),
  joinSyncWorkspace: code => ipcRenderer.invoke('sync:join', code),
  leaveSyncGroup: groupId => ipcRenderer.invoke('sync:leave-group', groupId),
  cleanupLegacySync: () => ipcRenderer.invoke('sync:cleanup-legacy'),
  pullSyncState: () => ipcRenderer.invoke('sync:pull'),
  copyText: text => clipboard.writeText(String(text || '')),
  onSyncStatus: callback => ipcRenderer.on('sync:status', (_event, value) => callback(value)),
  startAhk: profile => ipcRenderer.invoke('ahk:start', profile),
  reloadAhk: profile => ipcRenderer.invoke('ahk:reload', profile),
  togglePauseAhk: profileId => ipcRenderer.invoke('ahk:toggle-pause', profileId),
  stopAhk: profileId => ipcRenderer.invoke('ahk:stop', profileId),
  onAhkStatus: callback => ipcRenderer.on('ahk:status', (_event, value) => callback(value)),
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: callback => ipcRenderer.on('update:status', (_event, value) => callback(value))
});
