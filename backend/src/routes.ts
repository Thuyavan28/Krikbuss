import { Fixture, Stats } from './db.ts'
import { awards, profiles } from '../../shared/roster.ts'
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import mongoose from 'mongoose'
import { z } from 'zod'
import {
  env,
  prod,
  redis,
  Chat,
  Cycle,
  Rank,
  Delivery,
  Pick,
  Subscription,
  Summary,
  log,
} from './db.ts'
import { auth, limit, fail, admin, requireFan } from './auth.ts'
import { state, tick, predict, history, interval } from './match.ts'
import { buckets } from '../../shared/model.ts'
import { moderate, moderation, answer, type Publish } from './ai.ts'
import { ready, moderationStatus } from './gemini.ts'
import { subscription } from './subscription.ts'
export const port = Number(env.PORT || 4180)
const localOrigins = [port, 5173, 4173].flatMap((p) => [
  'http://localhost:' + p,
  'http://127.0.0.1:' + p,
])
export const origins = env.FRONTEND_URL
  ? env.FRONTEND_URL.split(',').map((origin) => origin.trim())
  : localOrigins
export function api(publish: Publish, metrics: () => Promise<object>, prepare?: () => Promise<void>) {
  const app = express()
  // Use the address supplied by Vercel's last proxy for per-client rate limits.
  // Local and persistent servers continue to use the direct peer.
  if (prepare && env.VERCEL === '1') app.set('trust proxy', 1)
  app.use(
    helmet({
      referrerPolicy: {
        policy: prod ? 'strict-origin-when-cross-origin' : 'no-referrer-when-downgrade',
      },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: prod
        ? {
            directives: {
              'connect-src': ["'self'", 'wss:', 'https://accounts.google.com'],
              'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
              'frame-src': ["'self'", 'https://accounts.google.com'],
              'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com'],
              'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
            },
          }
        : false,
    }),
    cors({ origin: origins }),
    express.json({ limit: '8kb' }),
  )
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  if (prepare)
    app.get('/', (_, res) => res.json({ service: 'Krikbuzz Live API', health: '/api/health' }))
  app.get('/api/health', (_, res) => res.json({ status: 'ok' }))
  app.get('/api/auth/google/config', (_, res) =>
    res.json({
      googleClientId: env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || null,
      allowedOrigins: (
        env.GOOGLE_ALLOWED_ORIGINS || (prod ? origins.join(',') : 'http://localhost:' + port)
      )
        .split(',')
        .map((x) => x.trim()),
    }),
  )
  if (prepare) {
    app.use('/api', async (_req, _res, next) => {
      try {
        await prepare()
        next()
      } catch {
        fail(503, 'Match storage is unavailable. Please retry.')
      }
    })
  }
  app.get('/api/ready', async (_, res) => {
    const hello = await mongoose.connection.db!.command({ hello: 1 })
    const transactions = Boolean(hello.setName || hello.msg === 'isdbgrid')
    const cache = !redis || (await redis.ping()) === 'PONG'
    if (!transactions || !cache) fail(503, 'Storage is not ready.')
    res.json({ status: 'ready' })
  })
  auth(app)
  app.get('/api/matches', async (_, res) => res.json([await state()]))
  const r = express.Router()
  app.use('/api/matches/demo', r)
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
  r.get('/leaderboard', async (_, res) =>
    res.json(
      await Rank.aggregate([
        { $sort: { points: -1, exact: -1, userId: 1 } },
        {
          $addFields: {
            accuracy: { $round: [{ $multiply: [100, { $divide: ['$exact', '$count'] }] }, 1] },
          },
        },
      ]),
    ),
  )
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
  app.get('/api/settings', (_, res) =>
    res.json({
      publicKey: env.VAPID_PUBLIC_KEY,
      moderation: ready(),
      moderationStatus: moderationStatus(),
    }),
  )
  app.post('/api/push', limit('push', 20, 60000), async (req, res) => {
    const sub = subscription.parse(req.body)
    await Subscription.updateOne(
      { endpoint: sub.endpoint },
      { $set: sub, $setOnInsert: { lastSeq: (await state()).seq } },
      { upsert: true },
    )
    res.json({ enabled: true })
  })
  app.delete('/api/push', async (req, res) => {
    const sub = subscription.parse(req.body)
    await Subscription.deleteOne({ endpoint: sub.endpoint, 'keys.auth': sub.keys.auth })
    res.json({ enabled: false })
  })
  app.use('/api', () => fail(404, 'Unknown endpoint.'))
  const errors: express.ErrorRequestHandler = (e, _req, res, _next) => {
    const duplicate = e.code === 11000
    const status = duplicate ? 409 : e instanceof z.ZodError ? 400 : e.status || 500
    if (status >= 500) log.error({ status, kind: e.name }, 'API request failed')
    res.status(status).json({
      error: duplicate
        ? 'Already registered or submitted.'
        : e instanceof z.ZodError
          ? e.issues[0].message
          : status === 500
            ? 'Service unavailable. Please retry.'
            : e.message,
    })
  }
  app.use(errors)
  return app
}
