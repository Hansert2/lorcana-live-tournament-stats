/**
 * Lorcana Tournament Scraper
 *
 * Fetches standings, pairings, and roster for any event on
 * https://tcg.ravensburgerplay.com/events/<eventId>
 * using the public REST API — no authentication required.
 *
 * Usage:
 *   node scraper.js <eventId>                     # prints JSON to stdout
 *   node scraper.js <eventId> --output out.json   # writes to file
 *
 * Example:
 *   node scraper.js 495144
 *   node scraper.js 495144 --output event.json
 */

const https = require('https');
const fs    = require('fs');

const API_BASE = 'https://api.cloudflare.ravensburgerplay.com/hydraproxy/api/v2';

// ─── HTTP helpers ─────────────────────────────────────────────────────────────

function getJSON(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'Accept':     'application/json',
        'Referer':    'https://tcg.ravensburgerplay.com/',
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        } else {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(new Error(`Invalid JSON from ${url}: ${e.message}`));
          }
        }
      });
    });
    req.on('error', reject);
  });
}

/** Runs async task functions with at most `limit` running at the same time. */
async function runWithConcurrency(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

/** Fetches all pages of a paginated endpoint and returns a flat results array. */
async function getAllPages(baseUrl, pageSize = 100) {
  let page = 1;
  const allResults = [];

  while (true) {
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}page=${page}&page_size=${pageSize}`;
    const data = await getJSON(url);

    const results = data.results ?? (Array.isArray(data) ? data : [data]);
    allResults.push(...results);

    if (!data.next_page_number || results.length === 0) break;
    page = data.next_page_number;
  }

  return allResults;
}

// ─── Scrapers ─────────────────────────────────────────────────────────────────

async function fetchEvent(eventId) {
  log(`Fetching event ${eventId}…`);
  return getJSON(`${API_BASE}/events/${eventId}/`);
}

async function fetchRoster(eventId) {
  log(`Fetching roster…`);
  return getAllPages(`${API_BASE}/events/${eventId}/registrations/`);
}

async function fetchRoundStandings(roundId, roundNumber) {
  log(`Fetching standings for round ${roundNumber} (id ${roundId})…`);
  return getAllPages(`${API_BASE}/tournament-rounds/${roundId}/standings/paginated/`);
}

async function fetchRoundPairings(roundId, roundNumber) {
  log(`Fetching pairings for round ${roundNumber} (id ${roundId})…`);
  const data = await getJSON(`${API_BASE}/tournament-rounds/${roundId}/matches/`);
  // The response is either {id, matches:[...]} or a paginated list
  if (data.matches && Array.isArray(data.matches)) return data.matches;
  return getAllPages(`${API_BASE}/tournament-rounds/${roundId}/matches/paginated/`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function scrapeEvent(eventId, existingData = null) {
  const event = await fetchEvent(eventId);

  // Collect all round objects across all phases
  const rounds = [];
  for (const phase of event.tournament_phases ?? []) {
    for (const round of phase.rounds ?? []) {
      rounds.push({ ...round, phaseName: phase.phase_name, phaseId: phase.id });
    }
  }
  log(`Found ${rounds.length} round(s) across ${event.tournament_phases?.length ?? 0} phase(s)`);

  // Fetch roster
  const roster = await fetchRoster(eventId);

  // Fetch standings + pairings for each round that has data.
  // Completed rounds are skipped when we already have their data (incremental refresh).
  const standingsByRound = {};
  const pairingsByRound  = {};

  const roundTasks = [];
  for (const round of rounds) {
    const complete = round.status === 'COMPLETE';

    if (round.standings_status === 'GENERATED') {
      if (complete && existingData?.standings?.[round.round_number]) {
        standingsByRound[round.round_number] = existingData.standings[round.round_number];
        log(`Reusing standings for round ${round.round_number} (complete)`);
      } else {
        roundTasks.push(async () => {
          standingsByRound[round.round_number] = await fetchRoundStandings(round.id, round.round_number);
        });
      }
    }

    if (round.pairings_status === 'GENERATED') {
      if (complete && existingData?.pairings?.[round.round_number]) {
        pairingsByRound[round.round_number] = existingData.pairings[round.round_number];
        log(`Reusing pairings for round ${round.round_number} (complete)`);
      } else {
        roundTasks.push(async () => {
          pairingsByRound[round.round_number] = await fetchRoundPairings(round.id, round.round_number);
        });
      }
    }
  }

  log(`Fetching ${roundTasks.length} round endpoint(s) with concurrency 5…`);
  await runWithConcurrency(roundTasks, 5);

  // Determine the "current" round (highest completed or in-progress)
  const currentRound = rounds
    .filter((r) => r.status !== 'UPCOMING')
    .sort((a, b) => b.round_number - a.round_number)[0] ?? rounds[0];

  return {
    eventId: event.id,
    name:    event.name,
    store:   event.store,
    address: event.full_address,
    startDatetime:  event.start_datetime,
    endDatetime:    event.end_datetime,
    timezone:       event.timezone,
    eventStatus:    event.event_status,
    displayStatus:  event.display_status,
    gameType:       event.game_type,
    eventType:      event.event_type,
    eventFormat:    event.event_format,
    gameplayFormat: event.gameplay_format?.name ?? null,
    capacity:       event.capacity,
    playerCount:    roster.length || event.registered_user_count,
    numberOfRounds: event.number_of_rounds,
    tiebreakers:    event.tiebreakers,
    phases: (event.tournament_phases ?? []).map((p) => ({
      id:           p.id,
      name:         p.phase_name,
      status:       p.status,
      roundType:    p.round_type,
      totalRounds:  p.number_of_rounds,
      rounds:       p.rounds,
    })),
    currentRound: currentRound
      ? { roundNumber: currentRound.round_number, status: currentRound.status, id: currentRound.id }
      : null,
    standings: standingsByRound,
    pairings:  pairingsByRound,
    roster,
    scrapedAt: new Date().toISOString(),
  };
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

function log(...args) {
  process.stderr.write(args.join(' ') + '\n');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node scraper.js <eventId> [--output <file.json>]');
    process.exit(1);
  }

  const eventId    = args[0];
  const outputIdx  = args.indexOf('--output');
  const outputFile = outputIdx !== -1 ? args[outputIdx + 1] : null;

  try {
    const data = await scrapeEvent(eventId);
    const json = JSON.stringify(data, null, 2);

    if (outputFile) {
      fs.writeFileSync(outputFile, json, 'utf8');
      log(`Wrote ${outputFile}`);
    } else {
      process.stdout.write(json + '\n');
    }
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { scrapeEvent };
