# Krikbuzz Live requirements audit

The [problem statement](PROBLEM_STATEMENT.md) summarizes the supplied requirements. This audit maps them to the reorganized source and checks. It does not assign an evaluator score. See the [QA report](QA_REPORT.md) for measured results and outstanding external checks.

## Core behavior

Backend paths below are relative to [backend/src](backend/src). Unit and integration suites live in [backend/tests](backend/tests). Browser specifications live in [frontend/tests](frontend/tests).

| Requirement | Implementation | Evidence and scope |
| --- | --- | --- |
| M1 Authentication and roles | `controllers/account.ts`, `middleware/access.ts`, `services/auth/session.ts`, `config/google.ts` | API and deployment tests cover protected writes, account creation, session restoration, permissions and photo upload. Browser tests cover Google script recovery. Real Google consent remains a deployment check. |
| M2 Simulation | `simulator/engine.ts`, `services/cricket/match.ts`, `repositories/matches.ts` | Engine and season tests cover delivery rules, innings and fixture transitions. The cluster test checked scoring with zero viewers, persisted state, restart and rollover of `demo`. |
| M3 Native WebSockets | `websocket/hub.ts`, [client service](frontend/src/services/websocket.service.ts) | Replay and browser tests cover offline reload, sequence handling and synchronization. The 50-client test checked ordering, duplicate prevention, delivery latency and cross-instance resumption. |
| M4 Predictions | `services/predictions/picks.ts`, `services/leaderboard/standings.ts` | One of four simultaneous picks was accepted. One settlement survived restart. Both servers agreed on rankings and the browser observed a live ranking update. |
| M5 Fan chat | `services/chat/moderation.ts`, [chat UI](frontend/src/features/chat/Chat.tsx) | Contract tests exercise rate limits, filtering and provider behavior. The two-server test confirmed rejection of abuse and no distribution or storage of unchecked messages when moderation is unavailable. Live provider acceptance remains unverified. |
| M6 Commentary and Ask | `jobs/commentary.ts`, `services/ai/match.ts`, [Ask](frontend/src/features/assistant/Ask.tsx) | Gemini and outbox tests exercise provider responses, grounding and retry behavior. The full match ran with attributed factual fallback. Online checks looked up model metadata only. |
| M7 Interface | [Pages](frontend/src/pages), [components](frontend/src/components), [features](frontend/src/features) | Playwright checked responsive states, sheet and tab navigation, archived scores, user flows and keyboard behavior. Automated accessibility checks cover sampled states only. |

## Scaling, summaries and bonus features

| Requirement | Verification |
| --- | --- |
| G1 Redis broadcasting | [Two-server harness](backend/tests/cluster.mjs) verified both subscriptions, event parity, reconnect and recovery after operator restart. The gateway remained read-only during producer loss. Automatic producer election is outside this design. |
| G2 Innings summaries | Both three-line summaries rendered from the archive. The full match checked the provider-independent fallback. Live model quality needs a separate evaluation. |
| Web Push | [Push service](backend/src/services/notifications/push.ts) and [notification UI](frontend/src/features/notifications/Notifications.tsx) remain in place. Match events and permission flows were exercised. Delivery to a physical device with the app closed remains unverified. |
| Offline scorecard | [Service worker](frontend/public/sw.js) and browser checks cover installation, offline reload and ordered catch-up after reconnection. |
| Voice input | The Ask interface retains speech input and a text fallback. Physical microphone recognition was not tested. |

## Release checks

- The [development smoke test](tests/e2e/development.mjs) and [socket check](tests/websocket/resume.mjs) exercise the independent servers. The [deployment test](backend/scripts/test-deployment.mjs) verifies the HTTP-only function without a producer.
- The [origin tests](tests/integration/origins.test.mjs) and [repository tests](tests/security/repository.test.mjs) check URL derivation, environment exclusions, browser assets and the source import graph.
- The local replica set passed. **Production Atlas authentication failed.** Correct the private database credential and repeat the [backend acceptance checks](DEPLOYMENT_GUIDE.md) before relying on a deployment. No live account settings were modified.
