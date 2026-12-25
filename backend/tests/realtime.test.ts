import { test, expect, afterAll, beforeAll, vi } from 'vitest'
import { createServer } from 'node:http'
import { WebSocket } from 'ws'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { setTimeout as delay } from 'node:timers/promises'
import { hub } from '../src/websocket/hub.ts'
import {
  connect,
  disconnect,
  redis,
  Outbox,
  Rank,
  Delivery,
  canBatchCollections,
} from '../src/config/db.ts'
import { init, tick, state, predict, points } from '../src/services/cricket/match.ts'
let mongo: MongoMemoryReplSet
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
  process.env.MONGODB_URI = mongo.getUri('test')
  await connect()
  await init()
})
afterAll(async () => {
  await disconnect()
  await mongo.stop()
})
test('50 ordered clients, live during replay and restart', async () => {
  const servers = [createServer(), createServer()]
  const hubs = await Promise.all(servers.map((s) => hub(s, [])))
  const urls = await Promise.all(
    servers.map(async (s) => {
      s.listen(0, '127.0.0.1')
      await once(s, 'listening')
      return 'ws://127.0.0.1:' + (s.address() as any).port + '/ws?matchId=demo&since='
    }),
  )
  const delays: number[] = []
  let binaryFrames = 0
  let serializations = 0
  let probes = 0
  const open = (k: number, since = 0) => {
    const ws = new WebSocket(urls[redis ? k % 2 : 0] + since),
      seen: number[] = []
    ws.on('message', (raw, isBinary) => {
      if (isBinary) binaryFrames++
      const e = JSON.parse(String(raw))
      if (e.type === 'probe') probes++
      if (e.type === 'ball') {
        seen.push(e.seq)
        if (!e.replay) delays.push(Date.now() - e.ball.at)
      }
    })
    return { ws, seen }
  }
  const clients = Array.from({ length: 50 }, (_, k) => open(k))
  await Promise.all(clients.map((c) => once(c.ws, 'open')))
  await delay(150)
  await hubs[0].publish({
    type: 'probe',
    toJSON() {
      serializations++
      return { type: 'probe' }
    },
  })
  const play = async () => {
    const e = await tick(true)
    await hubs[0].publish(e)
  }
  for (let k = 0; k < 6; k++) {
    await play()
    await delay(100)
  }
  const worst = Math.max(...delays)
  console.log({ redis: !!redis, receipts: delays.length, worst })
  clients[0].ws.terminate()
  await play()
  await play()
  const recovered = open(1, 6)
  await once(recovered.ws, 'open')
  await play()
  await delay(250)
  for (const c of clients) c.ws.terminate()
  recovered.ws.terminate()
  for (const h of hubs) await h.close()
  for (const s of servers) s.close()
  expect(probes).toBe(50)
  expect(serializations).toBe(1)
  expect(binaryFrames).toBe(0)
  expect(delays.length).toBeGreaterThanOrEqual(447)
  expect(worst).toBeLessThan(1000)
  for (const c of clients.slice(1)) expect(c.seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  expect(recovered.seen).toEqual([7, 8, 9])
  await init()
  expect((await state()).seq).toBe(9)
  expect(await Outbox.countDocuments()).toBe(9)
})
test('a failed outbox insert rolls back the entire batched delivery', async () => {
  expect(canBatchCollections).toBe(true)
  const before = await state()
  const key = { matchId: before.id, seq: before.seq + 1 }
  const blocker = await Outbox.create({ ...key, payload: {} })
  try {
    await expect(tick(true)).rejects.toThrow()
    expect(await state()).toEqual(before)
    expect(await Delivery.countDocuments(key)).toBe(0)
  } finally {
    await blocker.deleteOne()
  }
})
test('scoring and prediction races', async () => {
  expect([points('0-5', 4), points('0-5', 7), points('0-5', 11)]).toEqual([10, 3, 0])
  const m = await state(),
    { upcoming } = await import('../../shared/model.ts')
  const input = { innings: 1, over: upcoming(m), bucket: '6-10' as const }
  const submit = () => predict({ name: 'Test', id: 'test', role: 'fan' }, input)
  const results = await Promise.allSettled([submit(), submit()])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  for (let n = 0; n < 22; n++) {
    const e = await tick(true)
    if (e?.ball.overEnd && e.ball.over === input.over) break
  }
  await expect(submit()).rejects.toThrow('locked')
  expect(await Rank.countDocuments()).toBe(1)
})
test('fresh process resumes existing MongoDB state', async () => {
  const before = await state()
  const run = promisify(execFile)
  await run(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `
 import {connect,disconnect} from './src/config/db.ts'
 import {init,tick} from './src/services/cricket/match.ts'
 await connect();await init();await tick(true);await disconnect()
 `,
    ],
    { env: { ...process.env, REDIS_URL: '' }, timeout: 20000 },
  )
  const after = await state()
  expect(after.seq).toBe(before.seq + 1)
  expect(after.cycleId).toBe(before.cycleId)
})

test('a late broadcast and a missed heartbeat update recover on the original socket', async () => {
  const server = createServer()
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const room = await hub(server, [])
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const start = (await state()).seq
  const ws = new WebSocket(
    'ws://127.0.0.1:' + (server.address() as any).port + '/ws?matchId=demo&since=' + start,
  )
  const received: number[] = []
  const sync: number[] = []
  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw))
    if (msg.type === 'ball') received.push(msg.seq)
    if (msg.type === 'sync') sync.push(msg.seq)
  })
  try {
    await once(ws, 'message')
    const delayed = await tick(true)
    await delay(1100)
    await vi.advanceTimersByTimeAsync(20000)
    await expect.poll(() => sync.at(-1)).toBe(start + 1)
    await room.publish(delayed)
    await tick(true) // publication lost between Redis subscribers
    await room.publish(await tick(true))
    await expect.poll(() => sync.at(-1)).toBe(start + 3)
    await room.publish(await tick(true))
    await expect.poll(() => received.at(-1)).toBe(start + 4)
    expect(received).toEqual([start + 1, start + 2, start + 3, start + 4])
    expect(ws.readyState).toBe(WebSocket.OPEN)
  } finally {
    ws.terminate()
    await room.close()
    server.close()
    vi.useRealTimers()
  }
})
