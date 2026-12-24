import type { RequestHandler } from 'express'
import jwt from 'jsonwebtoken'
import { User, secret, redis } from '../config/db.ts'
import { randomUUID } from 'node:crypto'
import { fail } from '../utils/errors.ts'
import { safe } from '../services/auth/session.ts'
import type { User as Fan } from '../../../shared/model.ts'
declare global {
  namespace Express {
    interface Request {
      fan?: Fan
    }
  }
}
export const requireFan: RequestHandler = async (req, _, next) => {
  try {
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1] || ''
    const { sub, v } = jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload
    const u = await User.findById(sub)
    if (u && (v ?? 0) === (u.sessionVersion ?? 0)) {
      req.fan = safe(u)
      return next()
    }
  } catch {}
  fail(401, 'Sign in to continue.')
}
export const admin: RequestHandler = (req, _, next) =>
  req.fan?.role === 'admin' ? next() : fail(403, 'Admin access required.')
const local = new Map<string, number[]>()
export const limit =
  (key: string, max: number, ms: number): RequestHandler =>
  async (req, res, next) => {
    const id = 'krik:' + key + ':' + (req.fan?.id || req.ip)
    const t = Date.now()
    let wait = 0
    if (redis) {
      wait = Number(
        await redis.eval(
          `
 local k=KEYS[1]
 local now=tonumber(ARGV[1])
 local window=tonumber(ARGV[2])
 redis.call('ZREMRANGEBYSCORE',k,0,now-window)
 if redis.call('ZCARD',k)>=tonumber(ARGV[3]) then
 return tonumber(redis.call('ZRANGE',k,0,0,'WITHSCORES')[2])+window-now
 end
 redis.call('ZADD',k,now,ARGV[4])
 redis.call('PEXPIRE',k,window)
 return 0`,
          1,
          id,
          t,
          ms,
          max,
          randomUUID(),
        ),
      )
    } else {
      const a = (local.get(id) || []).filter((x) => x > t - ms)
      if (a.length >= max) wait = a[0] + ms - t
      else {
        a.push(t)
        local.set(id, a)
      }
    }
    if (wait) {
      res.set('Retry-After', String(Math.ceil(wait / 1000)))
      fail(429, 'Try again in ' + Math.ceil(wait / 1000) + 's.')
    }
    next()
  }
