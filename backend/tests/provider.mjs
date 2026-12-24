// Opt-in live check. Only the synthetic fixture and public sample question go to Gemini.
import '../src/config/env.ts'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { advance, initial } from '../src/simulator/engine.ts'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
for (const f of readdirSync('../frontend/dist/assets').filter((x) => x.endsWith('.js'))) {
  const text = readFileSync('../frontend/dist/assets/' + f, 'utf8')
  for (const field of [
    'GEMINI_API_KEY',
    'GEMINI_API_KEY_FALLBACK',
    'JWT_SECRET',
    'VAPID_PRIVATE_KEY',
  ]) {
    const v = process.env[field]
    if (v && text.includes(v)) throw Error('server secret present in client bundle')
  }
}
console.log('Client assets checked for configured secret values, none found')
const mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
Object.assign(process.env, { MONGODB_URI: mongo.getUri('provider'), REDIS_URL: '', VITEST: '1' })
const db = await import('../src/config/db.ts')
const { enrich, answer } = await import('../src/services/ai/match.ts')
const { history, state } = await import('../src/services/cricket/match.ts')
const call = globalThis.fetch
let attempts = []
globalThis.fetch = async (...args) => {
  try {
    const res = await call(...args)
    attempts.push(res.status)
    return res
  } catch (e) {
    attempts.push(e.name)
    throw e
  }
}
try {
  await db.connect()
  let m = initial()
  const rows = []
  for (const outcome of [4, 6, 1, 0, 0, 0, ...Array(10).fill('W')]) {
    const e = advance(m, outcome)
    m = e.match
    rows.push(e.ball)
  }
  await db.Delivery.insertMany(rows)
  await db.Game.create({ id: 'demo', state: m, version: m.version, nextAt: 0 })
  const snapshot = await state(),
    stored = await history(snapshot),
    last = stored.at(-1)
  const question = 'How many runs has the batting side put on the board?'
  const reply = await answer(question, snapshot, stored)
  console.log('Gemini question classification, HTTP responses', attempts, 'answer:', reply)
  const grounded = attempts.includes(200) && reply.includes(last.score + '/' + last.wickets)
  console.log('Classification matched MongoDB:', grounded)
  const events = []
  const publish = async (e) => {
    events.push(e.type)
  }
  for (const ball of [last, stored[0]]) {
    attempts = []
    try {
      await enrich(ball, snapshot, publish)
    } catch {
      await enrich(ball, snapshot, publish, true)
    }
    const comment = await db.Comment.findOne({ seq: ball.seq })
    console.log('Sequence', ball.seq, 'provider HTTP', attempts, 'source', comment.source, comment.text)
    assert.equal((await db.Delivery.findOne({ seq: ball.seq })).commentary, comment.text)
  }
  const summary = await db.Summary.findOne({ seq: last.seq })
  assert.equal(summary.highlights.length, 3)
  const top = snapshot.players[0].slice().sort((a, b) => b.runs - a.runs)[0]
  const bowler = snapshot.players[1]
    .slice()
    .sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded)[0]
  assert(summary.highlights[0].includes(last.score + '/' + last.wickets))
  assert(summary.highlights[1].includes(top.name) && summary.highlights[1].includes(String(top.runs)))
  assert(
    summary.highlights[2].includes(bowler.name) &&
      summary.highlights[2].includes(String(bowler.wickets)),
  )
  console.log('Three verified stored highlights', summary.source, summary.highlights, events)
  if (
    !grounded ||
    summary.source !== 'Gemini' ||
    (await db.Comment.countDocuments({ source: 'Gemini' })) !== 2
  )
    process.exitCode = 1
} finally {
  await db.disconnect()
  await mongo.stop()
}
