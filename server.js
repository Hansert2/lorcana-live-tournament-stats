/**
 * Lorcana Tournament Stats Server
 *
 * Usage:
 *   node server.js            # runs on port 3000
 *   PORT=8080 node server.js  # custom port
 *
 * Open: http://localhost:3000?event=495144
 */

const express = require('express');
const path    = require('path');
const { scrapeEvent } = require('./scraper');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Simple in-memory cache ───────────────────────────────────────────────────
const CACHE_TTL_MS = 30 * 1000; // 30 seconds — fine for live tournament data
const cache = new Map(); // eventId → { data, fetchedAt }

async function getCachedEvent(eventId) {
  const hit = cache.get(eventId);
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) return hit.data;
  const data = await scrapeEvent(eventId);
  cache.set(eventId, { data, fetchedAt: Date.now() });
  return data;
}

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/event/:id', async (req, res) => {
  const eventId = req.params.id;
  if (!/^\d+$/.test(eventId)) {
    return res.status(400).json({ error: 'Invalid event ID' });
  }
  try {
    const data = await getCachedEvent(eventId);
    res.json(data);
  } catch (err) {
    console.error(`[server] Error fetching event ${eventId}:`, err.message);
    res.status(502).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Lorcana stats running at http://localhost:${PORT}`);
  console.log(`Try: http://localhost:${PORT}?event=495144`);
});
