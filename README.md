# Krikbuss

![Illustrated over 16. Mumbai go from 128 for 3 to 141 for 4 against Chennai, with a single, a dot, four, two, a wicket and six.](docs/over.svg)

**KRIKBUZZ LIVE** is a real-time cricket app for a simulated T20 series. Watch a chase, predict the next over, and reopen a finished match to see which deliveries changed the result.

[Quick start](#quick-start) · [Match centre](#match-centre) · [System design](#system-design) · [Source map](#source-map) · [API](#api) · [Testing](#testing) · [Deployment](#deployment)

| Series | Format | Match engine | Live updates |
| --- | --- | --- | --- |
| 6 fictional clubs and 66 players | 20 overs per side | 15 pairings per rotation | WebSocket with ordered replay |

[Frontend](frontend/) · [Backend](backend/) · [Shared match types](shared/) · [Browser tests](frontend/tests/) · [Backend tests](backend/tests/) · [Frontend settings](frontend/.env.example) · [Backend settings](backend/.env.example)

## Quick start

Use Node.js 24 and npm from the repository root. The frontend and backend have independent package manifests, lockfiles and installations. Both import the sibling [shared](shared/) folder.

```sh
npm --prefix backend ci --include=dev --include=optional
npm --prefix frontend ci --include=dev --include=optional
```

Copy the two `.env.example` files to `.env` inside their respective folders if you need to set private or public values. Preserve any existing files. Development uses local defaults when files are absent. The first run with no MongoDB URI downloads a MongoDB binary and starts a persistent development replica set on port 27187. Provide a dedicated Redis instance for multiple servers. Use Atlas, Redis and signing credentials in production.

### Run separately

| Terminal | Command | Verify |
| --- | --- | --- |
| Backend | `npm --prefix backend run dev` | [Health](http://localhost:5000/api/health), [readiness](http://localhost:5000/api/ready) and [matches](http://localhost:5000/api/matches) |
| Frontend | `npm --prefix frontend run dev` | [Website](http://localhost:5173) |

The website reads `VITE_API_URL=http://localhost:5000` in development. Vite proxies the HTTP API and the browser connects to the corresponding WebSocket feed. If the backend port changes, update the frontend variable and restart Vite.

### Run together

Run `npm --prefix backend run dev:full` instead of the two processes. Open [Home](http://localhost:5000) or the [intro preview](http://localhost:5000/?intro=1). For a local production bundle with Express serving the website, use the following commands.

```sh
npm --prefix backend run build
npm --prefix frontend run build:combined
npm --prefix backend run start:full
```

The combined bundle explicitly uses the current origin. A separately deployed frontend requires the public HTTPS backend origin at build time. See the [deployment guide](DEPLOYMENT_GUIDE.md).

## Match centre

| Where to go | What to try |
| --- | --- |
| [Home](http://localhost:5000/) | Open the current match, compare live and previous highlights, and inspect a player’s contribution. |
| [Matches](http://localhost:5000/matches) | Switch between Live, Upcoming and Completed. A live card shows both teams, scores and the toss or chase equation. |
| [Upcoming](http://localhost:5000/matches/upcoming) | Check the next three fixtures, set a reminder and review both squads. Score data becomes available after play starts. |
| [Completed](http://localhost:5000/matches/completed) | Open a result for the award, scorecard, squads, over breakdown and highlights. |
| [Live](http://localhost:5000/live) | Follow the striker, bowler, partnership, last deliveries, target and required rate. |
| [Analytics](http://localhost:5000/analytics) | Inspect recorded shot directions and pitch locations. Select a player for individual figures and history. |
| [Predict](http://localhost:5000/predictions) and [Leaderboard](http://localhost:5000/leaderboard) | Submit a pick before the first attempt of the next over and track points, accuracy and streaks. |
| [Fan Zone](http://localhost:5000/fans) | Read the conversation. A signed-in fan can post after moderation approves the message. |

The mobile tab bar keeps Home, Matches, Predict, Fan Zone and Profile within reach. The match centre has its own top tabs. Player details, Match AI, alerts and profile settings open in a bottom sheet on phones. The back action returns to the previous screen. On desktop, the header carries the account control.

```mermaid
flowchart TD
  Home[Home] --> Hub[Live match centre]
  Matches[Matches] --> Live[Live card]
  Live --> Hub
  Matches --> Next[Upcoming]
  Matches --> Past[Completed]
  Next --> Preview[Fixture info, squads and reminder]
  Past --> Archive[Final score, awards and overs]
  Hub --> Tabs[Overview, commentary and scorecard]
  Hub --> Detail[Analytics and lineups]
  Detail --> Player[Player sheet]
  Hub --> Pick[Predict the next over]
  Pick --> Rank[Leaderboard]
  Hub --> Chat[Fan Zone]
```

### The teams

| Club | Code | Club | Code |
| --- | --- | --- | --- |
| Mumbai Falcons | MUM | Chennai Lions | CHE |
| Delhi Kites | DEL | Kolkata Tigers | KOL |
| Bengaluru Bulls | BLR | Hyderabad Stars | HYD |

Each club plays every other club once per rotation. The producer keeps three fixtures queued and advances the schedule after a result. Times are relative to the current match, so a quick chase brings the next fixture forward.

### How one over scores

Mumbai start over 16 at **128/3**. The next six legal deliveries are `1 · 0 · 4 · 2 · W · 6`. That is **13 runs and one wicket**, leaving Mumbai at **141/4 after 16 overs**.

| Pick submitted before the over | Result for this over | Points |
| --- | --- | ---: |
| `11+` | Exact range | 10 |
| `6-10` | Adjacent range | 3 |
| `0-5` | Two ranges away | 0 |

A first-ball wide locks the pick even though the legal ball count stays at zero. Extras count toward team runs. If a chase ends before the sixth legal ball, outstanding picks for that unfinished over are void. A void pick does not lower accuracy.

```mermaid
flowchart LR
  Pick[Submit range] --> Open{Over open?}
  Open -->|No| Conflict[409 / Refresh match]
  Open -->|Yes| Pending[Pending pick]
  Pending --> Sixth{Six legal balls?}
  Sixth -->|Yes| Score[Settle 10, 3 or 0]
  Sixth -->|Innings ends early| Void[Void pick]
  Score --> Board[Update standings]
```

**Scoring details.** A side finishes at 120 legal deliveries, ten wickets or a successful chase. Wides and no-balls add an extra without consuming a legal delivery. Byes and leg byes contribute to team totals. Ties stand. The simulator models bowled dismissals and single-run extras. It does not simulate every dismissal or fielding scenario.

**Player of the Match** uses `runs + 25 × wickets + 6 × maidens`, with runs breaking equal ratings. The fan leaderboard sorts by points, then exact picks, then user ID. Accuracy is the share of settled picks in the exact range.

## System design

React renders the latest committed snapshot. Express serves the app and HTTP API. One producer decides when the next ball is due. MongoDB stores deliveries, the current score and a record of events still waiting to be published. Redis connects processes when the app runs across multiple instances.

```mermaid
flowchart TB
  UI["Browser · React + Zustand"] -->|HTTP reads and writes| API["Express API"]
  UI -->|Connect with last sequence| Hub["WebSocket hub"]
  Hub -->|Live and replay frames| UI
  API --> DB[("MongoDB replica set")]
  Clock["Single producer"] --> Engine["T20 scoring engine"]
  Engine -->|Atomic update| DB
  DB -->|Committed outbox entries| Jobs["Publisher"]
  Jobs -->|Single process| Hub
  Jobs -->|Multiple processes| Bus["Redis Pub/Sub"]
  Bus --> Hub
  Jobs --> Queue["BullMQ or local tasks"]
  Queue --> Enrich["Commentary and summaries"]
  Enrich --> DB
  Enrich -.-> AI["Gemini"]
  API -.->|Questions and moderation| AI
  Jobs --> Push["Web Push with VAPID"]
  Push --> SW["Browser service worker"]
```

### From a delivery to a screen

1. **Advance.** The producer checks the stored deadline and version. The scoring engine computes the next match state and one delivery.
2. **Commit.** One transaction saves the delivery, innings, player figures, changed match state and outbox entry. At an over boundary it also settles picks. At the end of a match it saves the final snapshot and match standings.
3. **Publish.** The publisher reads committed entries in sequence order. It sends live data directly in local mode or through Redis Pub/Sub. Commentary and push delivery run separately from scoring.
4. **Render.** The client applies the next sequence, updates its saved snapshot and refreshes affected views. If a connection drops, the client asks for missing deliveries.

### Reconnecting without double-counting

A `cycleId` identifies one match in the repeating series. A `seq` identifies a delivery in the shared stream and keeps increasing across matches. The distinction matters when a browser disconnects just before the winning run.

```mermaid
sequenceDiagram
  participant C as Browser
  participant H as WebSocket hub
  participant M as MongoDB
  C->>H: Connect with since=120
  H->>M: Read checkpoint and missing balls
  M-->>H: Checkpoint 123 and balls 121 to 123
  Note over H: Hold new live balls during replay
  H-->>C: Replay 121, 122, 123
  H-->>C: Sync snapshot at 123
  H-->>C: Buffered ball 124
  H-->>C: Live ball 125
```

The hub ignores sequences already delivered. It keeps up to 512 incoming live frames per replaying connection. If the buffer fills, it closes the connection so the client can resume again from its saved sequence. A gap triggers a reconnect for replay. If a client reports a sequence ahead of the server, the hub sends `reset`. The browser can then fetch a fresh snapshot. A saved score can be viewed offline after a successful visit to the built app.

### Data model

These are logical relationships. MongoDB stores documents and embedded snapshots. The diagram uses simplified names for readability.

```mermaid
erDiagram
  SERIES ||--o{ FIXTURE : schedules
  SERIES ||--o{ MATCH_CYCLE : archives
  MATCH_CYCLE ||--|{ INNINGS : contains
  INNINGS ||--o{ BALL : records
  MATCH_CYCLE ||--o{ PLAYER_STATS : captures
  TEAM ||--|{ PLAYER : fields
  PLAYER ||--o{ PLAYER_STATS : earns
  FAN ||--o{ PREDICTION : submits
  MATCH_CYCLE ||--o{ PREDICTION : settles
  FAN ||--o| LEADERBOARD_ENTRY : accumulates
  FAN ||--o{ CHAT_MESSAGE : posts
  BALL ||--o| COMMENTARY : describes
```

| Stored information | How it stays consistent |
| --- | --- |
| `matches`, `balls`, `outboxEvents` | A unique match and sequence pair identifies each delivery. Transactional writes keep the score and publication record together. |
| `matchCycles`, `innings`, `playerStats` | Archive reads use the recorded cycle, so a new pairing cannot overwrite the previous result. |
| `predictions`, `leaderboard` | One pick per fan, match, cycle, innings and over. Pick submission and scoring contend on the same match document. |
| `chatMessages`, `commentaries`, `inningsSummaries` | Only approved chat is saved. Delivery commentary and innings summaries have separate identities. |
| `pushSubscriptions` | Each endpoint records its claimed sequence to suppress duplicate sends. Push delivery is best effort. |

## Source map

| Area | Responsibility |
| --- | --- |
| [React entry](frontend/src/main.tsx), [App](frontend/src/App.tsx), [routes](frontend/src/routes/) | Providers, navigation and lazy routes |
| [Components](frontend/src/components/), [pages](frontend/src/pages/), [styles](frontend/src/styles/) | Shared controls, cricket visuals, motion, charts, layouts and responsive styles |
| [Features](frontend/src/features/) | Google login, account, match directory, squads, predictions, standings, chat, analytics, assistant and alerts |
| [Browser services](frontend/src/services/), [configuration](frontend/src/config/), [store](frontend/src/stores/) | HTTP, JWT session recovery, connection URLs, WebSocket replay and IndexedDB |
| [Public assets](frontend/public/) | Service worker, manifest, images, icons, logos and player portraits |
| [Persistent entry](backend/src/runtime.ts), [HTTP function](backend/src/http.ts) | The persistent server owns the producer and hub. The function serves HTTP only. |
| [Backend configuration](backend/src/config/), [validators](backend/src/validators/) | Environment, Atlas and Redis connections, CORS, identity, Gemini and request validation |
| [Routes](backend/src/routes/), [controllers](backend/src/controllers/), [middleware](backend/src/middleware/) | Express routing, accounts, rate limits and access control |
| [Models](backend/src/models/), [repositories](backend/src/repositories/) | Mongoose schemas, unique indexes, roster upserts and match queries |
| [Simulator](backend/src/simulator/), [services](backend/src/services/) | Cricket engine, tracking, state transactions, picks, scoring, chat, Gemini and notifications |
| [WebSockets](backend/src/websocket/), [jobs](backend/src/jobs/) | Replay, fan-out, outbox publishing and BullMQ |
| [Shared](shared/) | Match contracts, roster and alert generation |
| [Cross-package tests](tests/) | Development workflow, origins, import graph, credential boundaries and load harness |

## Configuration

The [backend example](backend/.env.example) lists all server options. The backend starts independently of the website. The runtime reads injected values first, then development-only `backend/.env.local` overrides, then `backend/.env`. Empty MongoDB and signing overrides intentionally select local development data and keys. Production validation runs before serving traffic. Use `npm --prefix backend run check:env -- --online` to check the deployment file and external provider connectivity without exposing values.

The [frontend example](frontend/.env.example) contains public settings only. Use one `VITE_API_URL` for the normal persistent service. `VITE_REALTIME_ORIGIN` is reserved for an optional split deployment. Use a Google Web client ID on the backend and register the exact browser origin in Google Cloud. The frontend may also receive the matching public `VITE_GOOGLE_CLIENT_ID`.

The browser keeps its bearer token in memory and uses an HttpOnly cookie for session restoration. Vite and Vercel proxy same-origin API requests. The native socket is a public read-only feed with no account privileges. See [browser access](DEPLOYMENT_GUIDE.md#browser-access) for optional restrictions.

## API

All examples below assume a running local server. Public reads work without signing in. Authenticated requests use an `Authorization: Bearer <token>` header. Send JSON except for binary photo uploads.

```sh
curl http://localhost:5000/api/health
curl http://localhost:5000/api/matches/demo/snapshot
curl http://localhost:5000/api/matches/demo/fixtures
curl http://localhost:5000/api/matches/demo/archive
```

### Match endpoints

Prefix each path in this table with `/api/matches/demo`.

| Method | Path | Access and response |
| --- | --- | --- |
| GET | `/snapshot` | Current match and the deliveries in its cycle |
| GET | `/balls?since=120` | Deliveries after the specified sequence, in ascending order |
| GET | `/fixtures` | Next three scheduled matches |
| GET | `/archive` | Up to 12 results. Pass `?before=<cycleId>` for earlier matches |
| GET | `/archive/:id` | Final score, deliveries, standings and summaries |
| GET | `/players/:id` | Up to eight prior match records for a player |
| GET | `/summaries` | Two latest innings summaries |
| GET, POST | `/predictions` | Signed-in fan’s history or a new pick |
| GET | `/leaderboard` | Cumulative points, exact picks, streak and accuracy |
| GET, POST | `/chat` | Read recent messages or submit a fan message for moderation |
| POST | `/ask` | Match answer, sequence, cycle and timestamp |
| GET | `/admin` | Administrator metrics for sockets, storage, queue and moderation |
| POST | `/simulate` | Administrator action that advances play by one delivery |

A sample prediction for the illustrated over follows. Read the current cycle, innings and available over before submitting a real pick. The server expects the ASCII range strings `0-5`, `6-10` or `11+`.

```json
{
  "cycleId": 1,
  "innings": 1,
  "over": 16,
  "bucket": "11+"
}
```

<details>
<summary><strong>Account, settings and notification routes</strong></summary>

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` or `/api/auth/login` | Create an account or sign in |
| GET | `/api/auth/google/config` | Read the public Google client configuration |
| POST | `/api/auth/google` | Verify the Google sign-in credential |
| POST | `/api/auth/session` or `/api/auth/logout` | Restore or clear the browser session |
| PATCH | `/api/me` | Edit the signed-in profile |
| PUT, DELETE | `/api/me/photo` | Replace or remove the profile photo |
| GET | `/api/settings` | Public push key and moderation availability |
| POST, DELETE | `/api/push` | Enroll or remove a browser subscription |

</details>

### WebSocket contract

Connect to `ws://localhost:5000/ws?matchId=demo&since=120` with the last sequence you have applied. Use `wss://` behind HTTPS. The socket is read-only. Submit chat and predictions over HTTP.

| Frame | Client action |
| --- | --- |
| `ball` | Apply an ordered delivery. Live frames include the match. Replayed frames carry `replay: true`. |
| `sync` | Reconcile the checkpoint snapshot after replay. |
| `reset` | Discard the invalid checkpoint and request current state. |
| `commentary` and `innings-summary` | Update the matching delivery or innings. |
| `chat` and `leaderboard` | Display an approved message or refresh the ranking. |

## Testing

Run from the repository root. Use the local Redis server executable or Memurai on Windows. Set `QA_REDIS_BINARY` if the executable is outside PATH. The browser tests use Chrome and Playwright browsers. Install the latter by running `npx playwright install` inside `frontend/`.

```sh
npm --prefix backend run build
npm --prefix backend test
npm --prefix backend run test:deployment -- --backend-only
npm --prefix frontend run e2e
node --test tests/integration/origins.test.mjs tests/security/repository.test.mjs
node tests/e2e/development.mjs
npm --prefix backend run test:cluster
```

The browser suite builds a combined bundle and starts an isolated server on port 4181. Stop manual development servers before running the separate development smoke test on ports 5000, 5173 and 16397. For the complete two-node restart, scoring and match rollover test, run `node tests/cluster.mjs` inside `backend/`. Use `node --import tsx tests/season.mjs` there for the fixture transition and archived match browser test. Both expect a combined frontend build. The optional [k6 harness](tests/performance/load.js) accepts `BASE_URL`.

See [requirements](PROBLEM_STATEMENT.md), [coverage](PROBLEM_STATEMENT_AUDIT.md) and [verification results](QA_REPORT.md).

## Deployment

1. Deploy the persistent Node 24 service from the repository root. Build with `npm --prefix backend ci --include=dev --include=optional && npm --prefix backend run build` and start with `npm --prefix backend start`.
2. Verify `/api/health`, `/api/ready`, `/api/matches` and an increasing sequence before deploying the website.
3. On Vercel select root `frontend`, framework Vite, Node 24, install `npm ci --include=dev --include=optional`, build `npm run build` and output `dist`. Set `VITE_API_URL` to the deployed backend HTTPS origin and allow access to sibling shared files.

Follow [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for environment settings, Atlas access, Google login, Docker, the optional HTTP function and acceptance checks.
