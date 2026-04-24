import { clipboard } from 'electron';
import crypto from 'node:crypto';
import activeWin from 'active-win';
import { insertEntry } from './db.js';

let interval = null;
let lastTextHash = '';
let lastImageHash = '';
let mainWindow = null;
let skipNextChange = false;

function hashContent(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

async function getSource() {
  try {
    const win = await activeWin();
    if (!win) return {};
    return {
      sourceApp: win.owner?.name || null,
      sourceWindow: win.title || null,
      sourceUrl: win.url || null,
    };
  } catch {
    return {};
  }
}

async function checkClipboard() {
  if (skipNextChange) {
    skipNextChange = false;
    const text = clipboard.readText();
    if (text) lastTextHash = hashContent(text);
    const img = clipboard.readImage();
    if (!img.isEmpty()) lastImageHash = hashContent(img.toDataURL());
    return;
  }

  // Check for text
  const text = clipboard.readText();
  if (text && text.trim()) {
    const textHash = hashContent(text);
    if (textHash !== lastTextHash) {
      lastTextHash = textHash;
      const preview = text.slice(0, 200);
      const source = await getSource();
      const entry = insertEntry({
        type: 'text',
        content: text,
        preview,
        hash: textHash,
        ...source,
      });
      if (entry && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('clipboard:new-entry', entry);
      }
    }
  }

  // Check for image
  const img = clipboard.readImage();
  if (!img.isEmpty()) {
    const dataUrl = img.toDataURL();
    const imageHash = hashContent(dataUrl);
    if (imageHash !== lastImageHash) {
      lastImageHash = imageHash;
      const source = await getSource();
      const entry = insertEntry({
        type: 'image',
        content: dataUrl,
        preview: null,
        hash: imageHash,
        ...source,
      });
      if (entry && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('clipboard:new-entry', entry);
      }
    }
  }
}

export function startWatcher(window) {
  mainWindow = window;

  // Seed with current clipboard content so we don't insert it on startup
  const text = clipboard.readText();
  if (text) lastTextHash = hashContent(text);
  const img = clipboard.readImage();
  if (!img.isEmpty()) lastImageHash = hashContent(img.toDataURL());

  interval = setInterval(() => {
    checkClipboard().catch((err) => console.error('Clipboard check failed:', err));
  }, 500);
}

export function stopWatcher() {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
}

export function setSkipNextChange() {
  skipNextChange = true;
}
