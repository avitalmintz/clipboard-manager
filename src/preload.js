const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('clipboardAPI', {
  getEntries: (opts) => ipcRenderer.invoke('entries:list', opts),
  getPinnedEntries: () => ipcRenderer.invoke('entries:pinned'),
  searchEntries: (query) => ipcRenderer.invoke('entries:search', query),
  getEntryCount: () => ipcRenderer.invoke('entries:count'),
  getEntry: (id) => ipcRenderer.invoke('entry:get', id),
  copyEntry: (id) => ipcRenderer.invoke('entry:copy', id),
  togglePin: (id) => ipcRenderer.invoke('entry:togglePin', id),
  deleteEntry: (id) => ipcRenderer.invoke('entry:delete', id),
  semanticSearch: (query) => ipcRenderer.invoke('entries:semantic-search', query),
  saveApiKey: (key) => ipcRenderer.invoke('settings:save-api-key', key),
  hasApiKey: () => ipcRenderer.invoke('settings:has-api-key'),
  getStats: () => ipcRenderer.invoke('entries:stats'),
  onNewEntry: (callback) => {
    const handler = (_event, entry) => callback(entry);
    ipcRenderer.on('clipboard:new-entry', handler);
    return () => ipcRenderer.removeListener('clipboard:new-entry', handler);
  },
});
