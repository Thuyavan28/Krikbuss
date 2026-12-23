import { createServer } from 'node:http'
import { resolve } from 'node:path'
import express from 'express'
import { connect, disconnect, env, log, prod } from './db.ts'
import { hub } from './hub.ts'
import { api, origins, port } from './app.ts'
import { jobs } from './jobs.ts'
import { init, tick } from './match.ts'
import { seed } from './auth.ts'
await connect()
await init()
await seed()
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
let vite: import('vite').ViteDevServer | undefined
if (prod || process.argv.includes('--built')) {
  app.use(express.static('dist'))
  app.get('/{*path}', (_, res) => res.sendFile(resolve('dist/index.html')))
} else {
  const { createServer: createVite } = await import('vite')
  vite = await createVite({ server: { middlewareMode: true, hmr: false } })
  app.use(vite.middlewares)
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
  await vite?.close()
  await work.close()
  await rooms.close()
  await disconnect()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
