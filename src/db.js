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

export function getStats() {
  const summary = db.prepare(`
    SELECT
      COUNT(*) as total,
      MIN(first_seen_at) as oldest,
      MAX(created_at) as newest,
      COUNT(DISTINCT source_app) as unique_apps,
      SUM(copy_count) as total_copies,
      SUM(CASE WHEN type = 'text' THEN 1 ELSE 0 END) as text_count,
      SUM(CASE WHEN type = 'image' THEN 1 ELSE 0 END) as image_count
    FROM entries
  `).get();

  const topApps = db.prepare(`
    SELECT source_app as label, COUNT(*) as count
    FROM entries
    WHERE source_app IS NOT NULL
    GROUP BY source_app
    ORDER BY count DESC
    LIMIT 15
  `).all();

  const topDomains = db.prepare(`
    SELECT source_url, COUNT(*) as count
    FROM entries
    WHERE source_url IS NOT NULL
    GROUP BY source_url
  `).all();
  // Group by hostname in JS since SQLite doesn't have URL parsing
  const domainMap = new Map();
  for (const row of topDomains) {
    try {
      const host = new URL(row.source_url).hostname.replace(/^www\./, '');
      domainMap.set(host, (domainMap.get(host) || 0) + row.count);
    } catch {}
  }
  const topDomainsList = [...domainMap.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  // Hour-of-day distribution (0-23)
  const hourCounts = db.prepare(`
    SELECT CAST(strftime('%H', created_at) AS INTEGER) as hour, COUNT(*) as count
    FROM entries
    GROUP BY hour
    ORDER BY hour
  `).all();

  // Day-of-week distribution (0=Sunday)
  const dowCounts = db.prepare(`
    SELECT CAST(strftime('%w', created_at) AS INTEGER) as dow, COUNT(*) as count
    FROM entries
    GROUP BY dow
    ORDER BY dow
  `).all();

  // Daily counts for last 30 days
  const dailyCounts = db.prepare(`
    SELECT date(created_at) as day, COUNT(*) as count
    FROM entries
    WHERE created_at >= datetime('now', '-30 days', 'localtime')
    GROUP BY day
    ORDER BY day
  `).all();

  // Most-copied items (by copy_count)
  const mostCopied = db.prepare(`
    SELECT id, type, preview, copy_count, source_app, source_url, first_seen_at, created_at
    FROM entries
    WHERE copy_count > 1
    ORDER BY copy_count DESC, created_at DESC
    LIMIT 10
  `).all();

  // Hour × day-of-week heatmap data
  const heatmap = db.prepare(`
    SELECT
      CAST(strftime('%w', created_at) AS INTEGER) as dow,
      CAST(strftime('%H', created_at) AS INTEGER) as hour,
      COUNT(*) as count
    FROM entries
    GROUP BY dow, hour
  `).all();

  return {
    summary,
    topApps,
    topDomains: topDomainsList,
    hourCounts,
    dowCounts,
    dailyCounts,
    mostCopied,
    heatmap,
  };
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
