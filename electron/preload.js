import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  selectFile: (filters) => ipcRenderer.invoke('dialog:select-file', filters),
  exportPDF: (payload) => ipcRenderer.invoke('app:export-pdf', payload),
  writeClipboardText: (text) => ipcRenderer.invoke('clipboard:write-text', text),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  getStoredUrl: () => ipcRenderer.invoke('store:get-url'),
  setStoredUrl: (url) => ipcRenderer.invoke('store:set-url', url),
  getSetupState: () => ipcRenderer.invoke('store:get-setup-state'),
  setSetupState: (state) => ipcRenderer.invoke('store:set-setup-state', state),
  saveTextFile: (payload) => ipcRenderer.invoke('fs:save-text-file', payload),
  onUpdaterEvent: (listener) => {
    const wrapped = (_, payload) => listener(payload);
    ipcRenderer.on('updater:event', wrapped);
    return () => ipcRenderer.removeListener('updater:event', wrapped);
  },
});