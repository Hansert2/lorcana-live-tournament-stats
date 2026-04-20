# Lorcana Live Tournament Stats

A lightweight Node.js tool for fetching and displaying live standings, pairings, and roster data from Disney Lorcana TCG events on [tcg.ravensburgerplay.com](https://tcg.ravensburgerplay.com).

## Features

- Fetches event metadata, roster, standings, and pairings via the public Ravensburger Play API
- Handles paginated endpoints automatically
- Multi-phase event support (Swiss + Top Cut) with per-phase round progress display
- Player spotlight with cumulative W/L/D record and tiebreaker trajectory per round
- Serves a dark-themed web UI styled to match the Play Hub
- 30-second in-memory cache to avoid hammering the API during live events
- CLI mode for one-off data dumps to stdout or a JSON file

## Requirements

- Node.js 18+
- npm

## Setup

```bash
npm install
```

## Usage

### Web server (recommended for live events)

```bash
npm start
# or
node server.js
```

Open `http://localhost:3000?event=<eventId>` in your browser.

To use a custom port:

```bash
PORT=8080 node server.js
```

### CLI scraper

```bash
# Print JSON to stdout
node scraper.js <eventId>

# Write to a file
node scraper.js <eventId> --output out.json
```

**Example:**

```bash
node scraper.js 495144 --output event.json
```

## API

The server exposes one endpoint:

```
GET /api/event/:id
```

Returns a JSON object with:

| Field | Description |
|---|---|
| `eventId`, `name`, `store`, `address` | Event identity |
| `startDatetime`, `endDatetime`, `timezone` | Schedule |
| `eventStatus`, `displayStatus` | Current status |
| `playerCount`, `capacity`, `numberOfRounds` | Scale |
| `eventFormat`, `gameplayFormat` | Format (e.g. `SEALED`, `Core Constructed`) |
| `phases` | Array of tournament phases with rounds |
| `currentRound` | Highest active or in-progress round |
| `standings` | Standings keyed by round number |
| `pairings` | Pairings keyed by round number |
| `roster` | All registered players |
| `scrapedAt` | ISO timestamp of the fetch |

## Project Structure

```
.
├── scraper.js      # API fetching logic + CLI entry point
├── server.js       # Express server with caching
├── public/
│   └── index.html  # Single-page web UI
├── package.json
└── out.json        # Example scraped output (not tracked)
```

## Notes

- The Ravensburger Play API is public and requires no authentication.
- Standings and pairings are only fetched for rounds where `standings_status` / `pairings_status` is `"GENERATED"`.
- The event ID can be found in the URL of any event page: `https://tcg.ravensburgerplay.com/events/<eventId>`.
