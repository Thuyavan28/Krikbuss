import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import * as webpush from 'web-push'
import { Redis } from 'ioredis'
import sharp from 'sharp'
import { transform } from 'esbuild'
import { createRequire } from 'node:module'

const artifact = process.argv.includes('--artifact')
const backendOnly = process.argv.includes('--backend-only')
const base = artifact ? '.vercel/output/functions/api/index.func' : '.'
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const rules = artifact ? json('.vercel/output/config.json').routes : null
if (artifact) {
  const config = json(base + '/.vc-config.json')
  assert.equal(config.runtime, 'nodejs24.x')
  assert.equal(config.handler, 'api/index.mjs')
  for (const route of ['/ws', '/api/health', '/api/auth/session', '/api/matches/demo/snapshot']) {
    assert(rules.some((r) => r.dest === '/api/index' && new RegExp(r.src).test(route)))
  }
}
assert((await transform('const n: number = 1', { loader: 'ts' })).code.includes('n = 1'))
const require = createRequire(import.meta.url)
assert.equal(typeof require('msgpackr-extract').extractStrings, 'function')
const socket = createServer()
await new Promise((done) => socket.listen(0, '127.0.0.1', done))
const { port } = socket.address()
await new Promise((done) => socket.close(done))
const bin = process.env.QA_REDIS_BINARY || (process.platform === 'win32' ? 'memurai' : 'redis-server')
const cache = spawn(
  bin,
  [
    '--port',
    String(port),
    '--bind',
    '127.0.0.1',
    '--dir',
    mkdtempSync(resolve(tmpdir(), 'krik-http-')),
  ],
  { windowsHide: true, stdio: 'ignore' },
)
let failed = false
cache.on('error', () => {
  failed = true
})
const redis = new Redis(port, '127.0.0.1', { maxRetriesPerRequest: 1 })
redis.on('error', () => {})
let mongo
let resultCode = 0
try {
  for (let i = 0; i < 50 && redis.status !== 'ready' && !failed; i++) await pause(100)
  assert.equal(redis.status, 'ready', 'Start a local Redis-compatible binary using QA_REDIS_BINARY')
  mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
  const keys = webpush.generateVAPIDKeys()
  const origin = 'https://frontend.example.org'
  Object.assign(process.env, {
    NODE_ENV: 'production',
    VERCEL: '1',
    MONGODB_URI: mongo.getUri('functiontest'),
    REDIS_URL: 'redis://127.0.0.1:' + port,
    CORS_ALLOWED_ORIGINS: origin,
    JWT_SECRET: randomBytes(48).toString('hex'),
    VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: 'mailto:test@example.org',
    GEMINI_API_KEY: 'fixture',
    GEMINI_API_KEY_FALLBACK: '',
    GEMINI_MODEL: 'fixture',
    SIMULATION_INTERVAL_MS: '600',
    GATEWAY_ONLY: 'false',
    GOOGLE_CLIENT_ID: 'fixture.apps.googleusercontent.com',
    GOOGLE_ALLOWED_ORIGINS: origin,
    ADMIN_EMAIL: '',
    ADMIN_PASSWORD: '',
  })
  if (backendOnly) {
    delete process.env.CORS_ALLOWED_ORIGINS
    delete process.env.GOOGLE_ALLOWED_ORIGINS
  }
  const { default: app } = await import(pathToFileURL(resolve(base, 'api/index.mjs')).href)
  const client = request(app)
  const match = '/api/matches/demo'
  await client.get('/api/health').expect(200, { status: 'ok' })
  const result = await client.get('/api/auth/google/config').expect(200)
  assert.deepEqual(result.body.allowedOrigins, backendOnly ? [] : [origin])
  const preflight = await client
    .options(match + '/chat')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST')
    .expect(204)
  assert.equal(preflight.headers['access-control-allow-origin'], backendOnly ? undefined : origin)
  const local = await client.get('/api/health').set('Origin', 'http://localhost:5000').expect(200)
  assert.equal(local.headers['access-control-allow-origin'], undefined)
  const snapshots = await Promise.all(
    Array.from({ length: 6 }, () => client.get(match + '/snapshot').expect(200)),
  )
  assert(snapshots.every((s) => s.body.match.seq === 0))
  const live = await client.get('/api/matches').expect(200)
  assert.equal(live.body[0].id, 'demo')
  await client.get('/api/ready').expect(200, { status: 'ready' })
  await client.get(match + '/fixtures').expect(200)
  await client.get('/api/nonexistent').expect(404)
  await client.post(match + '/simulate').expect(401)
  const fan = {
    name: 'Smoke Test',
    email: 'fan@example.org',
    password: randomBytes(16).toString('hex'),
  }
  const signup = await client
    .post('/api/auth/signup')
    .set('X-Forwarded-For', '192.0.2.10')
    .send(fan)
    .expect(200)
  const session = await client
    .post('/api/auth/login')
    .set('X-Forwarded-For', '192.0.2.11')
    .send({ email: fan.email, password: fan.password })
    .expect(200)
  for (const ip of ['192.0.2.10', '192.0.2.11']) {
    assert.equal(await redis.zcard('krik:auth:' + ip), 1)
  }
  assert.equal(signup.body.user.id, session.body.user.id)
  assert.match(session.headers['set-cookie'][0], /Secure/)
  const restored = await client
    .post('/api/auth/session')
    .set('Cookie', session.headers['set-cookie'][0].split(';')[0])
    .expect(200)
  assert.equal(restored.body.user.id, session.body.user.id)
  const bearer = 'Bearer ' + session.body.token
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#123456' } })
    .png()
    .toBuffer()
  const photo = await client
    .put('/api/me/photo')
    .set('Authorization', bearer)
    .type('png')
    .send(png)
    .expect(200)
  await client.get(photo.body.avatarUrl).expect('Content-Type', /webp/).expect(200)
  await client
    .get(match + '/predictions')
    .set('Authorization', bearer)
    .expect(200)
  await client
    .get(match + '/admin')
    .set('Authorization', bearer)
    .expect(403)
  await pause(700)
  assert.equal((await client.get(match + '/snapshot').expect(200)).body.match.seq, 0)
  // Exercise the exported production server. Keep provider calls inside this test.
  const fetchReal = globalThis.fetch
  globalThis.fetch = (url, ...args) =>
    String(url).startsWith('https://generativelanguage.googleapis.com/')
      ? Promise.resolve(new Response(null, { status: 429 }))
      : fetchReal(url, ...args)
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  const connect = (since) => {
    const frames = []
    const ws = new WebSocket('ws://127.0.0.1:' + app.address().port + '/ws?matchId=demo&since=' + since, { origin })
    ws.on('message', (msg) => frames.push(JSON.parse(msg)))
    ws.on('error', () => {})
    return { ws, frames }
  }
  async function until(condition) {
    for (let i = 0; i < 160; i++) {
      if (condition()) return
      await pause(50)
    }
    assert.fail('Timed out waiting for a live frame')
  }
  const a = connect(0)
  const b = connect(0)
  const sequences = (peer) => peer.frames.filter((x) => x.type === 'ball').map((x) => x.seq)
  await until(() => sequences(a).length >= 2 && sequences(b).length >= 2)
  assert.deepEqual(sequences(a).slice(0, 2), [1, 2])
  assert.deepEqual(sequences(b).slice(0, 2), [1, 2])
  a.ws.close()
  await until(() => sequences(b).length >= 4)
  const c = connect(2)
  await until(() => c.frames.some((x) => x.type === 'sync'))
  assert.deepEqual(sequences(c).slice(0, 2), [3, 4])
  assert.equal(c.frames[0].replay, true)
  await until(() => b.frames.some((x) => x.type === 'commentary'))
  b.ws.close()
  c.ws.close()
  await pause(350)
  const last = (await client.get(match + '/snapshot').expect(200)).body.match.seq
  await pause(850)
  assert.equal((await client.get(match + '/snapshot').expect(200)).body.match.seq, last)
  app.close()
  globalThis.fetch = fetchReal
  console.log(
    'PASS Node native modules, Express, MongoDB, Redis, login, permissions, two live clients, commentary, replay and idle shutdown',
  )
} catch (error) {
  resultCode = 1
  console.error(error)
} finally {
  redis.disconnect()
  if (mongo) await mongo.stop()
  if (cache.pid) cache.kill()
}
process.exit(resultCode)
