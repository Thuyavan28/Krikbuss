import { Queue, Worker } from 'bullmq'
import { env, redis, Outbox, log } from '../config/db.ts'
import { enrich, type Publish } from '../services/ai/match.ts'
import type { Ball, Match } from '../../../shared/model.ts'
import { wickets } from '../services/notifications/push.ts'
export { wickets }
type Event = { ball: Ball; match: Match }
export function jobs(publish: Publish, onlyGateway: boolean) {
  const name = env.VITEST ? 'krik-test-jobs' : 'krik-commentary-v1'
  const connection = { url: env.REDIS_URL! }
  const queue = redis ? new Queue(name, { connection }) : null
  const worker =
    redis && !onlyGateway
      ? new Worker<Event>(
          name,
          async (job) => {
            const { ball, match } = job.data
            try {
              await enrich(ball, match, publish)
            } catch (e) {
              if (job.attemptsMade < 2) throw e
              await enrich(ball, match, publish, true)
            }
          },
          { connection, concurrency: 4 },
        )
      : null
  worker?.on('error', () => log.warn('Commentary worker unavailable'))
  // Without Redis keep the outbox row durable until the local job completes.
  // Never hold the live publication loop open while waiting for an AI response.
  const local = new Map<number, Promise<void>>()
  let busy = false
  async function drain() {
    if (busy) return
    busy = true
    try {
      for await (const item of Outbox.find()
        .sort({ seq: 1 })
        .limit(100)
        .lean<{ _id: unknown; payload: Event & { seq: number } }[]>()
        .cursor()) {
        const event = item.payload
        if (local.has(event.seq)) continue
        await publish(event)
        if (event.ball.overEnd || event.ball.end) await publish({ type: 'leaderboard' })
        if (event.ball.wicket || event.match.result || event.match.startedAt === event.ball.at)
          void wickets(event.ball, undefined, event.match).catch(() => log.warn('Push unavailable'))
        if (queue)
          await queue.add('delivery', event, {
            jobId: 'ball-' + event.seq,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1200 },
            removeOnComplete: 500,
            removeOnFail: 500,
          })
        else {
          const pending = enrich(event.ball, event.match, publish, local.size >= 4)
            .catch(() => enrich(event.ball, event.match, publish, true))
            .then(async () => {
              await Outbox.deleteOne({ _id: item._id })
            })
            .catch(() => {
              log.warn('Local commentary pending retry')
            })
            .finally(() => local.delete(event.seq))
          local.set(event.seq, pending)
          continue
        }
        await Outbox.deleteOne({ _id: item._id })
      }
    } catch {
      log.warn('Outbox pending retry')
    } finally {
      busy = false
    }
  }
  return {
    drain,
    counts: () => queue?.getJobCounts(),
    close: async () => {
      await Promise.all(local.values())
      await worker?.close()
      await queue?.close()
    },
  }
}
