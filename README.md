# Krikbuss

![Illustrated over 16. Mumbai go from 128 for 3 to 141 for 4 against Chennai, with a single, a dot, four, two, a wicket and six.](docs/over.svg)

**KRIKBUZZ LIVE** is a real-time cricket app for a simulated T20 series. Watch a chase, predict the next over, and reopen a finished match to see which deliveries changed the result.

[Quick start](#quick-start) · [Match centre](#match-centre) · [System design](#system-design) · [Source map](#source-map) · [API](#api) · [Testing](#testing) · [Deployment](#deployment)

| Series | Format | Match engine | Live updates |
| --- | --- | --- | --- |
| 6 fictional clubs and 66 players | 20 overs per side | 15 pairings per rotation | WebSocket with ordered replay |

[Frontend](frontend/) · [Backend](backend/) · [Shared match types](shared/) · [Browser tests](frontend/tests/) · [Backend tests](backend/tests/) · [Frontend settings](frontend/.env.example) · [Backend settings](backend/.env.example)

## Quick start

Use **Node.js 24**, npm and a browser. The frontend and backend have independent package manifests and lockfiles. Run the following commands from the repository root. Each `--prefix` selects the folder that owns the command. Local development can start without a cloud database, an AI key or a Firebase account.

```sh
git clone https://github.com/Thuyavan28/Krikbuss.git
cd Krikbuss
node --version
npm --prefix frontend ci
npm --prefix backend ci
npm --prefix backend run dev:full
```

Open [Home](http://localhost:4180/) or go straight to the [live scoreboard](http://localhost:4180/live). In Windows PowerShell, use `npm.cmd` if script execution is restricted.

1. **First boot.** With `MONGODB_URI` unset, the server starts a single-node MongoDB replica set on port `27187`. It may download MongoDB 8.2.6. Allow network access and free disk space for the first run.
2. **Confirm the server.** Open [the health endpoint](http://localhost:4180/api/health) and look for `{"status":"ok"}`. Then open [the snapshot](http://localhost:4180/api/matches/demo/snapshot) twice, a few seconds apart. A rising `match.seq` shows that scoring is running.
3. **Try a prediction.** Create a fan account with email and password. Open **Predict**, choose an available run range and wait for the over to finish. Check the points in **Leaderboard**.
4. **Stop locally.** Press `Ctrl+C` in the server terminal. The simulator advances even when nobody is watching. Development state and generated signing keys persist under `.local/`.

### Run the frontend and backend separately

After installing both packages, use one terminal per folder. Stop the combined `dev:full` process first. Both modes use the same API port and data directory.

| Terminal | Working directory | Command | Address |
| --- | --- | --- | --- |
| Backend | `backend/` | `npm run dev` | [API health](http://localhost:4180/api/health) |
| Frontend | `frontend/` | `npm run dev` | [Vite UI](http://localhost:5173/) |

Vite proxies `/api` and `/ws` to the backend on port 4180. For a different backend port, set `DEV_API_ORIGIN` in the frontend terminal before starting Vite. When configuring an explicit backend allowlist, include the exact browser origin in `FRONTEND_URL`.

### Test the built app

Stop the development process before reusing port `4180`. The built app includes the service worker for offline use.

```sh
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend run start:full
```

The backend build checks the server types. The frontend build creates `frontend/dist/`. The backend’s `start:full` command serves that build through Express. Backend TypeScript runs with `tsx`. Production mode enables additional configuration checks.

To replay the skippable cricket introduction, open [the intro preview](http://localhost:4180/?intro=1). The app respects the device’s reduced-motion setting.

## Match centre

| Where to go | What to try |
| --- | --- |
| [Home](http://localhost:4180/) | Open the current match, compare live and previous highlights, and inspect a player’s contribution. |
| [Matches](http://localhost:4180/matches) | Switch between Live, Upcoming and Completed. A live card shows both teams, scores and the toss or chase equation. |
| [Upcoming](http://localhost:4180/matches/upcoming) | Check the next three fixtures, set a reminder and review both squads. Score data becomes available after play starts. |
| [Completed](http://localhost:4180/matches/completed) | Open a result for the award, scorecard, squads, over breakdown and highlights. |
| [Live](http://localhost:4180/live) | Follow the striker, bowler, partnership, last deliveries, target and required rate. |
| [Analytics](http://localhost:4180/analytics) | Inspect recorded shot directions and pitch locations. Select a player for individual figures and history. |
| [Predict](http://localhost:4180/predictions) and [Leaderboard](http://localhost:4180/leaderboard) | Submit a pick before the first attempt of the next over and track points, accuracy and streaks. |
| [Fan Zone](http://localhost:4180/fans) | Read the conversation. A signed-in fan can post after moderation approves the message. |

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

Use this map to find the first file to open for a change. Paths are relative to the full application source root.

```text
Krikbuss/
├── backend/
│   ├── package.json       API, storage, WebSocket and worker dependencies
│   ├── package-lock.json  Locked backend dependencies
│   ├── api/index.mjs      Vercel HTTP function entry point
│   ├── vercel.json        Function build and HTTP routing
│   ├── scripts/           Bundle, configuration and deployment checks
│   ├── tests/             API, scoring, season and load checks
│   ├── vitest.config.ts   Backend test configuration
│   ├── .env.example       Server configuration template
│   ├── tsconfig.json      Backend type checks
│   └── src/
│       ├── env.ts         Backend environment loader
│       ├── runtime.ts     Persistent server, producer timer and shutdown
│       ├── http.ts        Express handler for Vercel
│       ├── routes.ts      REST routes, validation and allowed origins
│       ├── auth.ts        Accounts, sessions, Google identity and photos
│       ├── db.ts          Mongoose collections, indexes and local replica set
│       ├── engine.ts      Ball outcomes, strike rotation and innings rules
│       ├── match.ts       Fixture queue, transactions and pick settlement
│       ├── tracking.ts    Shot and pitch coordinates
│       ├── hub.ts         WebSocket replay, buffering and heartbeats
│       ├── jobs.ts        Outbox, background work and Web Push
│       ├── ai.ts          Match answers, moderation and commentary
│       └── gemini.ts      Model selection, key fallback and cooldowns
├── frontend/
│   ├── package.json       UI dependencies and developer commands
│   ├── package-lock.json  Locked frontend dependencies
│   ├── tests/             Browser and accessibility checks
│   ├── playwright.config.ts  Browser runner and test API startup
│   ├── .env.example       Browser configuration template
│   ├── tsconfig.json      Frontend type checks
│   ├── vite.config.ts     UI build, development proxy and offline assets
│   ├── vercel.ts          API proxy and browser route fallback
│   ├── dev.ts             Embedded Vite server for combined development
│   ├── public/            Static assets and browser resources
│   └── src/
│       ├── main.tsx       App shell, routes, header and bottom tabs
│       ├── live.ts        Client state, saved snapshots and socket recovery
│       ├── home.tsx       Home, featured match and highlights
│       ├── matches.tsx    Live, Upcoming, Completed and fixture screens
│       ├── match.tsx      Scoreboard, commentary and scorecard
│       ├── results.tsx    Completed match details
│       ├── players.tsx    Playing XI, role icons and player profiles
│       ├── charts.tsx     Match charts
│       ├── maps.tsx       Shot map and pitch map
│       ├── social.tsx     Fan interactions and prediction UI
│       ├── account.tsx    Registration, photos and account preferences
│       ├── sheets.tsx     Contextual dialogs and bottom sheets
│       └── intro.tsx      Cricket splash screen
├── shared/
│   ├── model.ts           Match types, pairings and scoring helpers
│   ├── roster.ts          Squads, badges and award calculations
│   └── alerts.ts          Start, wicket and result notifications
├── docs/                  Animated over for the project guide
├── Dockerfile             Multi-stage production image
└── docker-compose.yml     Redis, producer and optional gateway
```

## Configuration

For a fresh checkout, copy each example within its own folder if you need to customize the defaults. Preserve existing files.

| Local file | Template | Contents |
| --- | --- | --- |
| `frontend/.env` | [Frontend example](frontend/.env.example) | Public browser settings such as `VITE_BACKEND_ORIGIN`. Everything prefixed with `VITE_` can be visible to visitors. |
| `backend/.env` | [Backend example](backend/.env.example) | Database, Redis, authentication, Gemini, VAPID and server settings. Docker Compose reads this file. |

Restart the affected process after changing a setting. Keep both private files and `.local/` out of version control. If upgrading from the old layout, move the root server settings into `backend/.env` and put only public browser settings in `frontend/.env`.

<details>
<summary><strong>Runtime and storage</strong></summary>

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP and WebSocket listener. Defaults to `4180`. |
| `FRONTEND_URL` | Allowed browser origin. Include scheme and port. Development defaults to localhost and the loopback IP on the configured port. |
| `MONGODB_URI` | Database URL with a database name. Use a replica set for transactions. Leave unset for the development helper. |
| `REDIS_URL` | Enables cross-process events, shared limits and BullMQ. An empty value selects single-process local mode. |
| `SIMULATION_INTERVAL_MS` | Time between attempts. Default `2500` ms, bounded between `500` and `3000` ms. |
| `GATEWAY_ONLY` | Set `true` on extra gateways. The producer uses `false`. |
| `JWT_SECRET` and `JWT_EXPIRES_IN` | Signing secret of at least 32 characters and token lifetime. Default lifetime is `12h`. Use a long random secret in production. |
| `ADMIN_EMAIL` and `ADMIN_PASSWORD` | Optional bootstrap credentials for a new administrator. Existing fans retain their roles. Remove bootstrap credentials after provisioning. |

For a local Redis instance with Docker, run the following and set `REDIS_URL=redis://127.0.0.1:16381` in your private environment file.

```sh
docker run -d --name krikbuzz-redis -p 127.0.0.1:16381:6379 redis:7-alpine redis-server --appendonly yes --maxmemory-policy noeviction
```

</details>

<details>
<summary><strong>Google sign-in and profile photos</strong></summary>

Set `GOOGLE_CLIENT_ID` to a Google web client ID on the server. Add the exact local origin `http://localhost:4180` to the OAuth client’s authorized JavaScript origins. Use that same address in the browser. Configure `GOOGLE_ALLOWED_ORIGINS` for additional registered origins. The server also recognizes `VITE_GOOGLE_CLIENT_ID` as a fallback.

Email and password sign-in are available independently. The browser holds the bearer token in memory and uses a scoped HttpOnly cookie to restore a session. A photo upload accepts raw JPEG, PNG or WebP up to 5 MB. The Profile tab shows the signed-in fan’s image or email initial on mobile.

</details>

<details>
<summary><strong>Match AI and Fan Zone moderation</strong></summary>

Set `GEMINI_MODEL` and `GEMINI_API_KEY` on the server. Add `GEMINI_API_KEY_FALLBACK` for a second credential. Optionally use `GEMINI_MODERATION_MODEL` to separate Fan Zone classification from match requests. Keys on one provider project can share quota.

- Match AI answers questions about the recorded match. Try **Current score?** or a player’s name and runs. The scoring engine owns match outcomes.
- Commentary and summaries can fall back to recorded match facts when generation is unavailable.
- Chat allows up to 280 characters and five posting attempts per ten seconds. A rejection returns `422`. If a moderation decision is unavailable, `503` pauses publication and the draft remains editable. Recovery never sends the draft automatically.
- A continuously running simulator can produce substantial background traffic. Check usage limits before enabling provider calls. At the default interval there are about 34,560 delivery opportunities per day.

</details>

<details>
<summary><strong>Notifications without Firebase</strong></summary>

The bell collects toss updates, links to the playing XI, wickets and results. Upcoming matches have a local reminder toggle. For background delivery, use the built app on localhost or HTTPS, enable notifications in the app and grant browser permission.

The server signs standard Web Push messages using `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. Run `npm --prefix backend run keys` once to generate a deployment pair and keep the private key secret. Reuse the same pair across replicas and restarts. Local development generates keys under `.local/`.

No Firebase project or SDK is required. The browser selects the underlying push service. Device policies, expired subscriptions and connectivity affect delivery. Verify the full path with an enrolled device and the match tab closed.

</details>

## API

All examples below assume a running local server. Public reads work without signing in. Authenticated requests use an `Authorization: Bearer <token>` header. Send JSON except for binary photo uploads.

```sh
curl http://localhost:4180/api/health
curl http://localhost:4180/api/matches/demo/snapshot
curl http://localhost:4180/api/matches/demo/fixtures
curl http://localhost:4180/api/matches/demo/archive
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

Connect to `ws://localhost:4180/ws?matchId=demo&since=120` with the last sequence you have applied. Use `wss://` behind HTTPS. The socket is read-only. Submit chat and predictions over HTTP.

| Frame | Client action |
| --- | --- |
| `ball` | Apply an ordered delivery. Live frames include the match. Replayed frames carry `replay: true`. |
| `sync` | Reconcile the checkpoint snapshot after replay. |
| `reset` | Discard the invalid checkpoint and request current state. |
| `commentary` and `innings-summary` | Update the matching delivery or innings. |
| `chat` and `leaderboard` | Display an approved message or refresh the ranking. |

## Testing

Use a complete dependency installation. Browser tests serve the built app on `4181` using a disposable database. Install Google Chrome for tests that select its channel, alongside Playwright’s browsers.

```sh
npm --prefix backend test
npm --prefix frontend run build
cd frontend
npx playwright install
npm run e2e
cd ..
```

Run the following additional checks from the `backend/` directory.

| Check | Command | What to inspect |
| --- | --- | --- |
| One full match transition | `node --import tsx tests/season.mjs` | Result, next fixture, toss, squad and archive |
| Two-process replay | `node tests/cluster.mjs` | Ordered delivery across producer and gateway |
| 50 concurrent WebSockets | `node tests/cluster.mjs --latency` | Median, p95, p99, maximum and replay after reconnect |
| External load run | `k6 run tests/load.js` | Sequence gaps and delivery time against a running local server |

The cluster test starts its own Redis-compatible process. It looks for `redis-server` or, on Windows, `memurai`. Set `QA_REDIS_BINARY` to override the executable. Keep ports `4192`, `4193` and `16391` free. The k6 script defaults to `http://127.0.0.1:4180` and accepts `BASE_URL`. Run load tests only against an environment you control.

For a quick manual check, open two browser windows. Disconnect one after a ball, allow several deliveries in the other, and reconnect. Both should converge on the same score and sequence. Check that the archived score stays fixed when the next match starts.

## Deployment

### Vercel API and frontend

Follow the [Vercel deployment guide](backend/DEPLOYMENT.md) for both projects, secrets, origin settings and acceptance tests. Select **Other** with root `backend` for the API and **Vite** with root `frontend` for the web client. Enable access to `shared/` for both. Keep one persistent match server for WebSockets, scoring, BullMQ and notifications.

The web client proxies `/api` to `VITE_BACKEND_ORIGIN` and connects to `/ws` at `VITE_REALTIME_ORIGIN`. The following alternative uses a single persistent backend for both and leaves `VITE_REALTIME_ORIGIN` empty.

### Vercel frontend with a persistent match server

Select **`frontend` as the Vercel root directory**. Leave [access to files outside that directory](https://vercel.com/docs/builds/configure-a-build) enabled for the shared match types in `shared/`. Use the repository root for the Docker build. Keep the scoring timer, background worker and WebSocket hub on a running server even when no fans are connected.

1. **Prepare storage.** Create a MongoDB Atlas database user for this app. Allow the backend's outbound IP ranges in Atlas. Include a database name in the connection string. Create a Redis-compatible instance in the backend region with the `noeviction` policy for background jobs.
2. **Run the backend.** On [Render](https://render.com/docs/web-services), create a Web Service from this repository, branch `main`, with the Docker runtime and root `Dockerfile`. Use an always-on instance for uninterrupted scores. Select a health check path of `/api/health`. Let the platform assign `PORT`.
3. **Configure backend secrets.** Set `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `GEMINI_MODEL` and `GEMINI_API_KEY` in the backend service. Generate a fresh random JWT secret of at least 32 characters. Generate the VAPID pair with `npm --prefix backend run keys`. Set `GATEWAY_ONLY=false` on one producer. Set `FRONTEND_URL` to the planned frontend HTTPS origin and confirm it in step 5.
4. **Import on [Vercel](https://vercel.com/new).** Select this GitHub repository, branch `main`, root `frontend`, framework Vite and Node.js 24. Set `VITE_BACKEND_ORIGIN` to the actual backend URL, such as `https://your-service.onrender.com`. Use the origin only, with no path or credentials. Configure it before the first build. The [Vercel configuration](frontend/vercel.ts) runs `npm ci` in `frontend/`, runs `npm run build` and serves `dist` relative to `frontend/`. Redeploy after changing the variable.
5. **Match the origins.** Copy the assigned Vercel production origin into `FRONTEND_URL` on the backend, without a trailing slash. Restart the backend. For Google login, set `GOOGLE_CLIENT_ID` there and register the same frontend origin in the Google OAuth client. Use the stable production domain for testing.
6. **Verify.** Visit `/api/health` on the Vercel domain and expect JSON. Reload `/matches/upcoming` directly. On `/live`, confirm the browser connects to `wss://your-service.onrender.com/ws` and that the score advances. Sign in and reload to verify session restoration.

HTTP calls stay under the frontend’s `/api` path through a [Vercel rewrite](https://vercel.com/docs/routing/rewrites). The browser connects directly to the backend for [WebSockets](https://render.com/docs/websocket). Leave `VITE_BACKEND_ORIGIN` empty for the usual local or single-server deployment. Anything prefixed with `VITE_` is public.

### Single-server Docker deployment

The Dockerfile builds the frontend and runs the API, WebSocket hub and static files in one Node 24 container. Compose supplies Redis. Provide a transaction-capable MongoDB deployment separately.

1. Configure `MONGODB_URI`, `FRONTEND_URL`, `JWT_SECRET`, the three VAPID values, `GEMINI_MODEL` and at least one Gemini credential. Production also requires `REDIS_URL`, which Compose sets internally.
2. Start the producer and Redis. Put a TLS reverse proxy in front of the loopback binding and forward WebSocket upgrades on `/ws`.
3. Check `/api/health`, then confirm that `match.seq` advances. Verify sign-in, a settled prediction, moderation and a device notification.
4. For more connections, enable the scale profile. Keep **one producer** and set `GATEWAY_ONLY=true` on additional gateways. Share the database, Redis, signing keys and allowed origin.

```sh
docker compose up --build -d
docker compose ps
```

The optional command `docker compose --profile scale up --build -d` adds a gateway on host port `4181`. Stop the Playwright server before using that port.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| npm reports a missing `package.json` | Run npm inside `frontend/` or `backend/`, or use `npm --prefix frontend` or `npm --prefix backend` from the root. |
| MongoDB startup fails | Check free space on the project and temporary drives, the initial binary download and port `27187`. External MongoDB must support transactions. |
| The health check works but the score is frozen | Check the producer logs and `GATEWAY_ONLY`. A gateway can serve requests without scoring. |
| Google reports an origin mismatch | Compare the exact browser scheme, host and port against the OAuth client and server allowlist. |
| A pick returns `409` | Refresh the snapshot and select the next open over. The old over may have started or already has a pick. |
| Fan Zone returns `503` | Check model configuration, provider quota and cooldown. Use **Check again** before resubmitting the draft. |
| A saved score persists after reconnecting | Check the `/ws` upgrade, origin allowlist and the producer’s latest sequence. |
| Background alerts are missing | Confirm the subscription, permission, installed service worker, device settings and stable VAPID keys. |

[Back to quick start](#quick-start) · [System design](#system-design) · [Source map](#source-map)
