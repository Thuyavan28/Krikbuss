import { config } from 'dotenv'
import { Redis } from 'ioredis'
import mongoose from 'mongoose'
import { productionIssues } from '../src/validators/environment.ts'

config({ quiet: true })
const env = process.env
const issues = productionIssues(env)
if (issues.length) {
  console.error('Missing or invalid production settings:', issues.join(', '))
  process.exitCode = 1
} else console.log('Production configuration present.')
console.log(
  'Google OAuth:',
  env.GOOGLE_CLIENT_ID
    ? 'client ID supplied, verify authorized browser origins separately'
    : 'optional, disabled',
)

if (process.argv.includes('--online')) {
  async function verify(label, run) {
    try {
      await run()
      console.log(label, 'OK')
    } catch (error) {
      // Driver errors can include hosts or connection details. Only print fixed diagnostics.
      const rejected = error?.code === 18 ||
        (error?.code === 8000 && /bad auth|authentication failed/i.test(error.message))
      if (label === 'MongoDB transactions' && rejected)
        console.error('MongoDB authentication failed. Check the Atlas database user and URL-encoded password in MONGODB_URI.')
      else console.error(label, 'failed')
      process.exitCode = 1
    }
  }
  if (!issues.includes('REDIS_URL'))
    await verify('Redis PING', async () => {
      const client = new Redis(env.REDIS_URL, {
        connectTimeout: 7000,
        commandTimeout: 8000,
        retryStrategy: () => null,
      })
      client.on('error', () => {})
      try {
        if ((await client.ping()) !== 'PONG') throw Error()
      } finally {
        client.disconnect()
      }
    })
  if (!issues.includes('MONGODB_URI'))
    await verify('MongoDB transactions', async () => {
      try {
        await mongoose.connect(env.MONGODB_URI, {
          serverSelectionTimeoutMS: 8000,
          autoIndex: false,
          autoCreate: false,
        })
        const hello = await mongoose.connection.db.command({ hello: 1 })
        if (!hello.setName && hello.msg !== 'isdbgrid') throw Error()
      } finally {
        await mongoose.disconnect()
      }
    })
  const models = new Set([env.GEMINI_MODEL, env.GEMINI_MODERATION_MODEL].filter(Boolean))
  for (const name of ['GEMINI_API_KEY', 'GEMINI_API_KEY_FALLBACK']) {
    if (!env[name]) continue
    for (const model of models) {
      const role = model === env.GEMINI_MODEL ? 'match' : 'moderation'
      await verify(name + ' ' + role + ' model metadata', async () => {
        const response = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model),
          {
            headers: { 'x-goog-api-key': env[name] },
            signal: AbortSignal.timeout(8000),
            redirect: 'error',
          },
        )
        if (!response.ok) {
          console.error('Model lookup HTTP', response.status)
          throw Error()
        }
        if (!(await response.json()).supportedGenerationMethods?.includes('generateContent'))
          throw Error()
      })
    }
  }
}
