import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import express from 'express'
import { connect, disconnect, env, log, prod } from './config/db.ts'
import { hub } from './websocket/hub.ts'
import { origins } from './config/cors.ts'
import { port } from './config/env.ts'
import { api } from './routes/api.ts'
import { jobs } from './jobs/commentary.ts'
import { init, tick } from './services/cricket/match.ts'
import { seed } from './controllers/account.ts'
try {
  await connect()
  await init()
  await seed()
} catch (error) {
  log.error(
    { kind: error instanceof Error ? error.name : 'StartupError' },
    'Database initialization failed. Check MongoDB access and configuration.',
  )
  await disconnect().catch(() => {})
  process.exit(1)
}
const gateway = env.GATEWAY_ONLY === 'true'
const server = createServer()
const rooms = await hub(server, origins)
const work = jobs(rooms.publish, gateway)
const app = api(rooms.publish, async () => ({
  ...rooms.metrics(),
  queue: await work.counts(),
  mode: gateway ? 'Gateway' : 'Producer',
}))
server.on('request', app)
const uiDir = resolve(import.meta.dirname, '../../frontend/dist')
let closeUI: (() => Promise<void>) | undefined
if (process.argv.includes('--built') || (prod && existsSync(resolve(uiDir, 'index.html')))) {
  app.use(express.static(uiDir))
  app.get('/{*path}', (_, res) => res.sendFile('index.html', { root: uiDir }))
} else if (!prod && process.argv.includes('--ui')) {
  const { createDevUI } = await import(new URL('../../frontend/dev.ts', import.meta.url).href)
  const ui = await createDevUI()
  app.use(ui.middlewares)
  closeUI = () => ui.close()
}
let busy = false
async function produce() {
  if (busy) return
  busy = true
  try {
    await tick()
    void work.drain()
  } catch (err: any) {
    log.error({ kind: err.name }, 'Producer retrying')
  } finally {
    busy = false
  }
}
const timer = gateway ? undefined : setInterval(produce, 125)
if (!gateway) await produce()
server.listen(port, prod ? '0.0.0.0' : '127.0.0.1', () => log.info({ port }, 'Krikbuzz Live'))
async function stop() {
  clearInterval(timer)
  server.close()
  await closeUI?.()
  await work.close()
  await rooms.close()
  await disconnect()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
