import mongoose from 'mongoose'
import { createServer } from 'node:http'
import { connect, Game } from './config/db.ts'
import { origins } from './config/cors.ts'
import { hub } from './websocket/hub.ts'
import { liveSession } from './jobs/live-session.ts'
import { init } from './services/cricket/match.ts'
import { api } from './routes/api.ts'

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

const server = createServer()
const rooms = await hub(server, origins, {
  prepare,
  activity: liveSession((event) => rooms.publish(event)),
})
server.on('request', api(rooms.publish, async () => ({ mode: 'Live function', ...rooms.metrics() }), prepare))
export default server
