# Clipboard Manager

A macOS clipboard manager with AI-powered semantic search. Captures everything you copy, lets you search it with natural language queries like *"what was that url I copied yesterday"* or *"that thing about saturday plans"*.

## Features

- **Live clipboard history** — captures text and images, deduplicates identical copies, auto-prunes entries older than 30 days
- **Source tracking** — records the app or website each entry was copied from (e.g. "Safari", "github.com", "Slack")
- **Timestamps** — first-seen and last-copied times for every entry, plus copy count
- **Keyword search** — instant full-text search across your clipboard history (SQLite FTS5)
- **AI semantic search** — natural language queries powered by Claude Haiku, with source-aware matching ("that url from Reddit", "the code I copied from VS Code")
- **Stats dashboard** — visualize your copying habits: top apps, top websites, hour-of-day distribution, day-by-hour heatmap, daily counts, most-copied items
- **Data portrait generator** — `npm run portrait` runs a script that uses Claude to generate a creative writeup of you based on your clipboard data (multiple styles: dossier, poem, story, haiku)
- **Pin favorites** — keep important entries at the top, exempt from auto-pruning
- **Global shortcut** — `Cmd+Shift+V` toggles the window from anywhere
- **Tray app** — lives in your menu bar, runs in the background
- **Local-first** — everything stored in a local SQLite database, API key encrypted via macOS Keychain

## Stack

- Electron (main process + renderer)
- React 19 for the UI
- `better-sqlite3` + FTS5 for storage and search
- `@anthropic-ai/sdk` for semantic search
- `active-win` for source app/URL detection
- Vite for building

## Setup

```bash
git clone https://github.com/avitalmintz/clipboard-manager.git
cd clipboard-manager
npm install
npm run build
npx electron .
```

To build a distributable `.app`:

```bash
npx electron-packager . "Clipboard Manager" --platform=darwin --arch=arm64 --out=out --overwrite
```

The packaged app will be in `out/Clipboard Manager-darwin-arm64/`. Drag it to `/Applications` or your Desktop.

## AI Search

AI search is optional. To enable it, click the gear icon in the status bar and enter your [Anthropic API key](https://console.anthropic.com/). The key is encrypted at rest using macOS Keychain via Electron's `safeStorage` API.

When AI mode is on (star icon in the search bar), queries are sent to Claude Haiku along with previews of your recent clipboard entries (200 chars max each, never full content). Claude returns matching entry IDs ranked by relevance.

## Data Portrait

A standalone script that generates a creative "data portrait" of you based on your clipboard history. Reads your local DB, sends aggregated stats and a sample of entries to Claude Sonnet, and writes a markdown file with the result.

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run portrait                       # default style (observational essay)
node scripts/generate-portrait.js --style=fbi    # FBI-style dossier
node scripts/generate-portrait.js --style=poem   # free verse poem
node scripts/generate-portrait.js --style=story  # short fiction
node scripts/generate-portrait.js --style=haiku  # series of haiku
```

Output goes to `portrait-<style>.md` in the current directory.

## Project Structure

```
src/
  main.js                 Electron main process: window, tray, global shortcut
  preload.js              contextBridge IPC API for the renderer
  clipboard-watcher.js    Polls the system clipboard every 500ms
  db.js                   SQLite wrapper with FTS5 search
  ipc-handlers.js         IPC handlers wiring renderer to main
  settings.js             API key storage (encrypted via safeStorage)
  semantic-search.js      Claude API integration
  App.jsx                 Root React component
  renderer.jsx            React entry point
  styles.css              App styles (with dark mode support)
index.html                Renderer HTML shell
vite.main.config.mjs      Vite config for main process (CJS output)
vite.preload.config.mjs   Vite config for preload
vite.renderer.config.mjs  Vite config for renderer (React)
```

Data lives at `~/Library/Application Support/clipboard-manager/` (SQLite DB + settings).

## License

MIT
