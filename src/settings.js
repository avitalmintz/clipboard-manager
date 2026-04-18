import { app, safeStorage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf-8'));
  } catch {
    return {};
  }
}

function writeSettings(data) {
  fs.writeFileSync(settingsPath(), JSON.stringify(data, null, 2));
}

export function saveApiKey(key) {
  const settings = readSettings();
  if (safeStorage.isEncryptionAvailable()) {
    settings.apiKeyEncrypted = safeStorage.encryptString(key).toString('base64');
    delete settings.apiKey;
  } else {
    settings.apiKey = key;
  }
  writeSettings(settings);
}

export function getApiKey() {
  const settings = readSettings();
  if (settings.apiKeyEncrypted && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(Buffer.from(settings.apiKeyEncrypted, 'base64'));
  }
  return settings.apiKey || null;
}

export function hasApiKey() {
  return !!getApiKey();
}
