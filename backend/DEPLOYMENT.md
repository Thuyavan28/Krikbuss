# Deploy Krikbuzz Live

Use two Vercel projects from the same Git branch and one continuously running Node 24 service. Reserve stable production domains first. The examples use `https://app.example.com` for the website, `https://api.example.com` for the API and `https://live.example.com` for the match server. Replace all three.

## 1. Configure Vercel

Import the repository twice on branch `main`. In **Settings → Build and Deployment** select the following values. Keep **Include files outside the root directory in the Build Step** enabled for both projects so they can read `../shared`. Remove old command and output overrides. The committed files supply those settings.

| Setting | API project | Website project |
| --- | --- | --- |
| Root Directory | `backend` | `frontend` |
| Framework Preset | Other | Vite |
| Node.js | `24.x` | `24.x` |
| Install | `npm ci --include=dev --include=optional` | `npm ci --include=dev --include=optional` |
| Build | `npm run build` | `npm run build` |
| Output Directory | `public` | `dist` |
| Configuration | [vercel.json](vercel.json) | [vercel.ts](../frontend/vercel.ts) |
| Function | `api/index.mjs`, 60 seconds | None |

Each directory owns its npm manifest, lockfile and TypeScript configuration. The repository root has no npm install step. Keep development and optional dependencies enabled for the build. Clear custom npm settings that disable install scripts or omit optional packages. Build on Vercel from Git so native packages match Linux. A Windows prebuilt upload can contain incompatible native binaries.

The API build type-checks the application and tests using TypeScript 7.1.2 and Node 24 declarations. It bundles the HTTP handler with the shared TypeScript modules as `dist/http.mjs`. The function imports that file privately. Only `public/` supplies static files. Do not set an Express preset, a start command, a root rewrite, or a second API entry point.

See [Vercel build settings](https://vercel.com/docs/builds/configure-a-build) and [supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## 2. Set production variables

Configure these in the **API project and the persistent match service**. Start with [the backend template](.env.example). Keep the same database, Redis instance, signing keys, models, interval and origins on both. Use separate storage and keys for any preview environment.

| Name | Value |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas or a replica set with transaction support and an explicit database name in the URI. Grant the app access to that database and permit outbound connections from both services in the Atlas network settings. |
| `REDIS_URL` | Redis TCP connection URI. Use `rediss://` for Upstash TLS. Use a Redis service supporting Pub/Sub and BullMQ, with eviction disabled. |
| `FRONTEND_URL` | `https://app.example.com`. Multiple exact HTTPS origins may be comma-separated. Omit trailing slashes and paths. |
| `JWT_SECRET` | A freshly generated private random value of at least 32 characters, identical on both services. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Run `npm --prefix backend run keys` once in a private terminal. Reuse that pair and set a contact such as `mailto:ops@example.com`. |
| `GEMINI_MODEL`, `GEMINI_API_KEY` | A model enabled for content generation and a valid key. Supply `GEMINI_API_KEY_FALLBACK` for failover. Set `GEMINI_MODERATION_MODEL` to select a dedicated moderation model. |
| `GOOGLE_CLIENT_ID` | Web client ID for Google login. Add the exact **website** origin to [Authorized JavaScript origins](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). `GOOGLE_ALLOWED_ORIGINS` defaults to `FRONTEND_URL`. |
| `SIMULATION_INTERVAL_MS`, `JWT_EXPIRES_IN` | Optional. Defaults are `2500` and `12h`. |

On the **website project** set only these public build variables. Use origins without credentials, paths or trailing slashes. The browser obtains the Google client ID from `/api/auth/google/config`.

| Name | Example |
| --- | --- |
| `VITE_BACKEND_ORIGIN` | `https://api.example.com` |
| `VITE_REALTIME_ORIGIN` | `https://live.example.com` |

Keep private values out of `VITE_*`, Git, screenshots and build logs. Rotate any previously shared credentials. Redeploy after changes.

## 3. Start the persistent service

Use one always-on web service with WebSocket upgrades enabled. Build the [Dockerfile](../Dockerfile) from the repository root, or use Node 24 from the repository with the commands below.

```sh
npm --prefix backend ci --include=dev --include=optional
npm --prefix backend run build
npm --prefix backend start
```

Set `NODE_ENV=production`, `GATEWAY_ONLY=false` and the server variables above. Let the host supply `PORT`. Optional `ADMIN_EMAIL` and `ADMIN_PASSWORD` belong on this service for account seeding. Use `/api/ready` for storage readiness. Start the producer first, then redeploy the API and website, clearing stale build caches on the first attempt.

The producer advances matches without viewers, drains pending events, handles BullMQ commentary and Web Push, and serves the `/ws` hub. Only additional gateways should set `GATEWAY_ONLY=true`. Vercel closes [WebSocket connections at the function duration limit](https://vercel.com/docs/functions/websockets). The HTTP function starts no listening socket, simulation timer or background worker. A Vercel-only setup leaves scores stationary.

## 4. Verify routing and behavior

The website forwards `/api/matches/demo/admin` to the producer for live metrics and `/api/me/photo` there for the application's full 5 MiB upload allowance. This avoids the [default function body limit](https://vercel.com/docs/functions/limitations). Other `/api/*` requests retain their paths on the Vercel API. Static files take priority over the final SPA rewrite to `/index.html`. The browser connects directly to `wss://live.example.com/ws`.

1. Check `/api/health` and `/api/ready` on all three domains. Expect HTTP 200 with status `ok` and `ready` respectively. Check that production deployment protection permits the frontend proxy to reach the API.
2. Request `/api/matches/demo/snapshot` twice several seconds apart. Expect a higher `match.seq`. An unknown API path must return JSON with HTTP 404.
3. Reload `/matches/upcoming` directly. Open a live match and confirm the WebSocket connects, receives deliveries and replays missed events after reconnecting.
4. Check Google login on the registered domain, session restoration after reload, a photo upload, an authenticated prediction, moderation, a notification and the admin metrics.

## Local checks

Run from the repository root on Node 24. The deployment test launches a disposable MongoDB replica set and Redis. Have `redis-server` or Windows Memurai on PATH, or set `QA_REDIS_BINARY`. The initial MongoDB binary download needs network access.

```sh
npm --prefix backend ci --include=dev --include=optional
npm --prefix backend run build
npm --prefix backend test
npm --prefix backend run test:deployment
npm --prefix frontend ci --include=dev --include=optional
npm --prefix frontend run build
```

Use `npm --prefix backend run check:env` with a private `backend/.env` or supplied process variables. Add `-- --online` to check Redis PING, MongoDB topology and Gemini model metadata for configured credentials. This check reports setting names and results only. Google consent and authorized origins require a real browser session.

After a local `vercel build --prod` in the linked API project, run `npm run test:deployment -- --artifact` from `backend/` to inspect the compiled routes, Node runtime, native dependencies and packaged Express handler. Keep the generated `.vercel/` folder private.
