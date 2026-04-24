import Anthropic from '@anthropic-ai/sdk';
import { getApiKey } from './settings.js';
import { getRecentPreviews, getEntriesByIds } from './db.js';

let client = null;
let cachedKey = null;

function getClient() {
  const apiKey = getApiKey();
  if (!apiKey) return null;
  if (!client || cachedKey !== apiKey) {
    client = new Anthropic({ apiKey });
    cachedKey = apiKey;
  }
  return client;
}

export async function semanticSearch(query) {
  const anthropic = getClient();
  if (!anthropic) {
    throw new Error('API key not configured. Open settings to add your Anthropic API key.');
  }

  const entries = getRecentPreviews(200);
  if (entries.length === 0) return [];

  const entriesContext = entries.map(e => {
    const ctx = {
      id: e.id,
      type: e.type,
      preview: e.preview || '(image)',
      time: e.created_at,
    };
    if (e.source_app) ctx.sourceApp = e.source_app;
    if (e.source_url) ctx.sourceUrl = e.source_url;
    if (e.source_window && !e.source_url) ctx.sourceWindow = e.source_window;
    return ctx;
  });

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1024,
    system: `You are a clipboard search assistant. You receive a list of clipboard entries and a natural language search query from the user.

Each entry may have:
- id, type ("text" or "image"), preview (text content), time (timestamp)
- sourceApp: the app it was copied from (e.g. "Safari", "Slack", "Code")
- sourceUrl: the page URL if copied from a browser
- sourceWindow: the window/tab title

Your job: find entries matching the user's query. Consider:
- Semantic meaning, not just keywords
- Time references ("yesterday", "last week", "a few days ago")
- Content type hints ("url", "link", "code", "email address")
- Source hints ("from Slack", "that Reddit link", "from VS Code", "something I copied from a website")
- Partial or fuzzy descriptions ("that thing about...", "something with...")

Return ONLY a JSON array of matching entry IDs, ordered by relevance (best match first). Return at most 20 IDs. If nothing matches, return []. No explanation, no markdown, just the JSON array.`,
    messages: [
      {
        role: 'user',
        content: `Clipboard entries:\n${JSON.stringify(entriesContext)}\n\nSearch: "${query}"`,
      },
    ],
  });

  const text = response.content[0].text.trim();
  let matchedIds;
  try {
    matchedIds = JSON.parse(text);
  } catch {
    const match = text.match(/\[[\s\S]*?\]/);
    matchedIds = match ? JSON.parse(match[0]) : [];
  }

  if (!Array.isArray(matchedIds) || matchedIds.length === 0) return [];

  return getEntriesByIds(matchedIds);
}
