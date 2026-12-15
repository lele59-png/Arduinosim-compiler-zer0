const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronFS', {
  isElectron: true,
  getStorageInfo: () => ipcRenderer.invoke('fs:get-storage-info'),
  openProjectFile: () => ipcRenderer.invoke('fs:open-project-file'),
  openFolder: () => ipcRenderer.invoke('fs:open-folder'),
  listStorageSketches: () => ipcRenderer.invoke('fs:list-storage-sketches'),
  writeStorageSketch: (payload) => ipcRenderer.invoke('fs:write-storage-sketch', payload),
  deleteStorageSketch: (fileName) => ipcRenderer.invoke('fs:delete-storage-sketch', fileName),
  listLibraries: () => ipcRenderer.invoke('fs:list-libraries'),
  writeLibrary: (payload) => ipcRenderer.invoke('fs:write-library', payload),
  deleteLibrary: (folderName) => ipcRenderer.invoke('fs:delete-library', folderName),
  exportFile: (payload) => ipcRenderer.invoke('fs:export-file', payload),
});

contextBridge.exposeInMainWorld('electronSerial', {
  isElectron: true,
  listPorts: () => ipcRenderer.invoke('serial:list-ports'),
  hasArduinoCli: () => ipcRenderer.invoke('serial:has-arduino-cli'),
  getDiagnostics: () => ipcRenderer.invoke('serial:get-diagnostics'),
  detectBoards: () => ipcRenderer.invoke('serial:detect-boards'),
  installCore: (coreId) => ipcRenderer.invoke('serial:install-core', coreId),
  compileSketch: (payload) => ipcRenderer.invoke('serial:compile-sketch', payload),
  uploadSketch: (payload) => ipcRenderer.invoke('serial:upload-sketch', payload),
  selectPortPreference: (portId) => ipcRenderer.invoke('serial:select-port-preference', portId),
  repairLibraries: () => ipcRenderer.invoke('serial:repair-libraries'),
  clearBuildCache: () => ipcRenderer.invoke('serial:clear-build-cache'),
  installUsbDriver: (payload) => ipcRenderer.invoke('serial:install-usb-driver', payload),
  monitorOpen: (payload) => ipcRenderer.invoke('serial:monitor-open', payload),
  monitorWrite: (payload) => ipcRenderer.invoke('serial:monitor-write', payload),
  monitorReset: () => ipcRenderer.invoke('serial:monitor-reset'),
  monitorClose: () => ipcRenderer.invoke('serial:monitor-close'),
  onMonitorData: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('serial:monitor-data', listener);
    return () => ipcRenderer.removeListener('serial:monitor-data', listener);
  },
  onMonitorStatus: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('serial:monitor-status', listener);
    return () => ipcRenderer.removeListener('serial:monitor-status', listener);
  },
  onCoreInstallProgress: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('serial:core-progress', listener);
    return () => ipcRenderer.removeListener('serial:core-progress', listener);
  },
  onCompileProgress: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('serial:compile-progress', listener);
    return () => ipcRenderer.removeListener('serial:compile-progress', listener);
  },
  coreUpdateIndex: () => ipcRenderer.invoke('core:update-index'),
  coreListAll: () => ipcRenderer.invoke('core:list-all'),
  coreUpgrade: (coreId) => ipcRenderer.invoke('core:upgrade', coreId),
  coreUninstall: (coreId) => ipcRenderer.invoke('core:uninstall', coreId),
  libUpdateIndex: () => ipcRenderer.invoke('lib:update-index'),
  libSearch: (query) => ipcRenderer.invoke('lib:search', query),
  libInstall: (payload) => ipcRenderer.invoke('lib:install', payload),
  libUpgrade: (name) => ipcRenderer.invoke('lib:upgrade', name),
  libUninstall: (name) => ipcRenderer.invoke('lib:uninstall', name),
  libInstallGit: (url) => ipcRenderer.invoke('lib:install-git', url),
});

contextBridge.exposeInMainWorld('electronOllama', {
  isElectron: true,
  getStatus: () => ipcRenderer.invoke('ollama:get-status'),
  getSettings: () => ipcRenderer.invoke('ollama:get-settings'),
  saveSettings: (payload) => ipcRenderer.invoke('ollama:save-settings', payload),
  startServer: () => ipcRenderer.invoke('ollama:start-server'),
  stopServer: () => ipcRenderer.invoke('ollama:stop-server'),
  setEnabled: (enabled) => ipcRenderer.invoke('ollama:set-enabled', { enabled: Boolean(enabled) }),
  install: () => ipcRenderer.invoke('ollama:install'),
  pullModel: (payload) => ipcRenderer.invoke('ollama:pull-model', payload),
  ensureReady: (payload) => ipcRenderer.invoke('ollama:ensure-ready', payload),
  deleteModel: (payload) => ipcRenderer.invoke('ollama:delete-model', payload),
  chat: (payload) => ipcRenderer.invoke('ollama:chat', payload),
  stopChat: (requestId) => ipcRenderer.invoke('ollama:stop-chat', requestId),
  onInstallProgress: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('ollama:install-progress', listener);
    return () => ipcRenderer.removeListener('ollama:install-progress', listener);
  },
  onPullProgress: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('ollama:pull-progress', listener);
    return () => ipcRenderer.removeListener('ollama:pull-progress', listener);
  },
  onChatChunk: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('ollama:chat-chunk', listener);
    return () => ipcRenderer.removeListener('ollama:chat-chunk', listener);
  },
});

contextBridge.exposeInMainWorld('electronBtRemote', {
  isElectron: true,
  startHost: (opts) => ipcRenderer.invoke('bt:start-host', opts),
  stopHost: () => ipcRenderer.invoke('bt:stop-host'),
  startWifiWs: (opts) => ipcRenderer.invoke('bt:start-wifi-ws', opts),
  stopWifiWs: () => ipcRenderer.invoke('bt:stop-wifi-ws'),
  getStatus: () => ipcRenderer.invoke('bt:get-status'),
  listBluetoothPorts: () => ipcRenderer.invoke('bt:list-ports'),
  connectComPort: (payload) => ipcRenderer.invoke('bt:connect-com', payload),
  disconnectClient: (clientId) => ipcRenderer.invoke('bt:disconnect-client', clientId),
  sendPacket: (payload) => ipcRenderer.invoke('bt:send-packet', payload),
  injectMouse: (payload) => ipcRenderer.invoke('bt:inject-mouse', payload),
  onEvent: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('bt:event', listener);
    return () => ipcRenderer.removeListener('bt:event', listener);
  },
});

contextBridge.exposeInMainWorld('electronUpdater', {
  isElectron: true,
  downloadAsset: (payload) => ipcRenderer.invoke('updater:download-asset', payload),
  cancelDownload: () => ipcRenderer.invoke('updater:cancel-download'),
  launchInstaller: (filePath) => ipcRenderer.invoke('updater:launch-installer', filePath),
  revealInFolder: (filePath) => ipcRenderer.invoke('updater:reveal-in-folder', filePath),
  importFromUsbPhone: (payload) => ipcRenderer.invoke('updater:import-from-usb-phone', payload),
  onProgress: (cb) => {
    const listener = (_ev, data) => {
      if (typeof cb === 'function') cb(data);
    };
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
});


