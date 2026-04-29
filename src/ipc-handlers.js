import { ipcMain, clipboard, nativeImage } from 'electron';
import { getEntries, getPinnedEntries, searchEntries, getEntry, togglePin, deleteEntry, getEntryCount, getStats } from './db.js';
import { setSkipNextChange } from './clipboard-watcher.js';
import { saveApiKey, hasApiKey } from './settings.js';
import { semanticSearch } from './semantic-search.js';

export function registerIpcHandlers() {
  ipcMain.handle('entries:list', (_event, opts) => {
    return getEntries(opts);
  });

  ipcMain.handle('entries:pinned', () => {
    return getPinnedEntries();
  });

  ipcMain.handle('entries:search', (_event, query) => {
    if (!query || !query.trim()) return [];
    // Escape special FTS5 characters and add prefix matching
    const sanitized = query.trim().replace(/['"]/g, '');
    try {
      return searchEntries(`"${sanitized}"`);
    } catch {
      return [];
    }
  });

  ipcMain.handle('entries:count', () => {
    return getEntryCount();
  });

  ipcMain.handle('entry:get', (_event, id) => {
    return getEntry(id);
  });

  ipcMain.handle('entry:copy', (_event, id) => {
    const entry = getEntry(id);
    if (!entry) return false;

    setSkipNextChange();

    if (entry.type === 'text') {
      clipboard.writeText(entry.content);
    } else if (entry.type === 'image') {
      const img = nativeImage.createFromDataURL(entry.content);
      clipboard.writeImage(img);
    }
    return true;
  });

  ipcMain.handle('entry:togglePin', (_event, id) => {
    return togglePin(id);
  });

  ipcMain.handle('entry:delete', (_event, id) => {
    deleteEntry(id);
    return true;
  });

  ipcMain.handle('entries:semantic-search', async (_event, query) => {
    if (!query || !query.trim()) return { results: [] };
    try {
      const results = await semanticSearch(query.trim());
      return { results };
    } catch (err) {
      return { error: err.message };
    }
  });

  ipcMain.handle('settings:save-api-key', (_event, key) => {
    saveApiKey(key);
    return { success: true };
  });

  ipcMain.handle('settings:has-api-key', () => {
    return hasApiKey();
  });

  ipcMain.handle('entries:stats', () => {
    return getStats();
  });
}
