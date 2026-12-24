# Krikbuzz Live verification report

## Restructuring checks

Verified locally using Node 24.12, npm 11.17, TypeScript 7.1.2 and two independent package installations. The production builds used the local Vercel CLI with temporary project metadata and example origins. No live deployment or provider configuration change was part of this run.

| Check | Result |
| --- | --- |
| TypeScript, Vite and backend bundle | Passed. Both Vercel builds completed from a staged checkout without local environment files. The backend emitted a single Node 24 function. |
| Backend tests | 35 passed in 8 suites. Includes authentication, permissions, cricket scoring, moderation, predictions, transactions, outbox, replay and archived state. |
| Browser tests | 26 passed, including Chrome, Chromium, Firefox and WebKit checks. Axe reported no violations on the 12 sampled views and states. |
| Backend without website | The packaged function served health, readiness, match list and six concurrent snapshot requests. Session restoration, uploads, authorization, separate login rate limits and no automatic score production passed. |
| Separate development servers | Express on 5000 and Vite on 5173 served the API proxy, match list, three fixtures, a live match and native WebSocket updates. The reconnect check verified ordered replay before sync. |
| Redis fan-out | Two processes, 25 clients each. All 1,200 receipts across 24 deliveries were ordered. Median 37 ms, p95 50 ms, p99 94 ms, maximum 98 ms. All 50 clients resumed across the two instances. This measures local latency. |
| Match rollover | The seeded browser test verified transition from a scheduled fixture to a live scorecard, results, toss and playing XI alerts, archived squads, player details and over navigation. |
| Full two-server run | The producer restarted and resumed from sequence 14. The full cycle persisted consecutive sequences 1 through 231, settled one pick, rendered both innings summaries and showed the archived scores and winner. |
| Routing | A browser test against the Vercel static output with locally handled example hosts verified a deep link, the generated API routes and the derived secure socket URL. |
| Repository checks | Origin parsing, paired HTTP and WS protocols, private-file exclusions, static asset references, import resolution and circular dependency checks passed. |

## External services

- **Atlas authentication failed.** After an initial connection error, all three hosts completed TLS and the cluster rejected the configured database login. The online configuration check reproduced the rejection. Update the database user password and private URI before production. The automated database tests used disposable MongoDB replica sets. No Atlas settings were changed.
- **Redis** returned PONG from the configured service. Two-node tests used an isolated Redis-compatible process.
- **Gemini** model metadata checks passed for both configured credentials and both model roles. Deterministic tests exercised moderation, grounded responses and fallback behavior. Sustained generation quota and live moderation availability remain unverified.
- **Google** client ID and the sign-in configuration endpoint were checked. The script retry test uses a simulated provider. Complete real consent on the registered website domain after deployment.
- **Mobile and accessibility** checks use browser emulation. Physical-device push, microphone input and human screen-reader testing still require separate validation.

## Reproduction

Follow [Testing](README.md#testing) for the commands and prerequisites. The full cluster harness checks producer loss, account persistence, one-time prediction settlement, match rollover and archive summaries. It uses local storage and provider-independent factual commentary. See [deployment steps](DEPLOYMENT_GUIDE.md) before making public availability claims.

Private credentials, browser traces and environment files are excluded from source control. Rotate any database passwords, Redis credentials or Gemini keys previously shared in screenshots or chat before production.
