import { Game, Pick, Rank, tx } from '../../config/db.ts'
import {
  buckets,
  upcoming,
  type Bucket,
  type User,
  type Match,
  type Ball,
} from '../../../../shared/model.ts'
import type { ClientSession } from 'mongoose'
import { fail } from '../../utils/errors.ts'
export const points = (bucket: Bucket, runs: number) =>
  [10, 3, 0][Math.abs(buckets.indexOf(bucket) - (runs < 6 ? 0 : runs < 11 ? 1 : 2))]
export async function predict(
  user: User,
  input: { over: number; innings: number; bucket: Bucket; cycleId?: number },
) {
  return tx(async (session) => {
    // Contend on the same match document as the producer even on an illegal first ball.
    const g = await Game.findOneAndUpdate({ id: 'demo' }, { $inc: { guard: 1 } }, { session })
    const m: Match = g!.state
    if (
      input.innings !== m.innings ||
      input.over !== upcoming(m) ||
      (input.cycleId && input.cycleId !== m.cycleId)
    )
      fail(409, 'Prediction locked. Choose the next available over.')
    const [p] = await Pick.create(
      [
        {
          ...input,
          cycleId: m.cycleId,
          userId: user.id,
          name: user.name,
          matchId: m.id,
          status: 'pending',
        },
      ],
      { session },
    )
    return p
  })
}
export async function settle(b: Ball, session: ClientSession) {
  const key = { matchId: b.matchId, cycleId: b.cycleId, innings: b.innings, status: 'pending' }
  if (b.overEnd) {
    const picks = await Pick.find({ ...key, over: b.over }).session(session)
    if (picks.length) {
      await Rank.bulkWrite(
        picks.map((p) => {
          const n = points(p.bucket, b.overRuns),
            hit = n === 10
          return {
            updateOne: {
              filter: { matchId: b.matchId, userId: p.userId },
              update: {
                $set: { name: p.name, ...(hit ? {} : { streak: 0 }) },
                $inc: { points: n, count: 1, exact: +hit, ...(hit ? { streak: 1 } : {}) },
              },
              upsert: true,
            },
          }
        }),
        { session },
      )
      await Pick.bulkWrite(
        picks.map((p) => ({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: { status: 'settled', runs: b.overRuns, points: points(p.bucket, b.overRuns) },
            },
          },
        })),
        { session },
      )
    }
  }
  if (b.end) await Pick.updateMany(key, { $set: { status: 'void' } }, { session })
}
