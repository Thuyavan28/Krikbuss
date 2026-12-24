const cacheName = 'krik-v1'
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      if (!self.assets) return self.skipWaiting()
      const c = await caches.open(cacheName)
      await c.addAll([
        '/',
        '/theme.js',
        '/logos/mark.svg',
        '/images/stadium.webp',
        '/images/drive.webp',
        '/images/bowl.webp',
        '/images/field.webp',
        '/images/catch.webp',
        '/images/seam.webp',
        '/images/teams.webp',
        '/icons/192.png',
        '/icons/512.png',
        '/manifest.webmanifest',
        ...(self.assets || []),
      ])
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('krik-') && key !== cacheName) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  if (!self.assets) return
  const u = new URL(e.request.url)
  if (u.origin !== location.origin || e.request.method !== 'GET' || u.pathname.startsWith('/api/'))
    return
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/')))
  else if (
    self.assets?.includes(u.pathname) ||
    [
      '/theme.js',
      '/logos/mark.svg',
      '/images/stadium.webp',
      '/images/drive.webp',
      '/images/bowl.webp',
      '/images/field.webp',
      '/images/catch.webp',
      '/images/seam.webp',
      '/images/teams.webp',
      '/icons/192.png',
      '/icons/512.png',
      '/manifest.webmanifest',
    ].includes(u.pathname)
  ) {
    e.respondWith(
      caches
        .open(cacheName)
        .then((c) => c.match(e.request, { ignoreVary: true }))
        .then((hit) => hit || fetch(e.request)),
    )
  }
})
self.addEventListener('push', (e) => {
  const { title, body, seq, kind = 'wicket', path = '/commentary' } = e.data.json()
  e.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: kind + '-' + seq,
      icon: '/icons/192.png',
      data: { seq, path },
    }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    (async () => {
      const target = e.notification.data?.path
      const path = /^\/(lineups|commentary|archive\/\d+)$/.test(target) ? target : '/commentary'
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins)
        if (new URL(w.url).origin === location.origin) {
          await w.focus()
          return w.navigate(path)
        }
      return self.clients.openWindow(path)
    })(),
  )
})
