import React, { useState, useEffect, useCallback, useRef } from 'react';
import StatsView from './StatsView.jsx';

function relativeTime(isoString) {
  const seconds = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 172800) return 'Yesterday';
  return new Date(isoString).toLocaleDateString();
}

function fullTimestamp(isoString) {
  const d = new Date(isoString);
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function shortTimestamp(isoString) {
  const d = new Date(isoString);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const sameDay = d.toDateString() === now.toDateString();

  const time = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (sameDay) return time;

  const date = d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : '2-digit',
  });

  return `${date}, ${time}`;
}

function buildTimestampTooltip(entry) {
  const parts = [`Copied: ${fullTimestamp(entry.created_at)}`];
  if (entry.first_seen_at && entry.first_seen_at !== entry.created_at) {
    parts.push(`First seen: ${fullTimestamp(entry.first_seen_at)}`);
  }
  if (entry.copy_count && entry.copy_count > 1) {
    parts.push(`Copied ${entry.copy_count} times`);
  }
  return parts.join('\n');
}

function SearchBar({ value, onChange, aiMode, onToggleAiMode, apiKeyAvailable }) {
  return (
    <div className={`search-bar ${aiMode ? 'ai-mode' : ''}`}>
      <svg className="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="11" cy="11" r="8" />
        <path d="M21 21l-4.35-4.35" />
      </svg>
      <input
        type="text"
        placeholder={aiMode ? 'Ask anything about your clipboard...' : 'Search clipboard history...'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus
      />
      {value && (
        <button className="clear-btn" onClick={() => onChange('')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      )}
      {apiKeyAvailable && (
        <button
          className={`ai-toggle ${aiMode ? 'active' : ''}`}
          onClick={onToggleAiMode}
          title={aiMode ? 'Switch to keyword search' : 'Switch to AI search'}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill={aiMode ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
            <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
          </svg>
        </button>
      )}
    </div>
  );
}

function formatSourceUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function SourceBadge({ entry }) {
  const { source_app, source_url } = entry;
  if (!source_app && !source_url) return null;
  const label = source_url ? formatSourceUrl(source_url) : source_app;
  return (
    <span className="entry-source" title={source_url || entry.source_window || source_app}>
      {source_url ? (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <path d="M2 12h20M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20" />
        </svg>
      ) : (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      )}
      {label}
    </span>
  );
}

function ClipboardEntry({ entry, onCopy, onPin, onDelete, onImageClick }) {
  const [hovering, setHovering] = useState(false);

  return (
    <div
      className={`entry ${entry.pinned ? 'pinned' : ''}`}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <div className="entry-icon">
        {entry.type === 'text' ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        )}
      </div>

      <div className="entry-content" onClick={() => onCopy(entry.id)}>
        {entry.type === 'text' ? (
          <span
            className="entry-text"
            dangerouslySetInnerHTML={
              entry.snippet
                ? { __html: entry.snippet }
                : undefined
            }
          >
            {entry.snippet ? undefined : entry.preview || '(empty)'}
          </span>
        ) : (
          <img
            src={entry.preview || ''}
            className="entry-thumbnail"
            alt="Clipboard image"
            onClick={(e) => {
              e.stopPropagation();
              onImageClick(entry.id);
            }}
          />
        )}
        <SourceBadge entry={entry} />
      </div>

      <div className="entry-meta" title={buildTimestampTooltip(entry)}>
        {entry.copy_count > 1 && (
          <span className="entry-count">×{entry.copy_count}</span>
        )}
        <div className="entry-time-block">
          <span className="entry-time">{relativeTime(entry.created_at)}</span>
          <span className="entry-time-abs">{shortTimestamp(entry.created_at)}</span>
        </div>
      </div>

      {hovering && (
        <div className="entry-actions">
          <button title="Copy" onClick={() => onCopy(entry.id)} className="action-btn copy-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
          <button title={entry.pinned ? 'Unpin' : 'Pin'} onClick={() => onPin(entry.id)} className="action-btn pin-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill={entry.pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          </button>
          <button title="Delete" onClick={() => onDelete(entry.id)} className="action-btn delete-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

function ImageModal({ src, onClose }) {
  if (!src) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <img src={src} alt="Full size" />
        <button className="modal-close" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function ApiKeyModal({ show, onClose, onSave }) {
  const [key, setKey] = useState('');

  if (!show) return null;

  const handleSave = () => {
    if (key.trim()) {
      onSave(key.trim());
      setKey('');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="api-key-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Anthropic API Key</h3>
        <p>Enter your API key to enable AI-powered semantic search.</p>
        <input
          type="password"
          placeholder="sk-ant-..."
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSave()}
          autoFocus
        />
        <div className="modal-buttons">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={handleSave} disabled={!key.trim()}>Save</button>
        </div>
      </div>
    </div>
  );
}

const PAGE_SIZE = 100;

export default function App() {
  const [entries, setEntries] = useState([]);
  const [pinnedEntries, setPinnedEntries] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [totalCount, setTotalCount] = useState(0);
  const [modalImage, setModalImage] = useState(null);
  const [aiMode, setAiMode] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [apiKeyAvailable, setApiKeyAvailable] = useState(false);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [view, setView] = useState('history'); // 'history' | 'stats'
  const searchTimeout = useRef(null);
  const searchIdRef = useRef(0);
  const containerRef = useRef(null);

  const loadEntries = useCallback(async () => {
    const [items, pinned, count] = await Promise.all([
      window.clipboardAPI.getEntries({ limit: PAGE_SIZE, offset: 0 }),
      window.clipboardAPI.getPinnedEntries(),
      window.clipboardAPI.getEntryCount(),
    ]);
    setEntries(items);
    setPinnedEntries(pinned);
    setTotalCount(count);
    setHasMore(items.length === PAGE_SIZE);
  }, []);

  const loadMoreEntries = useCallback(async () => {
    if (loadingMore || !hasMore || searchQuery) return;
    setLoadingMore(true);
    try {
      const more = await window.clipboardAPI.getEntries({
        limit: PAGE_SIZE,
        offset: entries.length,
      });
      if (more.length > 0) {
        setEntries((prev) => [...prev, ...more]);
      }
      if (more.length < PAGE_SIZE) {
        setHasMore(false);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [entries.length, hasMore, loadingMore, searchQuery]);

  const doSearch = useCallback(async (query) => {
    if (!query.trim()) {
      loadEntries();
      setAiError(null);
      return;
    }
    const results = await window.clipboardAPI.searchEntries(query);
    setEntries(results);
    setPinnedEntries([]);
  }, [loadEntries]);

  const doSemanticSearch = useCallback(async (query) => {
    if (!query.trim()) {
      loadEntries();
      setAiError(null);
      setAiLoading(false);
      return;
    }

    const thisSearchId = ++searchIdRef.current;
    setAiLoading(true);
    setAiError(null);

    try {
      const response = await window.clipboardAPI.semanticSearch(query);

      // Discard stale results
      if (searchIdRef.current !== thisSearchId) return;

      if (response.error) {
        setAiError(response.error);
        setEntries([]);
      } else {
        setEntries(response.results);
        setAiError(null);
      }
      setPinnedEntries([]);
    } catch (err) {
      if (searchIdRef.current !== thisSearchId) return;
      setAiError(err.message || 'Search failed');
      setEntries([]);
    } finally {
      if (searchIdRef.current === thisSearchId) {
        setAiLoading(false);
      }
    }
  }, [loadEntries]);

  useEffect(() => {
    loadEntries();
    window.clipboardAPI.hasApiKey().then(setApiKeyAvailable);
  }, [loadEntries]);

  useEffect(() => {
    const cleanup = window.clipboardAPI.onNewEntry(() => {
      if (!searchQuery) loadEntries();
    });
    return cleanup;
  }, [loadEntries, searchQuery]);

  // Refresh relative timestamps every 30s
  useEffect(() => {
    const timer = setInterval(() => {
      setEntries((prev) => [...prev]);
      setPinnedEntries((prev) => [...prev]);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const handleSearchChange = useCallback((value) => {
    setSearchQuery(value);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);

    if (aiMode) {
      searchTimeout.current = setTimeout(() => doSemanticSearch(value), 600);
    } else {
      searchTimeout.current = setTimeout(() => doSearch(value), 200);
    }
  }, [doSearch, doSemanticSearch, aiMode]);

  const handleToggleAiMode = useCallback(() => {
    setAiMode((prev) => {
      const next = !prev;
      // Re-run search with new mode if there's an active query
      if (searchQuery.trim()) {
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        if (next) {
          doSemanticSearch(searchQuery);
        } else {
          setAiLoading(false);
          setAiError(null);
          doSearch(searchQuery);
        }
      }
      return next;
    });
  }, [searchQuery, doSearch, doSemanticSearch]);

  const handleCopy = useCallback(async (id) => {
    await window.clipboardAPI.copyEntry(id);
  }, []);

  const handlePin = useCallback(async (id) => {
    await window.clipboardAPI.togglePin(id);
    if (searchQuery) {
      if (aiMode) doSemanticSearch(searchQuery);
      else doSearch(searchQuery);
    } else {
      loadEntries();
    }
  }, [loadEntries, doSearch, doSemanticSearch, searchQuery, aiMode]);

  const handleDelete = useCallback(async (id) => {
    await window.clipboardAPI.deleteEntry(id);
    if (searchQuery) {
      if (aiMode) doSemanticSearch(searchQuery);
      else doSearch(searchQuery);
    } else {
      loadEntries();
    }
  }, [loadEntries, doSearch, doSemanticSearch, searchQuery, aiMode]);

  const handleImageClick = useCallback(async (id) => {
    const entry = await window.clipboardAPI.getEntry(id);
    if (entry && entry.type === 'image') {
      setModalImage(entry.content);
    }
  }, []);

  const handleSaveApiKey = useCallback(async (key) => {
    await window.clipboardAPI.saveApiKey(key);
    setApiKeyAvailable(true);
    setShowApiKeyModal(false);
  }, []);

  return (
    <div className="app">
      <div className="titlebar-drag" />

      <div className="view-tabs">
        <button
          className={`view-tab ${view === 'history' ? 'active' : ''}`}
          onClick={() => setView('history')}
        >
          History
        </button>
        <button
          className={`view-tab ${view === 'stats' ? 'active' : ''}`}
          onClick={() => setView('stats')}
        >
          Stats
        </button>
      </div>

      {view === 'stats' ? (
        <StatsView />
      ) : (
        <>
      <SearchBar
        value={searchQuery}
        onChange={handleSearchChange}
        aiMode={aiMode}
        onToggleAiMode={handleToggleAiMode}
        apiKeyAvailable={apiKeyAvailable}
      />

      <div
        className="entries-container"
        ref={containerRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
            loadMoreEntries();
          }
        }}
      >
        {aiLoading ? (
          <div className="ai-loading">
            <div className="loading-dots"><span /><span /><span /></div>
            <span>Searching with AI...</span>
          </div>
        ) : (
          <>
            {!searchQuery && pinnedEntries.length > 0 && (
              <div className="section">
                <div className="section-header">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                  <span>Pinned</span>
                </div>
                {pinnedEntries.map((entry) => (
                  <ClipboardEntry
                    key={entry.id}
                    entry={entry}
                    onCopy={handleCopy}
                    onPin={handlePin}
                    onDelete={handleDelete}
                    onImageClick={handleImageClick}
                  />
                ))}
              </div>
            )}

            <div className="section">
              {!searchQuery && pinnedEntries.length > 0 && (
                <div className="section-header">
                  <span>Recent</span>
                </div>
              )}
              {aiError ? (
                <div className="empty-state ai-error">{aiError}</div>
              ) : entries.length === 0 ? (
                <div className="empty-state">
                  {searchQuery
                    ? (aiMode ? 'No matching entries found' : 'No results found')
                    : 'Copy something to get started'}
                </div>
              ) : (
                <>
                  {entries.map((entry) => (
                    <ClipboardEntry
                      key={entry.id}
                      entry={entry}
                      onCopy={handleCopy}
                      onPin={handlePin}
                      onDelete={handleDelete}
                      onImageClick={handleImageClick}
                    />
                  ))}
                  {!searchQuery && loadingMore && (
                    <div className="load-more-indicator">
                      <div className="loading-dots"><span /><span /><span /></div>
                    </div>
                  )}
                  {!searchQuery && !hasMore && entries.length > 0 && (
                    <div className="end-of-list">end of history</div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>

        </>
      )}

      <div className="status-bar">
        <span>{totalCount} {totalCount === 1 ? 'item' : 'items'}</span>
        <button className="settings-btn" onClick={() => setShowApiKeyModal(true)} title="Settings">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      <ImageModal src={modalImage} onClose={() => setModalImage(null)} />
      <ApiKeyModal
        show={showApiKeyModal}
        onClose={() => setShowApiKeyModal(false)}
        onSave={handleSaveApiKey}
      />
    </div>
  );
}
