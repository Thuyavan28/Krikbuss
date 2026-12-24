import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
const local = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: local.getUri('browser'),
  REDIS_URL: '',
  PORT: '4181',
  GEMINI_API_KEY: '',
  GEMINI_API_KEY_FALLBACK: '',
  GEMINI_MODEL: '',
  GEMINI_MODERATION_MODEL: '',
  GOOGLE_CLIENT_ID: '',
  VITE_GOOGLE_CLIENT_ID: '',
  FRONTEND_URL: 'http://127.0.0.1:4181',
  SIMULATION_INTERVAL_MS: '1700',
  ADMIN_EMAIL: '',
  GATEWAY_ONLY: 'false',
})
process.argv.push('--built')
await import('../src/runtime.ts')
