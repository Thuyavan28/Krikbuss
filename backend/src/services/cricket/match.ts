import {
  Fixture,
  Game,
  Delivery,
  Pick,
  Stats,
  Side,
  Cycle,
  Outbox,
  tx,
  env,
  canBatchCollections,
} from '../../config/db.ts'
import { initial, advance } from '../../simulator/engine.ts'
import { pairing, type Match } from '../../../../shared/model.ts'
import type { ClientSession } from 'mongoose'
import { state } from '../../repositories/matches.ts'
export { state, history } from '../../repositories/matches.ts'
import { settle } from '../predictions/picks.ts'
export { predict, points } from '../predictions/picks.ts'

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
