// Shared by Vite, Vercel routing and the browser. "/" explicitly selects a combined host.
export function serviceOrigin(value: string | undefined, development: boolean, sameOrigin?: string) {
  const raw = value?.trim() || (development ? 'http://localhost:5000' : '')
  if (!raw) throw Error('Production backend URL is not configured. Set VITE_API_URL.')
  if (raw === '/' && sameOrigin) return sameOrigin
  const url = new URL(raw)
  if (!['https:', 'http:'].includes(url.protocol) || url.origin !== raw.replace(/\/+$/, ''))
    throw Error('Use an HTTP(S) origin without credentials, query, path or hash.')
  if (
    !development &&
    url.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  )
    throw Error('Production backends require HTTPS.')
  return url.origin
}

export function socketOrigin(origin: string) {
  const url = new URL('/ws', origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}
