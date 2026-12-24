import { Fixture, Stats } from '../config/db.ts'
import { awards, profiles } from '../../../shared/roster.ts'
import express from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { redis, Chat, Cycle, Delivery, Pick, Summary } from '../config/db.ts'
import { limit, admin, requireFan } from '../middleware/access.ts'
import { fail } from '../utils/errors.ts'
import { standings } from '../services/leaderboard/standings.ts'
import { state, tick, predict, history, interval } from '../services/cricket/match.ts'
import { buckets } from '../../../shared/model.ts'
import { moderate, moderation, answer, type Publish } from '../services/ai/match.ts'

export function matchRoutes(publish: Publish, metrics: () => Promise<object>) {
  const r = express.Router()
  r.get('/snapshot', async (_, res) => {
    const match = await state()
    res.json({ match, balls: await history(match) })
  })
  r.get('/players/:id', async (req, res) => {
    const p = Object.values(profiles).find((x) => x.playerId === req.params.id)
    if (!p) return fail(404, 'Unknown player')
    const now = await state()
    res.json(
      await Stats.find(
        { matchId: 'demo', name: p.name, cycleId: { $lt: now.cycleId } },
        { _id: 0, stats: 1, cycleId: 1 },
      )
        .sort({ cycleId: -1 })
        .limit(8)
        .lean(),
    )
  })
  r.get('/fixtures', async (_, res) => {
    const now = await state()
    res.json(
      await Fixture.find({ matchId: 'demo', cycleId: { $gt: now.cycleId } }, { _id: 0 })
        .sort({ cycleId: 1 })
        .limit(3)
        .lean(),
    )
  })
  r.get('/archive', async (req, res) => {
    const filter = { matchId: 'demo', final: { $exists: true } }
    const before = z.coerce.number().int().positive().optional().parse(req.query.before)
    const cycles = await Cycle.find(
      { ...filter, ...(before ? { cycleId: { $lt: before } } : {}) },
      { standings: 0 },
    )
      .sort({ cycleId: -1 })
      .limit(12)
    res.json({
      total: await Cycle.countDocuments(filter),
      items: cycles.map((c) => ({
        cycleId: c.cycleId,
        result: c.result,
        at: c.at,
        sides: c.final.sides,
        clubs: c.final.clubs,
        venue: c.final.venue,
        star: awards(c.final).player.name,
      })),
    })
  })
  r.get('/archive/:id', async (req, res) => {
    const cycleId = z.coerce.number().int().positive().parse(req.params.id)
    const c = await Cycle.findOne({ matchId: 'demo', cycleId, final: { $exists: true } })
    if (!c) return fail(404, 'Archived match unavailable.')
    res.json({
      match: c.final,
      balls: await history(c.final),
      standings: c.standings,
      summaries: await Summary.find({ matchId: 'demo', cycleId }).sort({ innings: 1 }),
    })
  })
  r.get('/results', async (_, res) => {
    const last = await Cycle.findOne({ final: { $exists: true } }).sort({ cycleId: -1 })
    if (!last) return res.json(null)
    const match = last.final
    res.json({
      match,
      balls: await history(match),
      standings: last.standings,
      summaries: await Summary.find({ cycleId: match.cycleId }).sort({ innings: 1 }),
    })
  })
  r.get('/balls', async (req, res) => {
    const since = z.coerce
      .number()
      .int()
      .min(0)
      .parse(req.query.since ?? 0)
    res.json({
      balls: await Delivery.find({ matchId: 'demo', seq: { $gt: since } }, { _id: 0 })
        .sort({ seq: 1 })
        .lean(),
    })
  })
  r.get('/summaries', async (_, res) => res.json(await Summary.find().sort({ seq: -1 }).limit(2)))
  r.post('/predictions', requireFan, async (req, res) => {
    const input = z
      .object({
        innings: z.number().int().min(1).max(2),
        over: z.number().int().min(1).max(20),
        bucket: z.enum(buckets),
        cycleId: z.number().int().positive().optional(),
      })
      .parse(req.body)
    res.json(await predict(req.fan!, input))
  })
  r.get('/predictions', requireFan, async (req, res) =>
    res.json(await Pick.find({ userId: req.fan!.id }).sort({ _id: -1 }).limit(50)),
  )
  r.get('/leaderboard', async (_, res) => res.json(await standings()))
  r.get('/chat', async (req, res) => {
    const before = z
      .string()
      .regex(/^[a-f\d]{24}$/)
      .optional()
      .parse(req.query.before)
    res.json(
      await Chat.find({ matchId: 'demo', ...(before ? { _id: { $lt: before } } : {}) })
        .sort({ _id: -1 })
        .limit(30),
    )
  })
  r.post('/chat', requireFan, limit('chat', 5, 10000), async (req, res) => {
    const text = z.string().trim().min(1).max(280).parse(req.body.text)
    await moderate(text)
    const message = await Chat.create({
      matchId: 'demo',
      name: req.fan!.name,
      userId: req.fan!.id,
      text,
      at: Date.now(),
    })
    await publish({ type: 'chat', message })
    res.json(message)
  })
  r.post('/ask', limit('ask', 18, 60000), async (req, res) => {
    const q = z.string().trim().min(3).max(250).parse(req.body.question)
    const m = await state()
    res.json({
      answer: await answer(q, m, await history(m)),
      seq: m.seq,
      cycleId: m.cycleId,
      at: m.updatedAt,
    })
  })
  r.get('/admin', requireFan, admin, async (_, res) =>
    res.json({
      ...(await metrics()),
      moderation,
      database: mongoose.connection.readyState === 1,
      redis: redis?.status || 'off',
      interval,
      cycles: await Cycle.find().sort({ cycleId: -1 }).limit(6),
    }),
  )
  r.post('/simulate', requireFan, admin, async (_, res) => res.json(await tick(true)))
  return r
}
