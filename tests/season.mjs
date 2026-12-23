// Run after the build with node --import tsx tests/season.mjs.
// Seed a disposable match one legal delivery from its finish, then use the real producer.
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { advance, initial } from '../backend/src/engine.ts'
import { sidesOf, pairing } from '../shared/model.ts'
const mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
const port = 4197,
  origin = 'http://127.0.0.1:' + port
Object.assign(process.env, {
  MONGODB_URI: mongo.getUri('season'),
  NODE_ENV: 'test',
  REDIS_URL: '',
  VITEST: '1',
  PORT: String(port),
  FRONTEND_URL: origin,
  GEMINI_API_KEY: '',
  GEMINI_API_KEY_FALLBACK: '',
  GEMINI_MODEL: '',
  GEMINI_MODERATION_MODEL: '',
  GOOGLE_CLIENT_ID: '',
  VITE_GOOGLE_CLIENT_ID: '',
  GATEWAY_ONLY: 'false',
  ADMIN_EMAIL: '',
  SIMULATION_INTERVAL_MS: '2500',
})
const { connect, disconnect, Game, Delivery } = await import('../backend/src/db.ts')
let server, browser
try {
  await connect()
  const balls = []
  let m = initial(0, 2)
  for (let i = 0; i < 239; i++) {
    const e = advance(m, i < 120 ? 1 : 0)
    m = e.match
    balls.push(e.ball)
  }
  await Delivery.insertMany(balls)
  await Game.create({ id: m.id, state: m, version: m.version, nextAt: Date.now() + 180000 })
  server = spawn(process.execPath, ['--import', 'tsx', 'backend/src/server.ts', '--built'], {
    stdio: 'ignore',
    windowsHide: true,
  })
  for (let i = 0; i < 160; i++) {
    if (server.exitCode !== null) throw Error('Server stopped')
    if (
      await fetch(origin + '/api/health')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    await delay(250)
  }
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status())
  })
  page.setDefaultTimeout(15000)
  mkdirSync('qa/season', { recursive: true })
  await page.goto(origin + '/live', { waitUntil: 'networkidle' })
  await page.locator('.hero .on').waitFor()
  await page.getByRole('button', { name: 'Notifications' }).click()
  const feed = page.locator('.alertFeed')
  await feed.getByText(/Toss · Match 2$/).waitFor()
  const waiting = await browser.newPage({
    viewport: { width: 360, height: 780 },
    reducedMotion: 'reduce',
  })
  await waiting.goto(origin + '/matches/upcoming')
  await waiting.locator('.matchRow a').first().click()
  await waiting.getByText('Match has not started yet.').waitFor()
  await Game.updateOne({ id: 'demo' }, { $set: { nextAt: 0 } })
  await feed.getByText('Final · Match 2', { exact: true }).waitFor()
  await feed.getByText(/Match 3 started/).waitFor()
  await feed.getByText(/Player of the Match/).waitFor()
  await waiting.waitForURL(origin + '/scorecard')
  await waiting.locator('.scorecard').waitFor()
  await waiting.close()
  console.log('PASS pending fixture automatically opens its live scorecard')
  const ui = await feed.innerText()
  for (const t of sidesOf({ clubs: pairing(3) })) assert(ui.includes(t.name))
  assert(ui.includes('Kolkata Tigers won by'))
  await page.screenshot({ path: 'qa/season/transition.png' })
  console.log('PASS match 2 result, match 3 start, toss and XIs in the open sheet')
  await feed.getByText('View both playing XIs').click()
  await page.locator('.xiRow').first().waitFor()
  assert.equal(await page.locator('.xiRow').count(), 22)
  await page.screenshot({ path: 'qa/season/new-xi.png' })
  await page.getByRole('button', { name: 'Notifications' }).click()
  await feed.getByText(/Player of the Match/).click()
  await page.locator('.matchStar').click()
  await page.locator('.profile').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Squads', exact: true }).click()
  await page.locator('.xiRow:visible').first().click()
  await page.locator('.profile').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Overs', exact: true }).click()
  await page.locator('.overLine').first().waitFor()
  assert.equal(await page.locator('.overLine').count(), 20)
  await page.locator('.inningsChoice button').last().click()
  await page.locator('.overBalls button').first().click()
  await page.getByRole('dialog').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS squads, archived player profile, overs and delivery details, no page or HTTP errors',
  )
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await disconnect()
  await mongo.stop()
}
