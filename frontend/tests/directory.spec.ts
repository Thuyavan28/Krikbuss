import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('Home leads with the current match, with status filters only in Matches', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')
  const home = page.locator('.home')
  await expect(home.locator('.cover + .gameCard')).toBeVisible()
  await expect(home.getByRole('heading', { name: 'Matches', exact: true })).toHaveCount(0)
  await expect(home.getByRole('group', { name: 'Match status' })).toHaveCount(0)
  await expect(home.getByRole('heading', { name: 'Live highlights' })).toBeVisible()
  await page.locator('.bottom').getByRole('link', { name: 'Matches' }).click()
  await expect(page.getByRole('navigation', { name: 'Match status' }).getByRole('link')).toHaveCount(3)
})

test('Matches back arrow returns to the previous screen or Home for a direct link', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const back = page.getByRole('button', { name: 'Back', exact: true })
  await page.goto('/matches/completed')
  await back.click()
  await expect(page).toHaveURL('/')
  await page.goto('/scorecard')
  await page.locator('.bottom').getByRole('link', { name: 'Matches' }).click()
  await expect(back).toBeVisible()
  await page.getByRole('link', { name: 'Upcoming' }).click()
  await back.click()
  await expect(page).toHaveURL('/scorecard')
})

test('Home rotates photos without overlay controls and the cricket chat icon opens Match AI', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    sessionStorage.cricketSplash = '1'
    localStorage.welcomed = '1'
  })
  await page.goto('/')
  const action = page.locator('.coverPhotos img[data-active=true]')
  const cta = page.locator('.cover .cta')
  await expect(cta).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.home').evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished))
  })
  const box = await cta.boundingBox()
  await expect(page.locator('.cover button')).toHaveCount(0)
  const ai = page.getByRole('button', { name: 'Match AI' })
  await expect(ai.locator('.aiBall')).toHaveCSS('animation-name', 'aiToss')
  await expect(action).toHaveClass('drive')
  await expect(action).toHaveClass('bowl', { timeout: 7000 })
  expect(await cta.boundingBox()).toEqual(box)
  await expect(action).toHaveClass('field', { timeout: 7000 })
  await expect(action).toHaveClass('catch', { timeout: 7000 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(ai.locator('.aiBall')).toHaveCSS('animation-name', 'none')
  await ai.click()
  await expect(page.getByRole('dialog').getByText('Current score?')).toBeVisible()
})

test('Matches shows only the selected status and supports reminders, both squads and back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/matches')
  await page.getByRole('link', { name: 'Upcoming' }).click()
  const rows = page.locator('.matchRow')
  await expect(rows).toHaveCount(3)
  const upcomingCard = await rows.first().boundingBox()
  await expect(page.locator('.cover,.performers,.gameCard,.scoreLine,.rowAward')).toHaveCount(0)
  const remind = rows.first().getByRole('button')
  await remind.click()
  await expect(remind).toHaveAttribute('aria-pressed', 'true')
  const scan = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(violations.map((v) => v.id + ': ' + v.nodes.map((n) => String(n.target)).join(' '))).toEqual(
      [],
    )
  }
  await scan()
  await rows.first().getByRole('link').click()
  await expect(page.getByText('Match has not started yet.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Scorecard' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: /Remind me/ })).toHaveAttribute('aria-pressed', 'true')
  await scan()
  await page.getByRole('link', { name: 'Squads' }).click()
  await expect(page.locator('.rosterRow')).toHaveCount(11)
  await expect(page.locator('.rosterRow .leather')).toHaveCount(4)
  const first = await page.locator('.rosterRow').first().innerText()
  await page.locator('.inningsChoice button').last().click()
  await expect(page.locator('.rosterRow').first()).not.toHaveText(first)
  await page.getByRole('link', { name: 'Info' }).click()
  await expect(page.getByText('Venue')).toBeVisible()
  await page.getByRole('link', { name: 'Back to upcoming matches' }).click()
  await expect(rows).toHaveCount(3)
  await page.getByRole('link', { name: 'Live', exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(page.locator('.scoreLine')).toBeVisible()
  await expect(rows.locator('.liveSide')).toHaveCount(2)
  await expect(rows.locator('.crest')).toHaveCount(2)
  await expect(rows.locator('.battingSide')).toContainText(/\d+\/\d+ \(\d+\.\d\)/)
  await expect(page.locator('.overStrip,.creaseTable,.matchJumps,.stadiumScene')).toHaveCount(0)
  const liveCard = await rows.boundingBox()
  expect(liveCard!.x).toBe(upcomingCard!.x)
  expect(liveCard!.width).toBe(upcomingCard!.width)
  expect(liveCard!.height).toBeGreaterThan(upcomingCard!.height)
  expect(liveCard!.height).toBeLessThan(220)
  await scan()
  await page.getByRole('link', { name: /Open live match/ }).click()
  await expect(page).toHaveURL('/live')
  await expect(page.locator('.field')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/matches')
})
test('Google retries a failed script and preserves form fields through manual retry', async ({
  page,
  baseURL,
}) => {
  await page.route('**/api/auth/google/config', (r) =>
    r.fulfill({ json: { googleClientId: 'test', allowedOrigins: [baseURL] } }),
  )
  let count = 0
  await page.route('https://accounts.google.com/gsi/client', (r) => {
    count++
    if (count <= 2) return r.abort()
    return r.fulfill({
      contentType: 'application/javascript',
      body: `window.google={accounts:{id:{
      initialize(){},renderButton(el){const b=document.createElement('button');b.textContent='Continue with Google';el.appendChild(b)}
    }}}`,
    })
  })
  await page.goto('/?auth=google')
  const dialog = page.getByRole('dialog')
  const email = dialog.getByRole('textbox', { name: 'Email address' })
  await email.fill('test@example.org')
  await dialog.getByRole('button', { name: 'Retry Google sign-in' }).click()
  await expect(dialog.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  expect(count).toBe(3)
  await expect(email).toHaveValue('test@example.org')
  await dialog.getByRole('button', { name: /New here/ }).click()
  await expect(dialog.getByRole('button', { name: 'Continue with Google' })).toHaveCount(1)
})
