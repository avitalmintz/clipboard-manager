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

  const entriesContext = entries.map(e => ({
    id: e.id,
    type: e.type,
    preview: e.preview || '(image)',
    time: e.created_at,
  }));

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1024,
    system: `You are a clipboard search assistant. You receive a list of clipboard entries (each with id, type, preview text, and timestamp) and a natural language search query from the user.

Your job: find entries that match what the user is looking for. Consider:
- Semantic meaning, not just keywords
- Time references ("yesterday", "last week", "a few days ago")
- Content type hints ("url", "link", "code", "email address")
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
