import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const baseURL = 'http://127.0.0.1:5000'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  const frames = []
  const errors = []
  p.on('pageerror', (e) => errors.push(e.name))
  p.on('websocket', (ws) =>
    ws.on('framereceived', (f) => {
      const e = JSON.parse(f.payload)
      if (e.type === 'ball' && !e.replay) frames.push(e.seq)
    }),
  )
  const health = await (await p.request.get('/api/health')).json()
  assert.deepEqual(health, { status: 'ok' })
  console.log('Local build HTTP health', health)
  await p.goto('/analytics')
  await p.locator('.hero .on').waitFor()
  await p.locator('.charts').first().waitFor()
  await p.screenshot({ path: '../qa/evidence/local-analytics.png' })
  await p.getByRole('button', { name: 'Match AI' }).click()
  const response = p.waitForResponse((r) => r.url().endsWith('/ask'))
  await p.getByText('Current score?').click()
  const body = await (await response).json()
  await p.locator('.answer').first().waitFor()
  const rows = await (await p.request.get('/api/matches/demo/balls?since=' + (body.seq - 1))).json()
  const saved = rows.balls[0]
  assert.equal(saved.seq, body.seq)
  assert(body.answer.includes(saved.score + '/' + saved.wickets))
  console.log('Answer vs stored ball', body.seq, body.answer)
  await p.keyboard.press('Escape')
  await p.goto('/fans')
  const field = p.getByLabel('Message', { exact: true })
  await field.fill('Great catch!')
  assert.equal(await field.inputValue(), 'Great catch!')
  console.log('Local editable composer verified without submission')
  await p.locator('.hero .on').waitFor()
  const start = Date.now()
  while (frames.length < 5 && Date.now() - start < 18000) await delay(150)
  assert(frames.length >= 5)
  await delay(5500)
  const replay = await (await p.request.get('/api/matches/demo/balls?since=' + (frames[0] - 1))).json()
  console.log(
    'Recent live sequences and commentary sources',
    replay.balls.map((x) => [x.seq, x.source]),
  )
  await p.goto('/commentary')
  await p.locator('.feed article p').first().waitFor()
  const stored = await (await p.request.get('/api/matches/demo/snapshot')).json()
  const rowsInView = await p
    .locator('.feed article')
    .evaluateAll((nodes) =>
      nodes.map((n) => [n.querySelector('code').textContent, n.querySelector('p').textContent]),
    )
  const verified = rowsInView.filter(([label, line]) =>
    stored.balls.some((b) => b.label === label && b.commentary === line),
  )
  console.log(
    'Visible feed records with persisted label and matching commentary',
    verified.length,
    'of',
    rowsInView.length,
  )
  assert(verified.length >= Math.min(3, rowsInView.length))
  await p.locator('.feed').scrollIntoViewIfNeeded()
  await p.screenshot({ path: '../qa/evidence/local-commentary.png' })
  console.log('Browser JS errors', errors)
  assert(!errors.length)
} finally {
  await browser.close()
}
