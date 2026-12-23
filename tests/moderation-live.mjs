import '../backend/src/env.ts'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import assert from 'node:assert/strict'
const db = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
Object.assign(process.env, { MONGODB_URI: db.getUri('smoke'), REDIS_URL: '', VITEST: '1' })
const { connect, disconnect, Chat } = await import('../backend/src/db.ts')
const { api } = await import('../backend/src/app.ts')
const original = globalThis.fetch
const calls = []
try {
  await connect()
  const events = []
  const app = request(
    api(
      async (e) => {
        events.push(e)
      },
      async () => ({}),
    ),
  )
  const session = await app
    .post('/api/auth/signup')
    .send({ name: 'Validation Fan', email: 'smoke@example.org', password: randomUUID() })
    .expect(200)
  globalThis.fetch = async (...args) => {
    try {
      const res = await original(...args)
      calls.push(res.status)
      return res
    } catch (e) {
      calls.push(e.name)
      throw e
    }
  }
  const send = (text) =>
    app
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer ' + session.body.token)
      .send({ text })
  const response = await send('Great batting performance!')
  const block = await send('you idiot')
  const stored = await Chat.countDocuments({ matchId: 'demo' })
  console.log(
    'Real moderation provider responses',
    calls,
    'safe status',
    response.status,
    'abuse status',
    block.status,
    'stored',
    stored,
    'published',
    events.length,
  )
  assert.equal(block.status, 422)
  assert.equal(stored, response.status === 200 ? 1 : 0)
  assert.equal(events.length, stored)
  if (response.status !== 200) process.exitCode = 1
} finally {
  await disconnect()
  await db.stop()
}
