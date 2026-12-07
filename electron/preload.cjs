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
  installCore: (coreId) => ipcRenderer.invoke('serial:install-core', coreId),
  compileSketch: (payload) => ipcRenderer.invoke('serial:compile-sketch', payload),
  uploadSketch: (payload) => ipcRenderer.invoke('serial:upload-sketch', payload),
  selectPortPreference: (portId) => ipcRenderer.invoke('serial:select-port-preference', portId),
  clearBuildCache: () => ipcRenderer.invoke('serial:clear-build-cache'),
  installUsbDriver: (payload) => ipcRenderer.invoke('serial:install-usb-driver', payload),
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
});
