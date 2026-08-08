const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadProfiles: () => ipcRenderer.invoke('profiles:load'),
  saveProfiles: payload => ipcRenderer.invoke('profiles:save', payload),
  exportProfileAhk: profile => ipcRenderer.invoke('profile:export-ahk', profile),
  importProfile: () => ipcRenderer.invoke('profile:import'),
  chooseImage: () => ipcRenderer.invoke('image:choose'),
  startAhk: profile => ipcRenderer.invoke('ahk:start', profile),
  togglePauseAhk: profileId => ipcRenderer.invoke('ahk:toggle-pause', profileId),
  stopAhk: profileId => ipcRenderer.invoke('ahk:stop', profileId),
  onAhkStatus: callback => ipcRenderer.on('ahk:status', (_event, value) => callback(value)),
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: callback => ipcRenderer.on('update:status', (_event, value) => callback(value))
});
