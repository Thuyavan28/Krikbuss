# Krikbuzz Live problem statement

This is the repository's summary of the supplied Krikbuzz Live requirements. The primary user experience is following one continuously simulated T20 match, predicting the next over and discussing the game with other fans. The permanent public match ID is `demo`. Each new fixture starts a new cycle with a fresh scorecard and preserves the sequence across matches.

## Required behavior

| ID | Acceptance criteria | Core points |
| --- | --- | ---: |
| M1 | Support fan registration, sign-in and protected actions. Validate JWTs and enforce fan and administrator roles on the server. Preserve Google sign-in, account preferences and profile photos. | 10 |
| M2 | Simulate continuously with no connected fans. Persist sequenced legal and illegal deliveries, strike, wickets, overs, innings, targets, results, player figures and archives. Recover after restart. | 12 |
| M3 | Broadcast native WebSocket events to 50 connected clients within one second. Resume from the last applied sequence, replay in order, prevent duplicates and converge on the authoritative snapshot. | 20 |
| M4 | Accept one points-only pick per fan for the next eligible over. Lock entries on time, settle exact and adjacent picks, preserve history and refresh the live leaderboard. | 15 |
| M5 | Persist and broadcast approved fan messages. Enforce five messages per ten seconds, reject abuse with HTTP 422 and prevent unchecked messages from reaching other fans. | 10 |
| M6 | Generate asynchronous ball commentary and grounded answers from match data. Preserve provider attribution, bounded fallbacks and refusal when facts are missing. | 18 |
| M7 | Preserve the responsive, accessible interface, keyboard navigation, reduced motion, splash screen, live and archived views, loading, empty, offline and error states. | 15 |

## Graded and bonus functionality

- **G1** uses Redis Pub/Sub to keep two WebSocket servers synchronized across reconnects and controlled producer replacement.
- **G2** produces three verified highlights per innings using recorded facts and clearly identifies fallback content.
- Bonus features include Web Push for wickets and match events, an offline PWA scorecard, and voice input with a text fallback.

The [API contract](README.md#api), [audit](PROBLEM_STATEMENT_AUDIT.md) and [test report](QA_REPORT.md) cover the implementation and current verification limits. The rubric weights describe the requirements. They do not represent an awarded score.
