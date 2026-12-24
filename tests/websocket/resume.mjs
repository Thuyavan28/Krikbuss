import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { socketOrigin } from '../../frontend/src/config/origin.ts'

// Disconnect through two deliveries, then verify that sync follows an ordered replay.
export async function verifyResume(origin) {
  const latest = async () => (await (await fetch(origin + '/api/matches')).json())[0].seq
  const since = await latest()
  for (let n = 0; n < 60 && (await latest()) < since + 2; n++) await pause(200)
  const url = new URL(socketOrigin(origin))
  url.searchParams.set('matchId', 'demo')
  url.searchParams.set('since', String(since))
  const socket = new WebSocket(url)
  const messages = []
  try {
    await new Promise((done, reject) => {
      const timer = setTimeout(() => reject(Error('No sync frame')), 12000)
      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data)
        if (msg.type === 'ball' || msg.type === 'sync') messages.push(msg)
        if (msg.type === 'sync') {
          clearTimeout(timer)
          done()
        }
      }
      socket.onerror = () => {
        clearTimeout(timer)
        reject(Error('Feed connection failed'))
      }
    })
  } finally {
    socket.close()
  }
  const last = messages.pop()
  assert(last.seq >= since + 2)
  assert(messages.every((m) => m.replay))
  assert.deepEqual(
    messages.map((m) => m.seq),
    Array.from({ length: last.seq - since }, (_, i) => since + i + 1),
  )
}
