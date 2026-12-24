import { matchAlert, wicketAlert } from '../../../../shared/alerts.ts'
import * as webpush from 'web-push'
import { Subscription, log } from '../../config/db.ts'
import type { Ball, Match } from '../../../../shared/model.ts'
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
