// Run from the repository root. Resolve tools from the two independent installs.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { verifyResume } from '../websocket/resume.mjs'
import { createServer } from 'node:net'
const backend = createRequire(resolve('backend/package.json'))
const ui = createRequire(resolve('frontend/package.json'))
const { MongoMemoryReplSet } = backend('mongodb-memory-server-core')
const { chromium } = ui('@playwright/test')
const children = []
const api = 'http://localhost:5000'
const site = 'http://localhost:5173'
const redisPort = 16397
async function waitFor(url) {
  for (let i = 0; i < 160; i++) {
    if (children.some((c) => c.exitCode !== null)) throw Error('Test service stopped')
    if (
      await fetch(url)
        .then((r) => r.ok)
        .catch(() => false)
    )
      return
    await pause(250)
  }
  throw Error('Timed out waiting for ' + url)
}
function launch(cmd, args, cwd, overrides = {}) {
  const proc = spawn(cmd, args, {
    cwd,
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, ...overrides },
  })
  children.push(proc)
  return proc
}
let mongo, browser
try {
  for (const port of [5000, 5173, redisPort]) {
    const probe = createServer()
    await new Promise((ok, fail) => probe.once('error', fail).listen(port, ok))
    await new Promise((ok) => probe.close(ok))
  }
  mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
  const dir = mkdtempSync(resolve(tmpdir(), 'krik-dev-'))
  launch(
    process.env.QA_REDIS_BINARY || (process.platform === 'win32' ? 'memurai' : 'redis-server'),
    ['--port', String(redisPort), '--bind', '127.0.0.1', '--dir', dir],
    dir,
  )
  launch(process.execPath, ['--import', 'tsx', 'src/runtime.ts'], 'backend', {
    NODE_ENV: 'development',
    PORT: '5000',
    MONGODB_URI: mongo.getUri('devtest'),
    REDIS_URL: 'redis://127.0.0.1:' + redisPort,
    ADMIN_EMAIL: '',
    ADMIN_PASSWORD: '',
    GEMINI_API_KEY: '',
    GEMINI_API_KEY_FALLBACK: '',
    GEMINI_MODERATION_MODEL: '',
    GEMINI_MODEL: '',
    GOOGLE_CLIENT_ID: '',
    GOOGLE_ALLOWED_ORIGINS: '',
    CORS_ALLOWED_ORIGINS: '',
    SIMULATION_INTERVAL_MS: '1000',
    GATEWAY_ONLY: 'false',
  })
  await waitFor(api + '/api/ready')
  launch(process.execPath, ['node_modules/vite/bin/vite.js'], 'frontend', {
    NODE_ENV: 'development',
    VITE_API_URL: api,
    VITE_REALTIME_ORIGIN: '',
  })
  await waitFor(site + '/api/health')
  assert.equal((await (await fetch(site + '/api/matches')).json())[0].id, 'demo')
  await verifyResume(api)
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' })
  const errors = [],
    sockets = []
  page.on('pageerror', (e) => errors.push(e.name))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(new URL(r.url()).pathname)
  })
  page.on('websocket', (s) => {
    if (new URL(s.url()).pathname === '/ws') sockets.push(s.url())
  })
  await page.goto(site + '/matches/upcoming')
  await page.locator('.fixtureCard').first().waitFor({ timeout: 45000 })
  assert.equal(await page.locator('.fixtureCard').count(), 3)
  await page.getByRole('link', { name: 'Live', exact: true }).click()
  await page.locator('.liveFixture').click()
  await page.locator('.field').waitFor({ timeout: 12000 })
  assert.match(sockets[0], /^ws:\/\/localhost:5000\/ws\?matchId=demo&since=\d+/)
  assert.deepEqual(errors, [])
  console.log(
    'PASS development API, readiness, Vite proxy, browser routes, score feed and ordered replay',
  )
} finally {
  await browser?.close()
  for (const child of children.reverse()) if (child.exitCode === null) child.kill()
  await mongo?.stop()
}
