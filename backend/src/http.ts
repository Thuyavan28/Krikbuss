import mongoose from 'mongoose'
import { connect, Game, redis } from './db.ts'
import { channel } from './events.ts'
import { init } from './match.ts'
import { api } from './routes.ts'

// Concurrent cold requests share a single database bootstrap. A rejected attempt
// is discarded so a subsequent request can recover after a network outage.
let pending: Promise<void> | undefined
let initialized = false
async function initialize() {
  await connect()
  if (!(await Game.exists({ id: 'demo' }))) await init()
  initialized = true
}
function prepare() {
  if (initialized && mongoose.connection.readyState === 1) return Promise.resolve()
  return (pending ??= initialize().finally(() => {
    pending = undefined
  }))
}

export default api(
  async (event) => {
    if (!redis) throw new Error('Redis required for live events')
    await redis.publish(channel, JSON.stringify(event))
  },
  async () => ({ mode: 'HTTP function', clients: null, latency: null }),
  prepare,
)
