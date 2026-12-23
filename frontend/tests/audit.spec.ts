import { test, expect, chromium, firefox, webkit } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
const dir = '../qa/evidence'
mkdirSync(dir, { recursive: true })
test('audit WCAG A and AA, navigation, forms and responsive pages', async ({ page: p }) => {
  test.setTimeout(180000)
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  const scans: any[] = []
  const scan = async (name: string) => {
    const result = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    scans.push({
      name,
      passed: result.passes.length,
      needsReview: result.incomplete.map((x) => x.id),
      violations: result.violations.map((x) => ({
        id: x.id,
        impact: x.impact,
        count: x.nodes.length,
        examples: x.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
      })),
    })
    console.log(
      name,
      'violations',
      result.violations.map((v) => v.id + ' x' + v.nodes.length).join(',') || 'none',
    )
    writeFileSync(dir + '/axe.json', JSON.stringify(scans, null, 2))
    await p.screenshot({ path: dir + '/' + name + '.png' })
  }
  for (const route of [
    '',
    'live',
    'scorecard',
    'commentary',
    'analytics',
    'lineups',
    'predictions',
    'leaderboard',
    'fans',
  ]) {
    const width = ['analytics', 'scorecard', 'lineups'].includes(route) ? 1440 : 390
    await p.setViewportSize({ width, height: 844 })
    await p.goto('/' + route)
    await expect(p.locator(route ? '.hero .on' : '.gameCard').first()).toBeVisible()
    if (route === 'analytics') await p.locator('.charts').first().waitFor()
    if (route === 'fans') await expect(p.getByLabel('Message', { exact: true })).toBeEditable()
    await scan(route || 'home')
    for (const w of [320, 375, 390, 768, 1024, 1440, 1920]) {
      await p.setViewportSize({ width: w, height: 844 })
      await expect
        .soft(p.locator('html'), route + ' ' + w)
        .toHaveJSProperty('scrollWidth', w, { timeout: 800 })
    }
  }
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.locator('.login').click()
  await p.getByRole('dialog').waitFor()
  await scan('login')
  await p.keyboard.press('Escape')
  await expect(p.locator('.login')).toBeFocused()
  await p.emulateMedia({ colorScheme: 'dark' })
  await p.getByRole('button', { name: 'Match AI' }).click()
  await p.getByLabel('Question', { exact: true }).waitFor()
  await scan('assistant')
  await p.keyboard.press('Escape')
  await scan('fans-dark')
  expect(errors).toEqual([])
  expect(scans.filter((s) => s.violations.length).map((x) => x.name)).toEqual([])
})
test('audit voice permissions, transcript editing, submission and unsupported fallback', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    class Rec {
      onstart?: () => void
      onend?: () => void
      onresult?: (event: any) => void
      onerror?: () => void
      start() {
        this.onstart?.()
        if (!sessionStorage.heard) {
          sessionStorage.heard = '1'
          this.onerror?.()
        } else this.onresult?.({ results: [[{ transcript: 'current score' }]] })
        this.onend?.()
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Rec })
  })
  await p.goto('/live')
  await p.locator('.hero .on').waitFor()
  await p.getByRole('button', { name: 'Match AI' }).click()
  const mic = p.getByLabel('Voice input')
  await mic.click()
  await expect(p.getByText(/Check microphone access/)).toBeVisible()
  await mic.click()
  const field = p.getByLabel('Question', { exact: true })
  await expect(field).toHaveValue('current score')
  await field.fill('What is the current score?')
  await p.getByLabel('Send question').click()
  await expect(p.locator('.answer')).toContainText('overs')
  await p.addInitScript(() =>
    Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined }),
  )
  await p.reload()
  await p.getByRole('button', { name: 'Match AI' }).click()
  await expect(p.getByText(/Voice input is unavailable/)).toBeVisible()
  await expect(field).toBeEditable()
})
test('audit manifest and stored preferences', async ({ baseURL }) => {
  const ctx = await chromium.launchPersistentContext('', { baseURL, reducedMotion: 'reduce' })
  try {
    const p = await ctx.newPage()
    await p.goto('/live')
    await p.locator('.hero .on').waitFor()
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    const manifest = await (await p.request.get('/manifest.webmanifest')).json()
    expect(manifest).toMatchObject({ name: 'Krikbuzz Live', display: 'standalone', start_url: '/' })
    for (const icon of manifest.icons) {
      const dims = await p.evaluate(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalWidth + 'x' + img.naturalHeight
      }, icon.src)
      expect(dims).toBe(icon.sizes)
    }
    const cdp = await p.context().newCDPSession(p)
    const errors = await cdp.send('Page.getInstallabilityErrors')
    console.log('manifest installability', JSON.stringify(errors))
    expect(errors.installabilityErrors).toEqual([])
    await p.getByRole('button', { name: 'Notifications' }).click()
    const alerts = p.getByRole('checkbox', { name: 'In-app wicket alerts' })
    await alerts.uncheck()
    await p.reload()
    await p.getByRole('button', { name: 'Notifications' }).click()
    await expect(alerts).not.toBeChecked()
  } finally {
    await ctx.close()
  }
})
test('audit loading, unavailable history and empty chat', async ({ page: p }) => {
  let resume!: () => void
  const gate = new Promise<void>((r) => (resume = r))
  await p.route('**/snapshot', async (r) => {
    await gate
    await r.continue()
  })
  await p.goto('/scorecard')
  await expect(p.getByText('Loading scorecard')).toBeVisible()
  resume()
  await expect(p.locator('.scorecard')).toBeVisible()
  await p.route('**/chat', (r) =>
    r.fulfill({ status: 503, json: { error: 'History temporarily unavailable' } }),
  )
  await p.goto('/fans')
  await expect(p.getByText('Messages unavailable')).toBeVisible({ timeout: 14000 })
  await p.unroute('**/chat')
  await p.reload()
  await expect(p.getByText('No messages yet.')).toBeVisible()
})
for (const engine of [chromium, firefox, webkit])
  test('audit ' + engine.name() + ' browser smoke', async ({ baseURL }) => {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({
        baseURL,
        viewport: { width: 375, height: 812 },
        reducedMotion: 'reduce',
      })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('/scorecard')
      await expect(page.locator('.hero .on')).toBeVisible({ timeout: 14000 })
      await expect(page.locator('.scorecard')).toBeVisible()
      await page.getByRole('button', { name: 'Match AI' }).click()
      await page.getByText('Current score?').click()
      await expect(page.locator('.answer')).toContainText('overs')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(errors).toEqual([])
    } finally {
      await browser.close()
    }
  })

test('audit eight questions in the live browser and safe refusal', async ({ page: p }) => {
  await p.goto('/live')
  await p.locator('.hero .on').waitFor()
  await p.getByRole('button', { name: 'Match AI' }).click()
  const input = p.getByLabel('Question', { exact: true })
  for (const question of [
    'What is the current score?',
    'Who is the leading run scorer?',
    'How many wickets have fallen?',
    'Who scored the most runs in the previous over?',
    'What is the current run rate?',
    'How many runs are required to win?',
    'What happened during the last six deliveries?',
    'Who won a match that has not happened yet?',
  ]) {
    await input.fill(question)
    const response = p.waitForResponse((r) => r.url().endsWith('/ask'))
    await p.getByLabel('Send question').click()
    const data = await (await response).json()
    expect(data.seq).toBeGreaterThan(0)
    await expect(p.locator('.answer').first()).toContainText(data.answer)
    if (question.includes('not happened')) expect(data.answer).toContain('unavailable')
  }
  await p.screenshot({ path: dir + '/answers.png' })
})

test('audit permission denial and notification recovery message', async ({ page: p, context }) => {
  const cdp = await context.newCDPSession(p)
  await cdp.send('Browser.setPermission', {
    permission: { name: 'notifications' },
    setting: 'denied',
    origin: 'http://127.0.0.1:4181',
  })
  await p.goto('/live')
  await p.locator('.hero .on').waitFor()
  await p.getByRole('button', { name: 'Notifications' }).click()
  await p.getByText('Enable wicket push').click()
  await p.getByRole('button', { name: 'Allow notifications' }).click()
  await expect(p.getByText(/Allow notifications in browser settings/)).toBeVisible()
  await p.screenshot({ path: dir + '/notification-denied.png' })
})

test('audit browser sends stored sequence and applies ordered replay after offline reload', async ({
  page: p,
  context,
}) => {
  const urls: string[] = []
  const frames: any[] = []
  p.on('websocket', (ws) => {
    urls.push(ws.url())
    ws.on('framereceived', (frame) => frames.push(JSON.parse(String(frame.payload))))
  })
  await p.goto('/scorecard')
  await p.locator('.hero .on').waitFor()
  await expect
    .poll(() => frames.filter((x) => x.type === 'ball' && !x.replay).length)
    .toBeGreaterThan(0)
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await p.reload()
  await expect(p.locator('.banner')).toContainText('Offline')
  const bounds = await p.locator('.banner').boundingBox()
  const header = await p.locator('header').first().boundingBox()
  expect(bounds!.y).toBeGreaterThanOrEqual(header!.y + header!.height)
  const since = frames.filter((x) => x.type === 'ball').at(-1).seq
  await p.screenshot({ path: dir + '/offline.png' })
  await p.waitForTimeout(4000)
  frames.length = 0
  await context.setOffline(false)
  await expect(p.locator('.hero .on')).toBeVisible({ timeout: 12000 })
  await expect
    .poll(() => frames.filter((x) => x.type === 'ball' && !x.replay).length)
    .toBeGreaterThan(0)
  const addresses = urls.map((u) => Number(new URL(u).searchParams.get('since')))
  const ids = frames.filter((x) => x.type === 'ball').map((x) => x.seq)
  console.log('Browser WS since', addresses, 'before outage', since, 'after outage', ids)
  expect(addresses.at(-1)).toBe(since)
  expect(frames.some((x) => x.replay)).toBe(true)
  expect(ids).toEqual(ids.map((_, i) => since + 1 + i))
})

test('audit a settled points entry appears on an open leaderboard', async ({ page: p }) => {
  test.setTimeout(80000)
  await p.goto('/leaderboard')
  await p.locator('.hero .on').waitFor()
  const signup = await p.request.post('/api/auth/signup', {
    data: { name: 'Audit Viewer', email: 'viewer@example.org', password: 'ViewerPass123' },
  })
  expect(signup.ok()).toBe(true)
  const { token } = await signup.json()
  const get = async () => (await p.request.get('/api/matches')).json()
  const [m] = await get()
  const side = m.sides.at(-1)
  const over = Math.floor(side.legal / 6) + 1 + Number(side.attempts > 0)
  const res = await p.request.post('/api/matches/demo/predictions', {
    headers: { Authorization: 'Bearer ' + token },
    data: { over, innings: m.innings, bucket: '0-5', cycleId: m.cycleId },
  })
  expect(res.status()).toBe(200)
  const entry = p.locator('.item').filter({ hasText: 'Audit Viewer' })
  await expect(entry).toBeVisible({ timeout: 53000 })
  const list = await (await p.request.get('/api/matches/demo/leaderboard')).json()
  const score = list.find((u: any) => u.name === 'Audit Viewer')
  expect(score.count).toBe(1)
  await expect(entry).toContainText(score.points + ' pts')
  await p.screenshot({ path: dir + '/leaderboard-live.png' })
})
