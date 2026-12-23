import {
  Fixture,
  Game,
  Delivery,
  Pick,
  Rank,
  Stats,
  Side,
  Cycle,
  Outbox,
  tx,
  env,
  canBatchCollections,
} from './db.ts'
import { initial, advance } from './engine.ts'
import {
  pairing,
  buckets,
  upcoming,
  type Bucket,
  type Match,
  type Ball,
  type User,
} from '../../shared/model.ts'
import { fail } from './auth.ts'
import type { ClientSession } from 'mongoose'
export const interval = Math.min(3000, Math.max(500, Number(env.SIMULATION_INTERVAL_MS) || 2500))
function fixture(cycleId: number) {
  return {
    matchId: 'demo',
    cycleId,
    clubs: pairing(cycleId),
    first: (cycleId - 1) % 2,
    format: 'T20',
    venue: [
      'Harbour Oval, Mumbai',
      'Marina Park, Chennai',
      'Riverbank Ground, Pune',
      'Bay Oval, Kochi',
    ][(cycleId - 1) % 4],
  }
}
async function enqueue(id: number, session?: ClientSession) {
  await Fixture.updateOne(
    { matchId: 'demo', cycleId: id },
    { $setOnInsert: fixture(id) },
    { upsert: true, session },
  )
}
export async function init() {
  await Game.updateOne(
    { id: 'demo' },
    { $setOnInsert: { state: { ...initial(), venue: fixture(1).venue }, version: 0, nextAt: 0 } },
    { upsert: true },
  )
  const now = await state()
  for (let n = 1; n <= 3; n++) await enqueue(now.cycleId + n)
  // Upgrade only future, previously unscheduled pairings. Keep saved results and live data intact.
  for (let n = 1; n <= 3; n++) {
    const cycleId = now.cycleId + n
    await Fixture.updateOne(
      { matchId: 'demo', cycleId, 'clubs.0': { $exists: false } },
      { $set: { clubs: pairing(cycleId) } },
    )
  }
  // Older cycles stored separate innings and player documents.
  for await (const c of Cycle.find({ final: { $exists: false } })) {
    const key = { matchId: 'demo', cycleId: c.cycleId }
    const [innings, stats, last] = await Promise.all([
      Side.find(key).sort({ innings: 1 }),
      Stats.find(key),
      Delivery.findOne(key).sort({ seq: -1 }),
    ])
    if (innings.length !== 2 || !last?.end || !c.result) continue
    const m = initial(last.seq, c.cycleId, [0, 1])
    m.toss = undefined
    m.sides = innings.map((x) => x.stats)
    m.innings = 2
    m.target = m.sides[0].runs + 1
    m.updatedAt = last.at
    m.result = c.result
    m.players = m.players.map((team) =>
      team.map((p) => stats.find((x) => x.name === p.name)?.stats ?? p),
    )
    await Cycle.updateOne(key, { $set: { final: m, at: c.at || last.at } })
  }
}
export const state = async (): Promise<Match> =>
  (await Game.findOne({ id: 'demo' }, { state: 1 }).lean<{ state: Match }>())!.state
export async function history(m: Match): Promise<Ball[]> {
  return Delivery.find({ cycleId: m.cycleId, seq: { $lte: m.seq } }, { _id: 0 })
    .sort({ seq: 1 })
    .lean<Ball[]>()
}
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
async function settle(b: Ball, session: ClientSession) {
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
export async function tick(force = false) {
  return tx(async (session) => {
    const g = await Game.findOne({ id: 'demo' })
      .session(session)
      .lean<{ state: Match; version: number; nextAt: number }>()
    if (!force && g!.nextAt > Date.now()) return
    let previous: Match = g!.state
    if (previous.result) {
      const id = previous.cycleId + 1
      if (!(await Fixture.exists({ matchId: 'demo', cycleId: id }).session(session))) {
        for (let k = 0; k < 3; k++) await enqueue(id + k, session)
      }
      const next = await Fixture.findOneAndDelete({ matchId: 'demo', cycleId: id }, { session })
      if (!next) throw Error('Missing scheduled fixture')
      previous = initial(
        previous.seq,
        next.cycleId,
        next.clubs?.length === 2 ? [next.clubs[0], next.clubs[1]] : pairing(next.cycleId),
      )
      previous.sides[0].team = next.first
      previous.venue = next.venue
      await enqueue(id + 3, session)
    }
    const { match: m, ball: b } = advance(previous)
    const base = { matchId: m.id, cycleId: m.cycleId },
      key = { ...base, innings: m.innings }
    const event = { type: 'ball', seq: b.seq, ball: b, match: m }
    const outbox = { ...key, seq: b.seq, payload: event }
    const filter = { id: m.id, version: g!.version }
    const update = { $set: { state: m, version: m.version, nextAt: b.at + interval } }
    const side = { filter: key, update: { $set: { stats: m.sides.at(-1) } }, upsert: true }
    const players = m.players
      .flat()
      .filter((p) => p.name === b.batter || p.name === b.bowler)
      .map((stats) => ({
        filter: { ...base, name: stats.name },
        update: { $set: { stats } },
        upsert: true,
      }))
    // Acquire the versioned write first so transaction retries see the original conflict label.
    const write = await Game.updateOne(filter, update, { session })
    if (!write.modifiedCount) throw Error('Stale match version')
    if (canBatchCollections) {
      await Game.db.bulkWrite(
        [
          { model: Delivery.modelName, name: 'insertOne', document: b },
          { model: Side.modelName, name: 'updateOne', ...side },
          ...players.map((op) => ({ model: Stats.modelName, name: 'updateOne' as const, ...op })),
          { model: Outbox.modelName, name: 'insertOne', document: outbox },
        ],
        { session, ordered: true },
      )
    } else {
      await Delivery.create([b], { session })
      await Side.updateOne(side.filter, side.update, { upsert: true, session })
      await Stats.bulkWrite(
        players.map((op) => ({ updateOne: op })),
        { session },
      )
      await Outbox.create([outbox], { session })
    }
    if (b.overEnd || b.end) await settle(b, session)
    if (m.result) {
      const standings = await Pick.aggregate([
        { $match: { ...base, status: 'settled' } },
        { $group: { _id: '$userId', name: { $first: '$name' }, points: { $sum: '$points' } } },
        { $sort: { points: -1, _id: 1 } },
      ]).session(session)
      await Cycle.create([{ ...base, result: m.result, at: b.at, final: m, standings }], { session })
    }
    return event
  })
}
