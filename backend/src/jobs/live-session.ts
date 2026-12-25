import { env, log, Outbox } from '../config/db.ts'
import { enrich, type Publish } from '../services/ai/match.ts'
import { interval, tick } from '../services/cricket/match.ts'
import { wickets } from '../services/notifications/push.ts'

// A Vercel instance only runs the match clock while a live request is open.
// The transaction in tick checks nextAt and the match version across instances.
export function liveSession(publish: Publish) {
  let active = false
  let running = false
  let timer: NodeJS.Timeout | undefined
  let pending = 0

  async function deliver(seq?: number | { $lt: number }) {
    // A function can end during an AI call. Another session can reclaim the row.
    const leaseUntil = Date.now() + 30000
    const row = await Outbox.findOneAndUpdate(
      {
        matchId: 'demo',
        ...(seq === undefined ? {} : { seq }),
        $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: Date.now() } }],
      },
      { $set: { leaseUntil } },
      { sort: { seq: 1 }, returnDocument: 'after' },
    )
    if (!row) return
    const event = row.payload
    const { ball, match } = event
    await publish(event)
    if (ball.overEnd || ball.end) await publish({ type: 'leaderboard' })
    if (ball.wicket || match.result || match.startedAt === ball.at)
      void wickets(ball, undefined, match).catch(() => log.warn('Push unavailable'))
    await enrich(ball, match, publish, pending > 4).catch(() => enrich(ball, match, publish, true))
    await Outbox.deleteOne({ _id: row._id, leaseUntil })
  }

  function dispatch(seq?: number | { $lt: number }) {
    pending++
    void deliver(seq)
      .catch(() => log.warn('Live delivery pending retry'))
      .finally(() => pending--)
  }

  async function run() {
    timer = undefined
    if (!active || running) return
    running = true
    let delay = interval
    try {
      const event = await tick()
      if (event) {
        delay = Math.max(100, event.ball.at + interval - Date.now())
        // An expired commentary lease must not put the score one ball behind
        // indefinitely. Keep one lane for this ball and drain older work separately.
        dispatch(event.seq)
        if (pending < 4) dispatch({ $lt: event.seq })
      } else dispatch()
    } catch (error) {
      log.warn({ kind: error instanceof Error ? error.name : 'unknown' }, 'Live clock retrying')
    } finally {
      running = false
      if (active) timer = setTimeout(run, delay)
    }
  }
  return (clients: number) => {
    if (env.GATEWAY_ONLY === 'true') return
    active = clients > 0
    if (!active) {
      clearTimeout(timer)
      timer = undefined
    } else if (!timer && !running) void run()
  }
}
