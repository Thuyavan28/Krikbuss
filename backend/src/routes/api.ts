import express from 'express'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { z } from 'zod'
import { env, prod, log, redis, Subscription } from '../config/db.ts'
import { apiCors } from '../config/cors.ts'
import { googleConfig } from '../config/google.ts'
import { auth } from '../controllers/account.ts'
import { fail } from '../utils/errors.ts'
import { limit } from '../middleware/access.ts'
import { state } from '../repositories/matches.ts'
import type { Publish } from '../services/ai/match.ts'
import { ready, moderationStatus } from '../config/gemini.ts'
import { subscription } from '../validators/subscription.ts'
import { matchRoutes } from './matches.ts'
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
    apiCors,
    express.json({ limit: '8kb' }),
  )
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  if (prepare)
    app.get('/', (_, res) => res.json({ service: 'Krikbuzz Live API', health: '/api/health' }))
  app.get('/api/health', (_, res) => res.json({ status: 'ok' }))
  app.get('/api/auth/google/config', (_, res) => res.json(googleConfig()))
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
  app.use('/api/matches/demo', matchRoutes(publish, metrics))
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
