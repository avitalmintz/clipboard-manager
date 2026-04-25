import Database from 'better-sqlite3';
import { app } from 'electron';
import path from 'node:path';

let db = null;

function migrate() {
  // Check which columns exist, add missing ones
  const cols = db.prepare("PRAGMA table_info(entries)").all().map(c => c.name);
  if (!cols.includes('source_app')) {
    db.exec("ALTER TABLE entries ADD COLUMN source_app TEXT");
  }
  if (!cols.includes('source_window')) {
    db.exec("ALTER TABLE entries ADD COLUMN source_window TEXT");
  }
  if (!cols.includes('source_url')) {
    db.exec("ALTER TABLE entries ADD COLUMN source_url TEXT");
  }
  if (!cols.includes('first_seen_at')) {
    db.exec("ALTER TABLE entries ADD COLUMN first_seen_at TEXT");
    // Backfill: set first_seen_at = created_at for existing rows
    db.exec("UPDATE entries SET first_seen_at = created_at WHERE first_seen_at IS NULL");
  }
  if (!cols.includes('copy_count')) {
    db.exec("ALTER TABLE entries ADD COLUMN copy_count INTEGER NOT NULL DEFAULT 1");
  }
}

export function initDB() {
  const dbPath = path.join(app.getPath('userData'), 'clipboard-history.db');
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS entries (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      type           TEXT NOT NULL CHECK(type IN ('text', 'image')),
      content        TEXT NOT NULL,
      preview        TEXT,
      hash           TEXT NOT NULL UNIQUE,
      pinned         INTEGER NOT NULL DEFAULT 0,
      source_app     TEXT,
      source_window  TEXT,
      source_url     TEXT,
      first_seen_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      copy_count     INTEGER NOT NULL DEFAULT 1,
      created_at     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_entries_created_at ON entries(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_entries_pinned ON entries(pinned) WHERE pinned = 1;
  `);

  // Migrate existing databases to add new columns
  migrate();

  // FTS5 for full-text search on text entries
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(
        content,
        content='entries',
        content_rowid='id'
      );

      CREATE TRIGGER IF NOT EXISTS entries_ai AFTER INSERT ON entries
        WHEN NEW.type = 'text'
      BEGIN
        INSERT INTO entries_fts(rowid, content) VALUES (NEW.id, NEW.content);
      END;

      CREATE TRIGGER IF NOT EXISTS entries_ad AFTER DELETE ON entries
      BEGIN
        INSERT INTO entries_fts(entries_fts, rowid, content) VALUES ('delete', OLD.id, OLD.content);
      END;

      CREATE TRIGGER IF NOT EXISTS entries_au AFTER UPDATE OF content ON entries
        WHEN NEW.type = 'text'
      BEGIN
        INSERT INTO entries_fts(entries_fts, rowid, content) VALUES ('delete', OLD.id, OLD.content);
        INSERT INTO entries_fts(rowid, content) VALUES (NEW.id, NEW.content);
      END;
    `);
  } catch {
    // FTS table/triggers may already exist
  }

  return db;
}

export function getDB() {
  return db;
}

export function insertEntry({ type, content, preview, hash, sourceApp, sourceWindow, sourceUrl }) {
  const stmt = db.prepare(`
    INSERT INTO entries (type, content, preview, hash, source_app, source_window, source_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(hash) DO UPDATE SET
      created_at = datetime('now', 'localtime'),
      copy_count = entries.copy_count + 1,
      source_app = COALESCE(excluded.source_app, entries.source_app),
      source_window = COALESCE(excluded.source_window, entries.source_window),
      source_url = COALESCE(excluded.source_url, entries.source_url)
  `);
  stmt.run(type, content, preview, hash, sourceApp || null, sourceWindow || null, sourceUrl || null);

  return db.prepare(`
    SELECT id, type, preview, hash, pinned, source_app, source_window, source_url,
           first_seen_at, copy_count, created_at
    FROM entries WHERE hash = ?
  `).get(hash);
}

export function getEntries({ limit = 50, offset = 0 } = {}) {
  return db.prepare(`
    SELECT id, type, preview, pinned, source_app, source_window, source_url,
           first_seen_at, copy_count, created_at
    FROM entries
    WHERE pinned = 0
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset);
}

export function getPinnedEntries() {
  return db.prepare(`
    SELECT id, type, preview, pinned, source_app, source_window, source_url,
           first_seen_at, copy_count, created_at
    FROM entries
    WHERE pinned = 1
    ORDER BY created_at DESC
  `).all();
}

export function searchEntries(query) {
  return db.prepare(`
    SELECT e.id, e.type, e.preview, e.pinned, e.source_app, e.source_window, e.source_url,
           e.first_seen_at, e.copy_count, e.created_at,
           snippet(entries_fts, 0, '<mark>', '</mark>', '...', 48) AS snippet
    FROM entries_fts
    JOIN entries e ON e.id = entries_fts.rowid
    WHERE entries_fts MATCH ?
    ORDER BY rank
    LIMIT 50
  `).all(query);
}

export function getEntry(id) {
  return db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
}

export function togglePin(id) {
  db.prepare('UPDATE entries SET pinned = CASE WHEN pinned = 0 THEN 1 ELSE 0 END WHERE id = ?').run(id);
  return db.prepare(`SELECT id, type, preview, pinned, source_app, source_window, source_url,
                            first_seen_at, copy_count, created_at FROM entries WHERE id = ?`).get(id);
}

export function deleteEntry(id) {
  db.prepare('DELETE FROM entries WHERE id = ?').run(id);
}

export function getEntryCount() {
  return db.prepare('SELECT COUNT(*) as count FROM entries').get().count;
}

export function pruneOldEntries(days = 30) {
  db.prepare(`DELETE FROM entries WHERE pinned = 0 AND created_at < datetime('now', '-${days} days')`).run();
}

export function getRecentPreviews(limit = 200) {
  return db.prepare(`
    SELECT id, type, preview, source_app, source_window, source_url, created_at
    FROM entries
    ORDER BY created_at DESC
    LIMIT ?
  `).all(limit);
}

export function getEntriesByIds(ids) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT id, type, preview, pinned, source_app, source_window, source_url,
           first_seen_at, copy_count, created_at
    FROM entries
    WHERE id IN (${placeholders})
  `).all(...ids);
  const rowMap = new Map(rows.map(r => [r.id, r]));
  return ids.map(id => rowMap.get(id)).filter(Boolean);
}
