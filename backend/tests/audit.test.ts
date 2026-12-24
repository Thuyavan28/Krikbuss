import { beforeAll, afterAll, test, expect, vi } from 'vitest'
import request from 'supertest'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { api } from '../src/routes/api.ts'
import {
  User,
  Game,
  Delivery,
  Cycle,
  connect,
  disconnect,
  secret,
  Rank,
  Pick,
  Comment,
  Chat,
} from '../src/config/db.ts'
import { init, points, tick, state } from '../src/services/cricket/match.ts'
import { initial, advance } from '../src/simulator/engine.ts'
import { enrich } from '../src/services/ai/match.ts'
import { buckets, current, rate } from '../../shared/model.ts'

let db: MongoMemoryReplSet
const root = '/api/matches/demo'
const publish = vi.fn(async (_: any) => {})
const http = request(api(publish, async () => ({})))
const credentials = { name: 'Test Fan', email: 'test@example.com', password: 'test-password' }
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
  process.env.MONGODB_URI = db.getUri('audit')
  await connect()
  await init()
})
afterAll(async () => {
  await disconnect()
  await db.stop()
})

test('contract samples, bcrypt storage, JWT identity and restricted operations', async () => {
  const signup = (await http.post('/api/auth/signup').send(credentials).expect(200)).body
  const stored = await User.findById(signup.user.id)
  expect(Object.keys(signup).sort()).toEqual(['token', 'user'])
  expect(stored.password).toBeUndefined()
  expect(await bcrypt.compare(credentials.password, stored.passwordHash)).toBe(true)
  expect(bcrypt.getRounds(stored.passwordHash)).toBeGreaterThanOrEqual(10)
  const result = (
    await http
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password })
      .expect(200)
  ).body
  expect(result.user).toEqual(signup.user)
  expect(result.user).not.toHaveProperty('passwordHash')
  const claims = jwt.verify(result.token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload
  expect(claims.sub).toEqual(signup.user.id)
  expect(claims.exp).toBeGreaterThan(Date.now() / 1000)
  for (const path of ['/chat', '/simulate', '/predictions'])
    await http
      .post(root + path)
      .send({})
      .expect(401)
  await http
    .post(root + '/simulate')
    .set('Authorization', 'Bearer ' + result.token)
    .expect(403)
  await http.get(root + '/balls?since=0').expect(200, { balls: [] })
})
test('all nine point combinations and bucket edges', () => {
  expect(buckets).toEqual(['0-5', '6-10', '11+'])
  expect(buckets.map((x) => [0, 5, 6, 10, 11, 12].map((n) => points(x, n)))).toEqual([
    [10, 10, 3, 3, 0, 0],
    [3, 3, 10, 10, 3, 3],
    [0, 0, 3, 3, 10, 10],
  ])
})
test('over 5 exact payload, illegal first delivery closes entries, concurrent settlement counted once', async () => {
  let m = initial()
  for (let i = 0; i < 24; i++) m = advance(m, 0).match
  const save = async () => Game.updateOne({ id: 'demo' }, { $set: { state: m, version: m.version } })
  await save()
  const session = async (name: string) =>
    'Bearer ' +
    (
      await http
        .post('/api/auth/signup')
        .send({ ...credentials, name, email: name + '@example.com' })
        .expect(200)
    ).body.token
  const fan = await session('Alice'),
    late = await session('Basil')
  const submit = (auth: string) =>
    http
      .post(root + '/predictions')
      .set('Authorization', auth)
      .send({ innings: 1, over: 5, bucket: '6-10' })
  await submit(fan).expect(200)
  m = advance(m, 'wd').match
  await save()
  await submit(late).expect(409)
  for (let i = 0; i < 5; i++) m = advance(m, 1).match
  await save()
  await Promise.all([tick(true), tick(true)])
  for (let i = 0; i < 10 && !(await Rank.countDocuments()); i++) await tick(true)
  const ranks = (await http.get(root + '/leaderboard').expect(200)).body
  expect(ranks).toHaveLength(1)
  const p = await Pick.findOne()
  expect(p.status).toBe('settled')
  expect(p.runs).toBeGreaterThanOrEqual(6)
  expect(ranks[0]).toMatchObject({ count: 1, points: points(p.bucket, p.runs) })
})
test('five approved chat messages, sixth throttled and no unreviewed publication', async () => {
  const auth = 'Bearer ' + (await http.post('/api/auth/login').send(credentials)).body.token
  const send = (text: string) =>
    http
      .post(root + '/chat')
      .set('Authorization', auth)
      .send({ text })
  vi.stubEnv('GEMINI_MODEL', 'fixture')
  vi.stubEnv('GEMINI_API_KEY', 'fixture')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text: '"approve"' }] } }] })),
  )
  try {
    for (const text of [
      'Great batting performance!',
      'What a shot',
      'Great stop',
      'Good work',
      'Well played',
    ])
      await send(text).expect(200)
    const sixth = await send('One more').expect(429)
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThan(0)
    expect(await Chat.countDocuments({ matchId: 'demo' })).toBe(5)
    expect(publish.mock.calls.filter(([x]) => x.type === 'chat')).toHaveLength(5)
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
test('eight audit questions checked against a MongoDB chase with prior history', async () => {
  let m = initial(100, 2)
  const rows = []
  for (const o of [6, 6, 4, ...Array(10).fill('W'), 1, 4, 0, 0, 0, 0, 'W']) {
    const e = advance(m, o)
    m = e.match
    rows.push(e.ball)
  }
  await Delivery.insertMany(rows)
  await Cycle.create({ cycleId: 1, matchId: 'demo', result: 'Match tied' })
  await Game.updateOne({ id: 'demo' }, { $set: { state: m, version: m.version } })
  const saved = await state(),
    innings = current(saved)
  const stored = await Delivery.find({ cycleId: 2, innings: 2 }).sort({ seq: 1 })
  const top = saved.players.flat().sort((a, b) => b.runs - a.runs)[0]
  const cases: [string, string[]][] = [
    ['What is the current score?', [innings.runs + '/' + innings.wickets]],
    ['Who is the leading run scorer?', [top.name, top.runs + ' runs']],
    ['How many wickets have fallen?', [innings.wickets + ' wicket']],
    ['Who scored the most runs in the previous over?', [stored[1].batter, '4 runs']],
    ['What is the current run rate?', [rate(innings.runs, innings.legal)]],
    ['How many runs are required to win?', [saved.target - innings.runs + ' needed']],
    ['What happened during the last six deliveries?', stored.slice(-6).map((b) => b.label)],
    ['Who won a match that has not happened yet?', ['unavailable']],
  ]
  for (const [question, expected] of cases) {
    const { body } = await http
      .post(root + '/ask')
      .send({ question })
      .expect(200)
    console.log(question, body.answer)
    expect(body).toMatchObject({ seq: saved.seq, cycleId: 2 })
    for (const value of expected) expect.soft(body.answer, question).toContain(value)
  }
  const last = rows.at(-1)!
  await enrich(last, m, publish)
  await enrich(last, m, publish)
  expect(await Comment.countDocuments({ seq: last.seq })).toBe(1)
  const finish = rows.find((b) => b.end)!
  const highlights = vi.fn(async () =>
    Response.json({ candidates: [{ content: { parts: [{ text: '"1"' }] } }] }),
  )
  vi.stubEnv('GEMINI_MODEL', 'fixture')
  vi.stubEnv('GEMINI_API_KEY', 'fixture')
  vi.stubGlobal('fetch', highlights)
  try {
    // Reconstruct the first innings checkpoint for the end-of-innings job.
    let finished = initial(100, 2)
    for (const o of [6, 6, 4, ...Array(10).fill('W')]) finished = advance(finished, o).match
    await enrich(finish, finished, publish)
    expect(highlights).toHaveBeenCalledTimes(1)
    const summary = publish.mock.calls.at(-1)![0]
    expect(summary.type).toBe('innings-summary')
    expect(summary.highlights).toHaveLength(3)
    expect(summary.highlights[0]).toContain('16/10')
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
