import cors from 'cors'
import { env, port, prod } from './env.ts'

const localOrigins = [port, 5173, 4173].flatMap((p) => [
  'http://localhost:' + p,
  'http://127.0.0.1:' + p,
])
export const origins = env.CORS_ALLOWED_ORIGINS
  ? env.CORS_ALLOWED_ORIGINS.split(',').map((value) => value.trim())
  : prod
    ? []
    : localOrigins

// Cookie restoration stays behind the same-origin /api proxy.
export const apiCors = cors({
  origin: origins,
  credentials: false,
  methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
})

// This feed is anonymous and read-only. Never authorize actions using the socket.
export function acceptsFeedOrigin(origin: string | undefined, allowed: string[]) {
  if (!origin || allowed.includes(origin)) return true
  if (!prod || allowed.length) return false
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' && url.origin === origin
  } catch {
    return false
  }
}
