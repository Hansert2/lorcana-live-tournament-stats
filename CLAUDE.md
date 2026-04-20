# CLAUDE.md

## Project overview

This is a Node.js app that scrapes live Disney Lorcana TCG tournament data from the public Ravensburger Play API and serves it through a web UI.

- `scraper.js` — all API fetching logic; also usable as a CLI
- `server.js` — Express server; wraps the scraper with a 30-second cache
- `public/index.html` — single-file frontend (vanilla JS, no build step)

Key UI features:
- Multi-phase round label (`buildRoundLabel`) shows per-phase progress for Swiss + Top Cut events
- Player spotlight modal tracks cumulative W/L/D from match history (not standings strings)
- `fmtEventFormat` maps raw API format codes to human-readable labels

## Running the project

```bash
npm install
npm start          # http://localhost:3000?event=<eventId>
```

## Key conventions

- **No build step.** The frontend is a single `public/index.html` with all CSS and JS inline. Keep it that way unless there is a strong reason to add a bundler.
- **CommonJS only.** `package.json` sets `"type": "commonjs"`. Use `require`/`module.exports`, not ESM imports.
- **No authentication.** The Ravensburger Play API is fully public. Do not add auth headers or API keys.
- **Cache is intentionally simple.** The in-memory `Map` in `server.js` is deliberate — no Redis, no file cache. It resets on restart, which is fine for a live-event tool.
- **Pagination is handled in `getAllPages`.** Any new paginated endpoint should go through this helper.

## API base

```
https://api.cloudflare.ravensburgerplay.com/hydraproxy/api/v2
```

Key endpoints (all relative to the base):

| Endpoint | Notes |
|---|---|
| `GET /events/<id>/` | Event metadata, phases, and rounds; includes `tournament_phases`, `gameplay_format` |
| `GET /events/<id>/registrations/` | Paginated roster |
| `GET /tournament-rounds/<id>/standings/paginated/` | Paginated standings for a round |
| `GET /tournament-rounds/<id>/matches/` | Pairings (check for `.matches` array first, then fall back to paginated) |

## Coding style

- Keep functions small and named descriptively.
- Log progress to `stderr` (via the `log()` helper), never to `stdout` — `stdout` is reserved for JSON output in CLI mode.
- Validate event IDs with `/^\d+$/` before passing to the API (already done in `server.js`).
