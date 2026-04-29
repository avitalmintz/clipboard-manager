import React, { useState, useEffect } from 'react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function daysBetween(a, b) {
  return Math.max(1, Math.round((new Date(b) - new Date(a)) / (1000 * 60 * 60 * 24)));
}

function BarChart({ data, max, label, accent = 'var(--accent)' }) {
  const m = max || Math.max(...data.map(d => d.count), 1);
  return (
    <div className="bar-chart">
      {data.map((row, i) => (
        <div key={i} className="bar-row">
          <div className="bar-label" title={row.label}>{row.label}</div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${(row.count / m) * 100}%`, background: accent }}
            />
          </div>
          <div className="bar-count">{row.count}</div>
        </div>
      ))}
      {data.length === 0 && (
        <div className="bar-empty">No data yet</div>
      )}
    </div>
  );
}

function HourChart({ hourCounts }) {
  // Fill in missing hours
  const counts = Array(24).fill(0);
  for (const row of hourCounts) counts[row.hour] = row.count;
  const max = Math.max(...counts, 1);

  return (
    <div className="hour-chart">
      {counts.map((c, h) => (
        <div key={h} className="hour-col" title={`${h}:00 — ${c} copies`}>
          <div className="hour-bar" style={{ height: `${(c / max) * 100}%` }} />
          <div className="hour-label">{h % 6 === 0 ? `${h}h` : ''}</div>
        </div>
      ))}
    </div>
  );
}

function Heatmap({ heatmap }) {
  // Build 7×24 grid
  const grid = Array(7).fill(null).map(() => Array(24).fill(0));
  let max = 0;
  for (const cell of heatmap) {
    grid[cell.dow][cell.hour] = cell.count;
    if (cell.count > max) max = cell.count;
  }

  return (
    <div className="heatmap">
      <div className="heatmap-header">
        <div className="heatmap-corner" />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="heatmap-hour-label">
            {h % 4 === 0 ? h : ''}
          </div>
        ))}
      </div>
      {grid.map((row, dow) => (
        <div key={dow} className="heatmap-row">
          <div className="heatmap-day-label">{DAYS[dow]}</div>
          {row.map((c, h) => (
            <div
              key={h}
              className="heatmap-cell"
              title={`${DAYS[dow]} ${h}:00 — ${c} copies`}
              style={{
                background: c === 0
                  ? 'var(--bg-hover)'
                  : `rgba(59, 130, 246, ${0.15 + (c / max) * 0.85})`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function DailyChart({ dailyCounts }) {
  if (!dailyCounts.length) return <div className="bar-empty">No data yet</div>;
  const max = Math.max(...dailyCounts.map(d => d.count), 1);
  return (
    <div className="daily-chart">
      {dailyCounts.map((d) => (
        <div key={d.day} className="daily-col" title={`${d.day} — ${d.count} copies`}>
          <div className="daily-bar" style={{ height: `${(d.count / max) * 100}%` }} />
        </div>
      ))}
    </div>
  );
}

export default function StatsView() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    window.clipboardAPI.getStats().then(setStats);
  }, []);

  if (!stats) {
    return <div className="stats-loading">Loading stats...</div>;
  }

  const { summary, topApps, topDomains, hourCounts, heatmap, dailyCounts, mostCopied } = stats;
  const trackingDays = summary.oldest ? daysBetween(summary.oldest, summary.newest || new Date().toISOString()) : 1;
  const avgPerDay = summary.total ? (summary.total / trackingDays).toFixed(1) : 0;

  return (
    <div className="stats-view">
      <div className="stats-header">
        <h2>Your Clipboard Portrait</h2>
        <p className="stats-period">
          {formatDate(summary.oldest)} → {formatDate(summary.newest)} · {trackingDays} days
        </p>
      </div>

      {/* Summary cards */}
      <div className="stat-cards">
        <div className="stat-card">
          <div className="stat-value">{summary.total.toLocaleString()}</div>
          <div className="stat-label">Total entries</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.total_copies.toLocaleString()}</div>
          <div className="stat-label">Total copies</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{avgPerDay}</div>
          <div className="stat-label">Per day</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.unique_apps}</div>
          <div className="stat-label">Apps used</div>
        </div>
      </div>

      {/* Top apps */}
      <section className="stats-section">
        <h3>Where you copy from</h3>
        <BarChart data={topApps} label="Apps" />
      </section>

      {/* Top domains */}
      {topDomains.length > 0 && (
        <section className="stats-section">
          <h3>Top websites</h3>
          <BarChart data={topDomains} label="Domains" accent="#8b5cf6" />
        </section>
      )}

      {/* When you copy - hour distribution */}
      <section className="stats-section">
        <h3>When you copy</h3>
        <HourChart hourCounts={hourCounts} />
      </section>

      {/* Heatmap */}
      <section className="stats-section">
        <h3>Day × Hour</h3>
        <Heatmap heatmap={heatmap} />
      </section>

      {/* Daily counts */}
      <section className="stats-section">
        <h3>Last 30 days</h3>
        <DailyChart dailyCounts={dailyCounts} />
      </section>

      {/* Most-copied items */}
      {mostCopied.length > 0 && (
        <section className="stats-section">
          <h3>Most-copied things</h3>
          <div className="top-items">
            {mostCopied.map((entry) => (
              <div key={entry.id} className="top-item">
                <div className="top-item-count">×{entry.copy_count}</div>
                <div className="top-item-preview">
                  {entry.type === 'image' ? '(image)' : entry.preview}
                </div>
                {entry.source_app && (
                  <div className="top-item-source">{entry.source_app}</div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
