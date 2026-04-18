import { clipboard, nativeImage } from 'electron';
import crypto from 'node:crypto';
import { insertEntry } from './db.js';

let interval = null;
let lastTextHash = '';
let lastImageHash = '';
let mainWindow = null;
let skipNextChange = false;

function hashContent(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function checkClipboard() {
  if (skipNextChange) {
    skipNextChange = false;
    // Update hashes to current clipboard state so we don't re-detect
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
      const entry = insertEntry({ type: 'text', content: text, preview, hash: textHash });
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
      const entry = insertEntry({ type: 'image', content: dataUrl, preview: null, hash: imageHash });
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

  interval = setInterval(checkClipboard, 500);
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
