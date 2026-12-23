import { matchAlert, wicketAlert } from '../../shared/alerts.ts'
import { Queue, Worker } from 'bullmq'
import * as webpush from 'web-push'
import { z } from 'zod'
import { env, redis, Outbox, Subscription, log } from './db.ts'
import { enrich, type Publish } from './ai.ts'
import type { Ball, Match } from '../../shared/model.ts'
export const subscription = z.object({
  matchAlerts: z.boolean().optional(),
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((s) => {
      const u = new URL(s)
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/.test(
          u.hostname,
        )
      )
    }),
  keys: z.object({ auth: z.string().regex(/^[\w-]{22}$/), p256dh: z.string().regex(/^[\w-]{87}$/) }),
})
export async function wickets(ball: Ball, send = webpush.sendNotification, match?: Match) {
  const update = match && matchAlert(match, ball)
  const wicket = !match || ball.wicket
  if (!update && !wicket) return
  for await (const s of Subscription.find({
    lastSeq: { $lt: ball.seq },
    ...(!wicket ? { matchAlerts: true } : {}),
  }).cursor()) {
    const notice = update && s.matchAlerts ? update : wicketAlert(ball)
    const claimed = await Subscription.updateOne(
      { _id: s._id, lastSeq: { $lt: ball.seq } },
      { $set: { lastSeq: ball.seq } },
    )
    if (!claimed.modifiedCount) continue
    try {
      await send(
        { endpoint: s.endpoint, keys: s.keys },
        JSON.stringify({
          seq: ball.seq,
          ...notice,
        }),
        { TTL: 90, timeout: 6000 },
      )
    } catch (err: any) {
      if ([404, 410].includes(err.statusCode)) await Subscription.deleteOne({ _id: s._id })
      else log.warn({ status: err.statusCode }, 'Push delivery failed')
    }
  }
}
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
          void wickets(event.ball, webpush.sendNotification, event.match).catch(() =>
            log.warn('Push unavailable'),
          )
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
