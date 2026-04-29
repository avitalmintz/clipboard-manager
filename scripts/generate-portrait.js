#!/usr/bin/env node
/**
 * Generate a "data portrait" from your clipboard history.
 *
 * Reads your clipboard SQLite DB, computes stats, sends a sample to Claude,
 * and writes a creative writeup to portrait.md in the current directory.
 *
 * Usage:
 *   node scripts/generate-portrait.js
 *   node scripts/generate-portrait.js --style=fbi
 *   node scripts/generate-portrait.js --style=poem
 *   node scripts/generate-portrait.js --style=story
 *
 * Requires: ANTHROPIC_API_KEY env var, OR run from inside the project where
 * the API key is stored in the app's settings.json.
 */

const Database = require('better-sqlite3');
const Anthropic = require('@anthropic-ai/sdk');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const STYLES = {
  default: 'A concise, observational data portrait. Mix punchy stats with 2–3 short paragraphs of synthesis. Direct and a little wry.',
  fbi: 'An FBI case file / dossier. Use redacted-document formatting: subject summary, behavioral patterns, known associates (apps), routines, anomalies, threat assessment (low). Clinical and dry.',
  poem: 'A long-form free-verse poem in the style of a self-portrait. Vulnerable, observational, lyrical. Use real numbers and details, but make them sing.',
  story: 'A short fictional narrative in second person ("you"), where the data forms the protagonist. Think Borges or a quiet character study.',
  haiku: 'A series of 7-12 connected haiku. Each haiku captures one specific data pattern.',
};

function getDbPath() {
  return path.join(
    os.homedir(),
    'Library/Application Support/Clipboard Manager/clipboard-history.db'
  );
}

function getApiKey() {
  // Prefer env var
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;

  // Fall back to settings.json — note: it's encrypted with safeStorage and
  // can only be decrypted from inside the Electron app.
  const settingsPath = path.join(
    os.homedir(),
    'Library/Application Support/Clipboard Manager/settings.json'
  );
  try {
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    if (settings.apiKey) return settings.apiKey;
  } catch {}

  console.error('ERROR: No API key found.');
  console.error('Set ANTHROPIC_API_KEY env var:');
  console.error('  export ANTHROPIC_API_KEY=sk-ant-...');
  console.error('  node scripts/generate-portrait.js');
  process.exit(1);
}

function gatherData(db) {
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
    SELECT source_app, COUNT(*) as count
    FROM entries
    WHERE source_app IS NOT NULL
    GROUP BY source_app ORDER BY count DESC LIMIT 20
  `).all();

  const topUrls = db.prepare(`
    SELECT source_url, COUNT(*) as count
    FROM entries
    WHERE source_url IS NOT NULL
    GROUP BY source_url
  `).all();
  const domainMap = new Map();
  for (const r of topUrls) {
    try {
      const host = new URL(r.source_url).hostname.replace(/^www\./, '');
      domainMap.set(host, (domainMap.get(host) || 0) + r.count);
    } catch {}
  }
  const topDomains = [...domainMap.entries()]
    .map(([host, count]) => ({ host, count }))
    .sort((a, b) => b.count - a.count).slice(0, 15);

  const hourCounts = db.prepare(`
    SELECT CAST(strftime('%H', created_at) AS INTEGER) as hour, COUNT(*) as count
    FROM entries GROUP BY hour ORDER BY hour
  `).all();

  const dowCounts = db.prepare(`
    SELECT CAST(strftime('%w', created_at) AS INTEGER) as dow, COUNT(*) as count
    FROM entries GROUP BY dow ORDER BY dow
  `).all();

  const mostCopied = db.prepare(`
    SELECT preview, copy_count, source_app, source_url
    FROM entries WHERE copy_count > 1
    ORDER BY copy_count DESC LIMIT 15
  `).all();

  // Pull a representative sample of actual copy content (truncated)
  const sample = db.prepare(`
    SELECT preview, source_app, source_url, created_at
    FROM entries
    WHERE preview IS NOT NULL AND length(preview) > 5
    ORDER BY RANDOM() LIMIT 100
  `).all().map(e => ({
    text: (e.preview || '').slice(0, 150),
    from: e.source_app,
    url: e.source_url,
    when: e.created_at,
  }));

  return { summary, topApps, topDomains, hourCounts, dowCounts, mostCopied, sample };
}

function buildPrompt(data, styleInstruction) {
  const { summary, topApps, topDomains, hourCounts, dowCounts, mostCopied, sample } = data;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return `You are an essayist writing a "data portrait" of a person, based entirely on what they've copied to their clipboard. Treat the clipboard as evidence of attention — what they paused on, returned to, sent to friends, captured.

STYLE INSTRUCTION:
${styleInstruction}

LENGTH: 600–900 words.

DATA:

Summary:
- Total entries: ${summary.total}
- Total copy actions: ${summary.total_copies}
- Tracking period: ${summary.oldest} to ${summary.newest}
- Unique apps used: ${summary.unique_apps}
- Text entries: ${summary.text_count}, Image entries: ${summary.image_count}

Top apps (by copy count):
${topApps.map(a => `- ${a.source_app}: ${a.count}`).join('\n')}

Top websites:
${topDomains.map(d => `- ${d.host}: ${d.count}`).join('\n')}

Hour-of-day distribution (when copies happen):
${hourCounts.map(h => `- ${h.hour}:00 — ${h.count}`).join('\n')}

Day-of-week distribution:
${dowCounts.map(d => `- ${days[d.dow]}: ${d.count}`).join('\n')}

Most-copied items (things they've copied multiple times):
${mostCopied.map(m => `- "${(m.preview || '').slice(0, 100)}" (×${m.copy_count}, from ${m.source_app || '?'})`).join('\n')}

Sample of actual clipboard content (random selection, may include personal info — handle with discretion):
${sample.map(s => `- [${s.from || '?'}] "${s.text}"`).join('\n')}

INSTRUCTIONS:
- Synthesize what this person seems to be: their habits, attentions, anxieties, relationships, work
- Use specific numbers and quoted phrases from the data
- Notice contradictions, repetitions, the texture of their inner life as visible through what they highlight
- Don't list everything — be selective and thematic
- If you see what looks like sensitive personal content (passwords, health stuff, intimate messages), allude to its texture without quoting verbatim
- The person reading this IS the subject. Make it feel like being seen.

Write the portrait now.`;
}

async function main() {
  const args = process.argv.slice(2);
  const styleArg = args.find(a => a.startsWith('--style='));
  const styleKey = styleArg ? styleArg.split('=')[1] : 'default';
  const styleInstruction = STYLES[styleKey] || STYLES.default;

  console.log(`Reading clipboard data...`);
  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    console.error(`ERROR: Database not found at ${dbPath}`);
    console.error(`Make sure Clipboard Manager has been opened at least once.`);
    process.exit(1);
  }
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  const data = gatherData(db);
  db.close();

  console.log(`Found ${data.summary.total} entries from ${data.summary.unique_apps} apps`);
  console.log(`Generating portrait (style: ${styleKey})...`);

  const apiKey = getApiKey();
  const anthropic = new Anthropic({ apiKey });

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-5-20250929',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: buildPrompt(data, styleInstruction),
      },
    ],
  });

  const portraitText = response.content[0].text;

  const outPath = path.join(process.cwd(), `portrait-${styleKey}.md`);
  const stats = `# Clipboard Data Portrait

Generated: ${new Date().toISOString()}
Style: ${styleKey}
Source: ${data.summary.total} clipboard entries from ${data.summary.unique_apps} apps
Period: ${data.summary.oldest} → ${data.summary.newest}

---

${portraitText}

---

## Raw stats

- **Total entries**: ${data.summary.total}
- **Total copy actions**: ${data.summary.total_copies}
- **Text entries**: ${data.summary.text_count}
- **Image entries**: ${data.summary.image_count}

### Top 5 apps
${data.topApps.slice(0, 5).map(a => `- ${a.source_app}: ${a.count}`).join('\n')}

### Top 5 websites
${data.topDomains.slice(0, 5).map(d => `- ${d.host}: ${d.count}`).join('\n')}
`;

  fs.writeFileSync(outPath, stats);
  console.log(`\n✓ Portrait written to: ${outPath}\n`);
  console.log('---');
  console.log(portraitText.slice(0, 500) + (portraitText.length > 500 ? '...' : ''));
  console.log('---');
}

main().catch(err => {
  console.error('Failed:', err.message);
  if (err.status) console.error('Status:', err.status);
  process.exit(1);
});
