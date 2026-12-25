import { expect, test, type WebSocketRoute } from '@playwright/test'

test.use({ viewport: { width: 360, height: 690 } })

test('brief socket rollover is quiet while a sustained outage is reported', async ({ page }) => {
  const sockets: WebSocketRoute[] = []
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    sockets.push(ws)
    if (sockets.length <= 2) ws.connectToServer()
  })
  await page.goto('/scorecard')
  const live = page.locator('.hero .on')
  await expect(live).toBeVisible()
  await sockets[0].close()
  await expect(live).toHaveCount(0)
  await expect(page.locator('.banner')).toHaveCount(0)
  await expect(live).toBeVisible()
  await expect(page.getByText('Reconnected', { exact: true })).toHaveCount(0)
  await sockets[1].close()
  await expect(page.locator('.banner')).toContainText('Reconnecting', { timeout: 7000 })
  await expect(page.locator('.scorecard')).toBeVisible()
})

test('Google actions stay above email, handle a delayed frame and resume without losing input', async ({
  page,
  baseURL,
  context,
}) => {
  await page.route('**/api/auth/google/config', (route) =>
    route.fulfill({ json: { googleClientId: 'test', allowedOrigins: [baseURL] } }),
  )
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.google={accounts:{id:{
        initialize(config){
          if(config.auto_select!==false || config.button_auto_select!==false) throw Error('Auto select')
        },
        renderButton(el,options){
          if(options.size!=='medium') throw Error('Account preview must be disabled')
          const frame=document.createElement('iframe')
          frame.title=options.text
          frame.style.height='0px'
          frame.style.width=options.width+'px'
          el.appendChild(frame)
          setTimeout(()=>frame.style.height='44px',300)
        }
      }}}`,
    }),
  )
  await page.goto('/?auth=google')
  const dialog = page.getByRole('dialog')
  const email = dialog.getByLabel('Email address')
  for (const mode of ['signin_with', 'signup_with']) {
    const frame = dialog.locator('.googleMount[data-ready=true] iframe[title=' + mode + ']')
    await expect(frame).toBeInViewport({ ratio: 1 })
    const bounds = (await frame.boundingBox())!
    expect(bounds.height).toBeGreaterThanOrEqual(40)
    expect(bounds.y + bounds.height).toBeLessThan((await email.boundingBox())!.y)
    if (mode === 'signin_with') await dialog.getByRole('button', { name: /New here/ }).click()
  }
  await email.fill('offline@example.org')
  await context.setOffline(true)
  await expect(dialog.getByText(/You’re offline/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Sign up with Google' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Create account', exact: true })).toBeDisabled()
  await context.setOffline(false)
  await expect(dialog.locator('.googleMount[data-ready=true] iframe')).toBeVisible()
  await expect(email).toHaveValue('offline@example.org')
})

test('stalled sign-in configuration ends in retry and email remains usable', async ({ page }) => {
  await page.route('**/api/auth/google/config', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 8500))
    await route.abort().catch(() => {})
  })
  await page.goto('/?auth=google')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Email address').fill('slow@example.org')
  await expect(dialog.getByRole('button', { name: 'Retry Google sign-in' })).toBeVisible({ timeout: 8000 })
  await expect(dialog.getByLabel('Email address')).toHaveValue('slow@example.org')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
})

test('disconnect releases a pending login without submitting again on reconnect', async ({ page, context }) => {
  let attempts = 0
  await page.route('**/api/auth/login', (route) => {
    attempts++
    // Deliberately leave this request pending until the browser aborts it.
  })
  await page.goto('/?auth=google')
  const dialog = page.getByRole('dialog')
  const email = dialog.getByLabel('Email address')
  await email.fill('pending@example.org')
  await dialog.getByLabel('Password', { exact: true }).fill('example-password')
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect.poll(() => attempts).toBe(1)
  await expect(email).toBeDisabled()
  await context.setOffline(true)
  await expect(email).toBeEditable({ timeout: 3000 })
  await expect(email).toHaveValue('pending@example.org')
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeEnabled()
  await context.setOffline(false)
  await expect(dialog.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Close' }).click()
  expect(attempts).toBe(1)
})

test('a collapsed Google frame times out and retry renders a usable button', async ({ page, baseURL }) => {
  await page.route('**/api/auth/google/config', (route) =>
    route.fulfill({ json: { googleClientId: 'test', allowedOrigins: [baseURL] } }),
  )
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `let tries=0; window.google={accounts:{id:{
        initialize(){},
        renderButton(el){
          const frame=document.createElement('iframe')
          frame.style.height=tries++ ? '44px' : '0px'
          el.appendChild(frame)
        }
      }}}`,
    }),
  )
  await page.goto('/?auth=google')
  const retry = page.getByRole('button', { name: 'Retry Google sign-in' })
  await expect(retry).toBeVisible({ timeout: 9000 })
  await retry.click()
  await expect(page.locator('.googleMount[data-ready=true] iframe')).toBeInViewport()
})

test('an installed app without a saved score gives an offline state and recovers', async ({
  page,
  context,
}) => {
  await page.route('**/matches/demo/snapshot', (route) => route.abort())
  await page.goto('/scorecard')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('No saved match on this device')).toBeVisible()
  await page.locator('.bottom').getByRole('button', { name: 'Profile' }).click()
  await expect(page.getByText(/You’re offline/)).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.unroute('**/matches/demo/snapshot')
  await context.setOffline(false)
  await expect(page.locator('.scorecard')).toBeVisible({ timeout: 12000 })
})
