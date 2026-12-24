import { Redis } from 'ioredis'
import { env, log } from './env.ts'
export const redis = env.REDIS_URL
  ? new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: process.env.KRIKBUZZ_HTTP_ONLY === 'true',
      connectTimeout: 8000,
    })
  : null
redis?.on('error', () => log.warn('Redis connection unavailable'))
