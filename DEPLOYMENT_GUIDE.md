# Krikbuzz Live deployment guide

Deploy one persistent Node.js service first. Verify the match, then connect the Vite website. The optional Vercel API project is useful if you want separate HTTP scaling. Use one producer in either setup.

## 1. Test the checkout

Use Node 24 and npm. Run these commands at the repository root. Each package has its own lockfile and imports the sibling `shared/` directory.

```sh
npm --prefix backend ci --include=dev --include=optional
npm --prefix frontend ci --include=dev --include=optional
npm --prefix backend run build
npm --prefix frontend run build:combined
```

Create private `backend/.env` and `frontend/.env` from their examples only if they don't already exist. In development, shell variables take priority over `backend/.env.local`, then `backend/.env`. A blank local `MONGODB_URI` selects the development replica set in `.local/mongo`. A blank local `REDIS_URL` uses in-process events. To test an Atlas **development** database, set its URI in the shell or remove the blank override from `backend/.env.local`. Use a dedicated Redis instance for development so chat, jobs and matches stay separate from production.

Run `npm --prefix backend run dev` in one terminal and `npm --prefix frontend run dev` in another. Visit [the API](http://localhost:5000/api/health) and [the website](http://localhost:5173). The default match is `demo`. Vite proxies HTTP and the browser uses the backend's native WebSocket feed.

## 2. Prepare production services

Set the following values in the persistent service's secret manager. Use the same server values for an optional Vercel API project. Never upload local environment files or include private settings in Vite variables.

| Server setting | Value |
| --- | --- |
| `NODE_ENV` | `production` on the persistent host. Vercel sets its own runtime mode. |
| `PORT` | Let the host supply this. Development defaults to 5000. |
| `MONGODB_URI` | Atlas driver URI with an explicit database name such as `krikbuzz`. Use the same database to retain existing accounts and scores. |
| `REDIS_URL` | Redis TCP URI. Use `rediss://` for Upstash TLS. Enable Pub/Sub and BullMQ support and disable eviction. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | At least 32 random characters. The default lifetime is `7d`. Reuse the same private secret across services. |
| `GEMINI_MODEL`, `GEMINI_API_KEY` | Use a model with content generation enabled. Configure `GEMINI_API_KEY_FALLBACK` for failover and `GEMINI_MODERATION_MODEL` for a dedicated moderation model. |
| `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Set a contact URL or mailto URI. Generate a pair once with `npm --prefix backend run keys` and reuse it for every replica. |
| `GOOGLE_CLIENT_ID` | Optional Google Web client ID. The API validates the ID token audience. |
| `GATEWAY_ONLY` | Leave unset on the single producer. Use `true` only on extra gateways. |
| `SIMULATION_INTERVAL_MS` | Optional, defaults to 2500. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional credentials for initial admin creation on the persistent service. |
| `CORS_ALLOWED_ORIGINS`, `GOOGLE_ALLOWED_ORIGINS` | Optional comma-separated HTTPS origins. Omit both for the initial deployment. See browser access below. |

Create secrets privately. Rotate previously disclosed passwords, Redis tokens and Gemini API keys. A connection string must contain a URL-encoded password. The Atlas user needs read/write access and permission to create indexes in the application database. Use a transaction-capable cluster. Prefer private networking or allowlisted static outbound addresses for each host. If dynamic outbound IPs require a broad Atlas rule such as `0.0.0.0/0`, use TLS, least privilege and strong unique credentials. The app never changes the [Atlas access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/).

Run `npm --prefix backend run check:env -- --online` to validate the production variables from the shell or `backend/.env`. This check ignores development overrides, reads MongoDB topology, pings Redis and queries Gemini model metadata. It never generates content. Run it from the target network when diagnosing Atlas. Check [Atlas connectivity](https://www.mongodb.com/docs/atlas/troubleshoot-connection/) before changing credentials after a TLS error.

## 3. Deploy the backend first

Connect the GitHub repository to a persistent web service such as [Render](https://render.com/docs/web-services). Use the repository root, branch `main`, Node 24, an always-on instance, HTTPS and WebSocket upgrades. Configure the variables above before starting.

**Build command**

```sh
npm --prefix backend ci --include=dev --include=optional && npm --prefix backend run build
```

**Start command**

```sh
npm --prefix backend start
```

Use `/api/ready` for readiness. Replace the sample host below with the public service hostname.

```sh
curl -fsS https://live.example.org/api/health
curl -fsS https://live.example.org/api/ready
curl -fsS https://live.example.org/api/matches
curl -fsS https://live.example.org/api/matches/demo/snapshot
```

Expect HTTP 200, status `ok`, status `ready`, one match with ID `demo` and a snapshot. Repeat the snapshot a few seconds later. Its sequence should increase without any viewers. The persistent service owns `/ws`, the simulation timer, the outbox, BullMQ workers, commentary and Web Push. Keep it running even when using an HTTP function.

For a combined Docker host, build the root Dockerfile with the full repository context. It explicitly sets `VITE_API_URL=/` for a single host. `docker compose up --build -d` serves the app at port 4180 and starts Redis. Supply the private backend settings and Atlas separately. Forward WebSocket upgrades through the TLS proxy.

## 4. Deploy the frontend

Import the repository into [Vercel](https://vercel.com/new). Choose branch `main`, root `frontend`, Vite and Node 24. Enable **Include files outside the root directory in the Build Step** for shared TypeScript modules. Use the committed [frontend configuration](frontend/vercel.ts). Clear obsolete dashboard command overrides.

| Setting | Value |
| --- | --- |
| Install | `npm ci --include=dev --include=optional` |
| Build | `npm run build` |
| Output | `dist` |
| `VITE_API_URL` | The actual backend HTTPS origin, e.g. `https://live.example.org` |
| `VITE_GOOGLE_CLIENT_ID` | Optional public Google client ID matching the API |

Set the public origin once for each environment. Do not append `/api` or `/ws`. The frontend derives `wss://live.example.org/ws` and includes the match ID and last applied sequence. Changing a build setting requires a new build. There is no repository-owned host mapping for automatically discovering a new service URL.

Register the exact frontend origin in [Google Authorized JavaScript origins](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Local testing can use `http://localhost:5173`. Keep OAuth client secrets out of the browser. Check sign-in, reload for session restoration, photo upload, predictions, moderation and a device notification. Reload `/matches/upcoming` as a deep link and check replay after reconnecting.

### Browser access

HTTP requests use the same-origin `/api` reverse proxy so the HttpOnly session cookie stays first-party. The client sends JWT Bearer headers for protected actions. Cross-origin HTTP access defaults to local development ports in development and an empty allowlist in production. Direct CORS requires an explicit allowlist and does not allow cookie credentials. Authorization, role checks, input validation and rate limits also run on the server.

The browser connects directly to the public, read-only WebSocket feed. No user session is required or used on this feed. In production, HTTPS browser origins can read the public feed unless you set `CORS_ALLOWED_ORIGINS` to restrict them. Non-browser clients without an Origin can read it. Incoming application messages close the socket. Restrict browser origins when your domain is known. For Google sign-in, the optional Google allowlist restricts button display separately.

## Optional Vercel HTTP API

Use root `backend`, framework **Other**, Node 24, access to files outside root and the same install and build commands as the website. Output is `public`. The committed [configuration](backend/vercel.json) emits a single HTTP function from `api/index.mjs`. No start command is needed. Deploy from source to install Linux native modules. See [Vercel build settings](https://vercel.com/docs/builds/configure-a-build).

Set the website's `VITE_API_URL` to the HTTP API origin and `VITE_REALTIME_ORIGIN` to the persistent service HTTPS origin **only in this split deployment**. Admin metrics and raw photo uploads go through the website proxy to that service. Other HTTP calls go to the function. Verify both servers share credentials, Redis and Atlas. The function has no continuous simulator. [Vercel WebSocket connections](https://vercel.com/docs/functions/websockets) also have a duration limit.

If an old deployment still requires a frontend URL at startup, check the deployed commit and redeploy the current backend with the build cache cleared. Never put private settings in the frontend to work around a failed backend.
