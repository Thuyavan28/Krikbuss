import '../src/config/env.ts'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as pause } from 'node:timers/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { Redis } from 'ioredis'
import { WebSocket } from 'ws'
import { chromium } from 'playwright'
import { createServer } from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'

const base = (port) => 'http://127.0.0.1:' + port
const a = 4192,
  b = 4193,
  cache = 16391
const root = '/api/matches/demo'
const children = [],
  clients = []
let mongo, redis, browser
const issues = []
function check(ok, label) {
  console.log(ok ? 'PASS' : 'FAIL', label)
  if (!ok) issues.push(label)
}
async function until(fn, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const result = await fn()
    if (result) return result
    await pause(90)
  }
  throw Error('Timeout waiting for ' + fn.toString().slice(0, 100))
}
function launch(cmd, args, env) {
  const c = spawn(cmd, args, { env, stdio: 'ignore', windowsHide: true })
  children.push(c)
  return c
}
async function stop(c) {
  if (c?.exitCode === null && !c.killed) {
    const exit = once(c, 'exit')
    c.kill()
    await exit
  }
}
const get = async (port, path = '') => (await fetch(base(port) + root + path)).json()
async function post(port, path, body, token) {
  const response = await fetch(base(port) + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  return { status: response.status, data: await response.json() }
}
async function start(port, gateway, ms, provider = false) {
  const c = launch(process.execPath, ['--import', 'tsx', 'src/runtime.ts', '--built'], {
    ...process.env,
    NODE_ENV: 'test',
    VITEST: '1',
    MONGODB_URI: mongo.getUri('cluster'),
    REDIS_URL: 'redis://127.0.0.1:' + cache,
    CORS_ALLOWED_ORIGINS: base(port),
    PORT: String(port),
    SIMULATION_INTERVAL_MS: String(ms),
    ADMIN_EMAIL: '',
    ADMIN_PASSWORD: '',
    GATEWAY_ONLY: String(gateway),
    GEMINI_MODEL: '',
    GEMINI_MODERATION_MODEL: provider
      ? process.env.GEMINI_MODERATION_MODEL || process.env.GEMINI_MODEL || ''
      : '',
    GOOGLE_CLIENT_ID: '',
    })
  await until(
    () =>
      fetch(base(port) + '/api/health')
        .then((r) => r.ok)
        .catch(() => false),
    45000,
  )
  return c
}
function open(port, since) {
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?matchId=demo&since=' + since)
  const client = { ws, events: [], balls: [], synced: false }
  clients.push(client)
  ws.on('message', (buf, isBinary) => {
    assert.equal(isBinary, false, 'browser clients require text WebSocket frames')
    const e = JSON.parse(buf.toString())
    if (e.type === 'sync') client.synced = true
    if (e.type === 'ball')
      client.balls.push({
        seq: e.seq,
        lag: Date.now() - e.ball.at,
        replay: !!e.replay,
        afterSync: client.synced,
        data: JSON.stringify(e.ball),
      })
    client.events.push(e.type)
  })
  return client
}
// Same timing origin as the full audit, measured before the storage transaction commits.
function distribution(times) {
  const sorted = [...times].sort((a, b) => a - b)
  const p = (q) => sorted[Math.ceil(sorted.length * q) - 1]
  return { n: sorted.length, p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) }
}
async function benchmark(fans, since, first, count) {
  await until(() => fans.every((c) => c.balls.at(-1)?.seq >= first + count), count * 3000 + 10000)
  await pause(200)
  const rows = []
  for (let i = 1; i <= count; i++) {
    const id = first + i
    const group = fans.map((c) => c.balls.find((x) => x.seq === id))
    assert(group.every((x) => x && x.afterSync && !x.replay && x.data === group[0].data))
    const lags = group.map((x) => x.lag)
    const min = Math.min(...lags),
      max = Math.max(...lags)
    rows.push({ seq: id, min, spread: max - min, ...distribution(lags) })
  }
  for (const c of fans) {
    assert.equal(c.ws.readyState, WebSocket.OPEN)
    assert.deepEqual(
      c.balls.map((x) => x.seq),
      range(since + 1, c.balls.at(-1).seq),
    )
  }
  const times = fans.flatMap((c) =>
    c.balls.filter((x) => x.seq > first && x.seq <= first + count).map((x) => x.lag),
  )
  console.log('ms from ball.at to WS receipt including JSON parsing')
  console.table(rows)
  console.log(
    'First six',
    distribution(
      fans.flatMap((c) => c.balls.filter((x) => x.seq > first && x.seq <= first + 6).map((x) => x.lag)),
    ),
  )
  console.log('All receipts', distribution(times))
  console.log('First receipt per ball', distribution(rows.map((x) => x.min)))
  console.log('First to last spread', distribution(rows.map((x) => x.spread)))
  check(
    times.length === 50 * count && times.every((t) => t >= 0 && t < 1000),
    'all 50 clients live, identical ordered events under 1s',
  )
}
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => i + from)
try {
  for (const port of [a, b, cache]) {
    const s = createServer()
    s.listen(port, '127.0.0.1')
    await once(s, 'listening')
    s.close()
  }
  const dir = mkdtempSync(resolve(tmpdir(), 'krik-qa-'))
  launch(
    process.env.QA_REDIS_BINARY || (process.platform === 'win32' ? 'memurai' : 'redis-server'),
    ['--port', String(cache), '--bind', '127.0.0.1', '--dir', dir],
    process.env,
  )
  redis = new Redis(cache, '127.0.0.1', { maxRetriesPerRequest: 1 })
  redis.on('error', () => {})
  await until(() => redis.ping().catch(() => false))
  mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
  await mongoose.connect(mongo.getUri('cluster'))
  const coll = (n) => mongoose.connection.db.collection(n)
  const balls = coll('balls')
  const state = async () => (await coll('matches').findOne({ id: 'demo' })).state
  const seq = async () => (await state()).seq
  const producer = await start(a, false, 2500)
  await start(b, true, 2500, process.argv.includes('--provider'))
  console.log(
    'Producer and gateway ports',
    a,
    b,
    'Redis subscribers',
    await redis.pubsub('NUMSUB', 'krik.test'),
  )
  await until(async () => (await seq()) >= 5)
  const initial = await balls.find().sort({ seq: 1 }).toArray()
  const gaps = initial.slice(1).map((v, i) => v.at - initial[i].at)
  check(
    gaps.length >= 4 && Math.max(...gaps) <= 3000 && Math.min(...gaps) >= 2500,
    'default cadence without connected fans, gaps ms ' + gaps.join(','),
  )
  const since = await seq()
  const fans = Array.from({ length: 50 }, (_, i) => open(i % 2 ? a : b, since))
  await until(() => fans.every((c) => c.synced))
  const first = await seq()
  const credentials = { name: 'QA Fan', email: 'qa@example.org', password: randomUUID() }
  const signup = await post(a, '/api/auth/signup', credentials)
  assert.equal(signup.status, 200)
  const token = signup.data.token
  const chat = (text) => post(b, root + '/chat', { text }, token)
  const rejected = await chat('you idiot')
  const offline = await post(a, root + '/chat', { text: 'Great batting performance!' }, token)
  const approved = await chat('Great batting performance!')
  if (approved.status === 200) await until(() => fans.every((c) => c.events.includes('chat')))
  await pause(150)
  const chats = await coll('chatMessages').find().toArray()
  console.log(
    'Chat status abusive / unconfigured / configured',
    rejected.status,
    offline.status,
    approved.status,
  )
  check(
    rejected.status === 422 &&
      offline.status === 503 &&
      fans.every((c) => c.events.filter((e) => e === 'chat').length === chats.length) &&
      chats.every((x) => x.text === 'Great batting performance!' && x.matchId === 'demo'),
    'rejected and unchecked messages absent from DB and sockets',
  )
  if (process.argv.includes('--provider'))
    check(
      approved.status === 200 && chats.length === 1 && fans.every((c) => c.events.includes('chat')),
      'real moderated chat across both instances',
    )
  const latencyOnly = process.argv.includes('--latency')
  if (latencyOnly) {
    await benchmark(fans, since, first, 24)
  } else {
    await until(() => fans.every((c) => c.balls.at(-1)?.seq >= first + 6), 26000)
    const samples = fans.flatMap((c) => c.balls.filter((x) => x.seq > first && x.seq <= first + 6))
    const sorted = samples.map((x) => x.lag).sort((x, y) => x - y)
    console.log(
      '50 clients, 25 per server. Expected 300 receipts. Actual',
      sorted.length,
      'lag ms p50 / p95 / max',
      sorted[149],
      sorted[284],
      sorted.at(-1),
    )
    check(
      samples.length === 300 &&
        samples.every((x) => !x.replay && x.afterSync && x.lag < 1000 && Number.isInteger(x.seq)),
      '50-way live latency and event schema',
    )
    for (const c of fans)
      assert.deepEqual(
        c.balls.slice(0, first + 6 - since).map((x) => x.data),
        fans[0].balls.slice(0, first + 6 - since).map((x) => x.data),
      )
    check(
      fans.every((c) => c.balls.every((x, i) => x.seq === since + 1 + i)),
      'identical ordered payloads, no gaps or duplicates',
    )
  }
  // Keep one uninterrupted observer for the full match audit. In latency mode
  // make all 50 peers reconnect to the opposite process at the same time.
  const disconnected = latencyOnly ? fans : [fans[1]]
  const last = disconnected.map((c) => c.balls.at(-1).seq)
  const closing = latencyOnly ? fans : fans.slice(1)
  closing.forEach((c) => c.ws.terminate())
  await until(async () => (await seq()) >= Math.max(...last) + 2)
  const recovered = last.map((seq, i) => open(latencyOnly && i % 2 === 0 ? a : b, seq))
  await until(() => recovered.every((c) => c.synced && c.balls.some((x) => !x.replay)))
  const next = Math.max(...recovered.map((c) => c.balls.at(-1).seq))
  await until(() => recovered.every((c) => c.balls.at(-1).seq >= next))
  console.log('Cross-instance resume', recovered.length, 'clients through sequence', next)
  check(
    recovered.every(
      (c, i) =>
        c.ws.readyState === WebSocket.OPEN &&
        c.balls.filter((v) => v.replay).length >= 2 &&
        c.balls.every((v, j) => v.seq === last[i] + j + 1 && v.replay !== v.afterSync),
    ),
    'replay finishes before live delivery on every reconnected socket',
  )
  if (!latencyOnly) {
    const snapshot = await state()
    const side = snapshot.sides.at(-1)
    const over = Math.floor(side.legal / 6) + 1 + Number(side.attempts > 0)
    const input = { innings: snapshot.innings, over, bucket: '6-10' }
    const choices = await Promise.all(
      [a, b, a, b].map((port) => post(port, root + '/predictions', input, token)),
    )
    check(
      choices.filter((x) => x.status === 200).length === 1 &&
        choices.filter((x) => x.status === 409).length === 3,
      'four simultaneous point-only entries, one acceptance',
    )
    await stop(producer)
    const before = await seq()
    await pause(3100)
    check(
      (await seq()) === before,
      'gateway stays read-only during producer loss, no automatic takeover',
    )
    await start(a, false, 500)
    await until(async () => (await seq()) > before)
    console.log('Operator restart', before, 'to', await seq())
    check(
      (await post(a, '/api/auth/login', credentials)).status === 200,
      'account persisted through restart',
    )
    const newFan = open(a, await seq())
    await until(async () => (await coll('leaderboard').countDocuments()) === 1)
    await until(() => newFan.events.includes('leaderboard') && fans[0].events.includes('leaderboard'))
    const ranks = await get(a, '/leaderboard')
    assert.deepEqual(ranks, await get(b, '/leaderboard'))
    const selection = await coll('predictions').findOne({})
    check(
      selection.status === 'settled' && ranks[0].count === 1 && ranks[0].points === selection.points,
      'one settlement persisted and live rankings agree across nodes after restart',
    )
    check((await post(b, root + '/predictions', input, token)).status === 409, 'late entry rejected')
    console.log('Waiting for automatic match transition at accelerated 500ms interval')
    await until(async () => (await state()).cycleId >= 2, 180000)
    const final = await coll('matchCycles').findOne({ cycleId: 1 })
    const n = final.final.seq
    await until(async () => (await coll('commentaries').countDocuments({ cycleId: 1 })) === n)
    const events = await balls
      .find({ seq: { $lte: n + 1 } })
      .sort({ seq: 1 })
      .toArray()
    assert.deepEqual(
      events.map((e) => e.seq),
      range(1, n + 1),
    )
    check(
      events[n].cycleId === 2 && events[n - 1].end && events[n].matchId === 'demo',
      'automatic cycle transition, continuous DB sequences 1..' + (n + 1),
    )
    for (let k = 1; k <= 2; k++) {
      const del = events.slice(0, n).filter((x) => x.innings === k)
      let runs = 0,
        w = 0,
        legal = 0
      for (const d of del) {
        runs += d.batRuns + d.extras
        w += +d.wicket
        legal += +!['wd', 'nb'].includes(d.extraType)
        assert.deepEqual([runs, w, legal], [d.score, d.wickets, d.legalBalls])
      }
      console.log(
        'Innings',
        k,
        'runs',
        runs,
        'wickets',
        w,
        'legal balls',
        legal,
        'deliveries',
        del.length,
      )
    }
    const [s1, s2] = final.final.sides
    const result =
      s2.runs > s1.runs
        ? 'won by ' + (10 - s2.wickets) + ' wickets'
        : s1.runs === s2.runs
          ? 'Match tied'
          : 'won by ' + (s1.runs - s2.runs) + ' runs'
    check(final.result.endsWith(result), 'aggregate result ' + final.result)
    const summaries = await coll('inningsSummaries').find({ cycleId: 1 }).toArray()
    check(
      summaries.length === 2 &&
        summaries.every((s) => s.highlights.length === 3) &&
        events
          .slice(0, n)
          .every((e) => e.commentary && !e.commentary.includes('\n') && e.source === 'Match data'),
      'one attributed factual fallback per ball, two three-line innings summaries',
    )
    check(
      (await get(a, '/balls?since=0')).balls.slice(0, n + 1).every((x, i) => x.seq === i + 1) &&
        fans[0].balls.slice(0, n + 1 - since).length === n + 1 - since &&
        fans[0].balls.every((x, i) => x.seq === since + 1 + i),
      'uninterrupted gateway feed across restart and rollover, REST recovery',
    )
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage({
      reducedMotion: 'reduce',
      viewport: { width: 390, height: 844 },
    })
    await page.goto(base(b) + '/archive/1/highlights')
    for (const s of summaries)
      for (const line of s.highlights)
        await page.getByText(line, { exact: true }).first().waitFor({ timeout: 7000 })
    await page.screenshot({ path: '../qa/evidence/highlights.png', fullPage: true })
    check(true, 'both summaries rendered from archive')
    await page.goto(base(b))
    const previous = page.getByRole('region', { name: 'Last match highlights' })
    await previous.locator('a[href="/archive/1/highlights"]').waitFor({ timeout: 12000 })
    const scores = await previous.locator('.previousResult').innerText()
    check([s1, s2].every((s) => scores.includes(s.runs + '/' + s.wickets)), 'home shows both archived scores')
    await page.screenshot({ path: '../qa/evidence/history.png', fullPage: true })
    await page.goto(base(b) + '/matches/completed')
    const resultRow = page.locator('a[href="/archive/1"]')
    await resultRow.getByText(final.result, { exact: true }).waitFor({ timeout: 12000 })
    check(
      (await get(b, '/fixtures')).length === 3 && await resultRow.isVisible(),
      'upcoming fixtures and latest result in Completed',
    )
  }
  if (issues.length) process.exitCode = 1
} finally {
  for (const c of clients) c.ws.terminate()
  await browser?.close()
  await mongoose.disconnect()
  redis?.disconnect()
  for (const c of children.reverse()) await stop(c)
  await mongo?.stop()
}
