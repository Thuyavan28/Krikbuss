import mongoose from 'mongoose'
import express, { type Response } from 'express'
import sharp from 'sharp'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { Rank, Pick } from '../config/db.ts'
import { google } from '../config/google.ts'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import type { Express, Request } from 'express'
import { User, env, secret } from '../config/db.ts'
import type { User as Fan } from '../../../shared/model.ts'

import { login, signup } from '../validators/accounts.ts'
import { safe, cookie, sessionFor } from '../services/auth/session.ts'
import { requireFan, limit } from '../middleware/access.ts'
import { fail } from '../utils/errors.ts'
export async function seed() {
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const { email, password } = login.parse({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
    await User.updateOne(
      { email },
      {
        $setOnInsert: {
          email,
          password: await bcrypt.hash(password, 12),
          name: 'Match operator',
          role: 'admin',
        },
      },
      { upsert: true },
    )
  }
}
export function auth(app: Express) {
  app.post('/api/auth/session', async (req, res) => {
    const token = req.headers.cookie?.match(/(?:^|;\s*)krik=([^;]+)/)?.[1]
    if (token) {
      let claims: jwt.JwtPayload | undefined
      try {
        claims = jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload
      } catch {}
      if (claims?.sub) {
        const u = await User.findById(claims.sub)
        if (u && (claims.v ?? 0) === (u.sessionVersion ?? 0)) return res.json({ token, user: safe(u) })
      }
    }
    res.json(null)
  })
  app.post('/api/auth/logout', (_, res) => res.clearCookie('krik', cookie).json({ ok: true }))
  app.patch('/api/me', requireFan, async (req, res) => {
    const { name, themePreference } = z
      .object({
        name: signup.shape.name.optional(),
        themePreference: z.enum(['light', 'dark', 'system']).optional(),
      })
      .strict()
      .parse(req.body)
    const id = req.fan!.id
    const u = await User.findByIdAndUpdate(
      id,
      {
        $set: {
          updatedAt: new Date(),
          ...(name ? { name } : {}),
          ...(themePreference ? { themePreference, themeSelected: true } : {}),
        },
      },
      { returnDocument: 'after' },
    )
    if (name)
      await Promise.all([
        Rank.updateMany({ userId: id }, { $set: { name } }),
        Pick.updateMany({ userId: id, status: 'pending' }, { $set: { name } }),
      ])
    res.json(safe(u))
  })
  app.put('/api/me/password', requireFan, limit('password', 5, 60000), async (req, res) => {
    const { current, password } = z
      .object({ current: login.shape.password, password: login.shape.password })
      .parse(req.body)
    const u = await User.findById(req.fan!.id)
    if (
      !(u.passwordHash || u.password) ||
      !(await bcrypt.compare(current, u.passwordHash || u.password))
    )
      return fail(400, 'Incorrect current password.')
    const updated = await User.findOneAndUpdate(
      { _id: u._id, passwordHash: u.passwordHash ?? null },
      {
        $set: { passwordHash: await bcrypt.hash(password, 12) },
        $unset: { password: 1 },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: 'after' },
    )
    if (!updated) return fail(409, 'Password changed. Sign in again.')
    res.json(sessionFor(updated, res))
  })
  const photos = () =>
    new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: 'avatars' })
  app.get('/api/photos/:id', async (req, res) => {
    if (!/^[a-f0-9]{24}$/.test(req.params.id) || !(await User.exists({ avatarId: req.params.id })))
      return fail(404, 'Picture unavailable.')
    res.type('image/webp')
    await pipeline(photos().openDownloadStream(new mongoose.Types.ObjectId(req.params.id)), res)
  })
  const replace = async (id: string, avatarId?: mongoose.Types.ObjectId) => {
    const old = await User.findByIdAndUpdate(id, {
      $set: { updatedAt: new Date(), ...(avatarId ? { avatarId } : {}) },
      $unset: { avatarUrl: 1, ...(!avatarId ? { avatarId: 1 } : {}) },
    })
    if (old?.avatarId)
      await photos()
        .delete(old.avatarId)
        .catch(() => {})
    return safe(await User.findById(id))
  }
  app.put(
    '/api/me/photo',
    requireFan,
    limit('photo', 12, 60000),
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '5mb' }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return fail(415, 'Choose a JPEG, PNG or WebP image.')
      const photo = sharp(req.body, { limitInputPixels: 25000000, failOn: 'error' })
      const meta = await photo.metadata().catch(() => null)
      if (
        !meta ||
        !['jpeg', 'png', 'webp'].includes(meta.format) ||
        !req.is('image/' + meta.format) ||
        (meta.pages || 1) > 1
      )
        return fail(415, 'Invalid or unsupported picture.')
      const buffer = await photo
        .rotate()
        .resize(320, 320)
        .webp({ quality: 86 })
        .toBuffer()
        .catch(() => fail(400, 'Cannot decode this image.'))
      const file = photos().openUploadStream('avatar.webp', { metadata: { type: 'image/webp' } })
      await pipeline(Readable.from([buffer]), file)
      res.json(await replace(req.fan!.id, file.id))
    },
  )
  app.delete('/api/me/photo', requireFan, async (req, res) => res.json(await replace(req.fan!.id)))
  app.post('/api/auth/google', limit('auth', 20, 60000), async (req, res) => {
    const { credential, password } = z
      .object({ credential: z.string().min(1).max(6500), password: login.shape.password.optional() })
      .parse(req.body)
    const clientId = env.GOOGLE_CLIENT_ID
    if (!clientId) return fail(503, 'Google sign-in is not configured.')
    const ticket = await google
      .verifyIdToken({ idToken: credential, audience: clientId })
      .catch(() => null)
    const claims = ticket?.getPayload()
    if (
      !claims?.sub ||
      !claims.email_verified ||
      !claims.email ||
      claims.aud !== clientId ||
      !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
      !(claims.exp * 1000 > Date.now())
    )
      return fail(401, 'Google verification failed. Please retry.')
    const email = claims.email.toLowerCase(),
      googleId = claims.sub
    let u = await User.findOne({ googleId })
    if (!u) {
      const existing = await User.findOne({ email })
      const meta = {
        googleId,
        emailVerified: true,
        avatarUrl:
          claims.picture && /^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(claims.picture)
            ? claims.picture
            : undefined,
        updatedAt: new Date(),
      }
      if (existing) {
        if (existing.role !== 'fan' || existing.googleId)
          return fail(403, 'Use your original sign-in method.')
        if (!password)
          return res
            .status(409)
            .json({ error: 'Enter your account password to link Google.', link: true })
        if (!(await bcrypt.compare(password, existing.passwordHash || existing.password)))
          return fail(401, 'Incorrect password.')
        u = await User.findOneAndUpdate(
          { _id: existing._id, role: 'fan', googleId: { $exists: false } },
          { $set: { ...meta, authProviders: ['password', 'google'] } },
          { returnDocument: 'after' },
        )
        if (!u) return fail(409, 'Account changed. Try signing in again.')
      } else
        u = await User.create({
          ...meta,
          name: (claims.name || 'Cricket Fan').slice(0, 40),
          email,
          role: 'fan',
          authProviders: ['google'],
        })
    }
    if (u.role !== 'fan') return fail(403, 'Use password sign-in for this account.')
    res.json(sessionFor(u, res))
  })
  for (const mode of ['login', 'signup'])
    app.post('/api/auth/' + mode, limit('auth', 20, 60000), async (req: Request, res) => {
      const { email, password } = login.parse(req.body)
      let u
      if (mode === 'signup') {
        const { name } = signup.parse(req.body)
        u = await User.create({
          email,
          name,
          authProviders: ['password'],
          passwordHash: await bcrypt.hash(password, 12),
          role: 'fan',
        })
      } else {
        u = await User.findOne({ email })
        if (
          !u ||
          !(u.passwordHash || u.password) ||
          !(await bcrypt.compare(password, u.passwordHash || u.password))
        )
          fail(401, 'Incorrect email or password.')
      }
      res.json(sessionFor(u, res))
    })
}
