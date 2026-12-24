import type { Response } from 'express'
import jwt from 'jsonwebtoken'
import { env, prod, secret } from '../../config/env.ts'
import type { User as Fan } from '../../../../shared/model.ts'
export const safe = (u: any): Fan => ({
  email: u.email,
  createdAt: u.createdAt || u._id.getTimestamp(),
  authProviders: u.authProviders?.length ? u.authProviders : ['password'],
  avatarUrl: u.avatarId ? '/api/photos/' + u.avatarId : u.avatarUrl,
  themePreference: u.themePreference || 'system',
  themeSelected: !!u.themeSelected,
  name: u.name,
  id: String(u._id),
  role: u.role,
})
export const cookie = { httpOnly: true, sameSite: 'strict' as const, secure: prod, path: '/api/auth' }
export function sessionFor(u: any, res: Response) {
  const token = jwt.sign({ v: u.sessionVersion ?? 0 }, secret, {
    subject: String(u._id),
    algorithm: 'HS256',
    expiresIn: (env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'],
  })
  res.cookie('krik', token, {
    ...cookie,
    expires: new Date((jwt.decode(token) as jwt.JwtPayload).exp! * 1000),
  })
  return { user: safe(u), token }
}
