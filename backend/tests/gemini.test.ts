import { test, expect, vi, beforeEach, afterEach } from 'vitest'
import { choose, ready, moderationStatus } from '../src/config/gemini.ts'
import { moderate } from '../src/services/ai/match.ts'

vi.hoisted(() => {
  process.env.REDIS_URL = ''
})
const send = vi.fn()
const result = (answer: string) =>
  Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(answer) }] } }],
  })
const selected = () => send.mock.calls.map(([, init]) => init.headers['x-goog-api-key'])
beforeEach((ctx) => {
  vi.stubEnv('GEMINI_API_KEY', 'first-' + ctx.task.id)
  vi.stubEnv('GEMINI_API_KEY_FALLBACK', 'second-' + ctx.task.id)
  vi.stubEnv('GEMINI_MODEL', 'test')
  vi.stubGlobal('fetch', send.mockReset())
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
test('primary success needs one call and keeps credentials in headers', async () => {
  send.mockResolvedValueOnce(result('approved'))
  expect(await choose('test', 'safe', ['approved'])).toBe('approved')
  expect(selected()).toEqual([process.env.GEMINI_API_KEY])
  const [url, init] = send.mock.calls[0]
  expect(url + init.body).not.toContain(process.env.GEMINI_API_KEY!)
  expect(init.redirect).toBe('error')
})
test.each([401, 403, 429, 503])(
  'service failure %i retries once and cools down the failed key',
  async (status) => {
    vi.useFakeTimers()
    const first = process.env.GEMINI_API_KEY,
      second = process.env.GEMINI_API_KEY_FALLBACK
    send
      .mockResolvedValueOnce(new Response(null, { status, headers: { 'Retry-After': '30' } }))
      .mockImplementation(async () => result('approve'))
    await moderate('Great shot!')
    await moderate('Good bowling')
    expect(selected()).toEqual([first, second, second])
    vi.advanceTimersByTime(301000)
    await moderate('Nice work')
    expect(selected().at(-1)).toBe(first)
  },
)
test('invalid payload and network timeout fail closed, then recover', async () => {
  vi.useFakeTimers()
  send
    .mockResolvedValueOnce(result('unverified'))
    .mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
  await expect(moderate('What a match')).rejects.toMatchObject({ status: 503 })
  expect(ready()).toBe(false)
  await expect(moderate('Another message')).rejects.toMatchObject({ status: 503 })
  expect(send).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(6000)
  expect(ready()).toBe(true)
})
test('a rejection or safety block never triggers a second vote', async () => {
  send
    .mockResolvedValueOnce(result('reject'))
    .mockResolvedValueOnce(Response.json({ promptFeedback: { blockReason: 'SAFETY' } }))
    .mockResolvedValueOnce(Response.json({ candidates: [{ finishReason: 'PROHIBITED_CONTENT' }] }))
  for (let n = 0; n < 3; n++)
    await expect(moderate('A test message')).rejects.toMatchObject({ status: 422 })
  expect(selected()).toEqual(Array(3).fill(process.env.GEMINI_API_KEY))
})
test('backup works alone, duplicate keys are attempted only once', async () => {
  vi.stubEnv('GEMINI_API_KEY', '')
  send.mockResolvedValueOnce(result('approve'))
  await moderate('Nice catch')
  expect(selected()).toEqual([process.env.GEMINI_API_KEY_FALLBACK])
  vi.stubEnv('GEMINI_API_KEY', process.env.GEMINI_API_KEY_FALLBACK!)
  send.mockRejectedValueOnce(Error('network failure'))
  await expect(moderate('A good ball')).rejects.toMatchObject({ status: 503 })
  expect(send).toHaveBeenCalledTimes(2)
})

test('background timeouts do not suppress chat, but rate limits apply across purposes', async () => {
  send.mockRejectedValueOnce(new Error('timeout')).mockRejectedValueOnce(new Error('timeout'))
  await expect(choose('test', 'ball', ['dot'], 'commentary')).rejects.toThrow('Provider unavailable')
  expect(ready()).toBe(true)
  send.mockResolvedValueOnce(result('approve'))
  await moderate('Good bowling')
  send.mockImplementation(async () => new Response(null, { status: 429 }))
  await expect(choose('test', 'q', ['score'], 'match')).rejects.toThrow('Provider unavailable')
  expect(ready()).toBe(false)
  await expect(moderate('Good bowling')).rejects.toMatchObject({ status: 503 })
  expect(send).toHaveBeenCalledTimes(5)
})

test('daily match quota does not interrupt the dedicated Fan Zone model', async () => {
  vi.useFakeTimers()
  vi.stubEnv('GEMINI_MODERATION_MODEL', 'chat-model')
  send.mockImplementation(async (url: string) =>
    url.includes('chat-model')
      ? result('approve')
      : Response.json({ error: { details: [{ retryDelay: '79500s' }] } }, { status: 429 }),
  )
  await expect(choose('test', 'ball', ['dot'], 'commentary')).rejects.toThrow('Provider unavailable')
  expect(ready()).toBe(true)
  await moderate('Good bowling')
  expect(send.mock.calls[2][0]).toContain('/chat-model:generateContent')
  vi.advanceTimersByTime(3600000)
  await expect(choose('test', 'ball', ['dot'], 'commentary')).rejects.toThrow('Provider unavailable')
  expect(send).toHaveBeenCalledTimes(3)
  vi.stubEnv('GEMINI_MODERATION_MODEL', '')
  expect(moderationStatus()).toBe('quota')
  vi.advanceTimersByTime(79500000)
  expect(moderationStatus()).toBe('ready')
})
