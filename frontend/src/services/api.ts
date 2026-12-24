import { apiUrl } from '../config/env'
import { root } from '../constants/match'
import { read, patch, queries, sheet } from '../stores/live'
import type { User } from '../../../shared/model'

// Release pending forms immediately on disconnect. Never replay a write on reconnect.
let network = new AbortController()
window.addEventListener('offline', () => {
  network.abort()
  network = new AbortController()
})

function failure(
  status: number,
  path: string,
  token?: string,
  response?: { error?: string; link?: boolean },
) {
  if (status === 401 && token && read().session?.token === token && !path.startsWith('/api/auth/')) {
    localStorage.removeItem('signedIn')
    patch({ session: undefined, fanDraft: '', prediction: undefined })
    queries.clear()
    sheet('Sign in')
  }
  return Object.assign(
    Error(
      response?.error ||
        (status ? 'Request failed (' + status + ')' : 'Network unavailable. Please retry.'),
    ),
    { status, link: response?.link },
  )
}

export async function api<T = any>(
  path: string,
  data?: unknown,
  method = data === undefined ? 'GET' : 'POST',
  signal?: AbortSignal,
  timeoutMs = 12000,
): Promise<T> {
  if (!navigator.onLine) throw failure(0, path)
  const token = read().session?.token
  const headers = new Headers({ Accept: 'application/json' })
  if (token) headers.set('Authorization', 'Bearer ' + token)
  let body: BodyInit | undefined
  if (data instanceof FormData || data instanceof Blob) body = data
  else if (data !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(data)
  }
  const url = apiUrl(path.startsWith('/api/') ? path : root + path)
  const timeout = AbortSignal.timeout(timeoutMs)
  const connection = network.signal
  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: AbortSignal.any(signal ? [signal, timeout, connection] : [timeout, connection]),
    })
    const text = await res.text()
    let result
    if (text) {
      try {
        result = JSON.parse(text)
      } catch {
        throw failure(res.status, path, token)
      }
    }
    if (!res.ok) throw failure(res.status, path, token, result)
    return result as T
  } catch (e) {
    if (connection.aborted) throw failure(0, path)
    if (signal?.aborted) throw e
    if (timeout.aborted) throw Object.assign(Error('Request timed out. Please retry.'), { status: 408 })
    if (e instanceof TypeError) throw failure(0, path, token)
    throw e
  }
}

// XHR preserves progress events for the existing raw WebP endpoint.
export function upload(blob: Blob, update: (percentage: number) => void, signal?: AbortSignal) {
  return new Promise<User>((resolve, reject) => {
    const path = '/api/me/photo'
    if (!navigator.onLine) return reject(failure(0, path))
    const token = read().session?.token
    if (!token) return reject(failure(401, path))
    if (signal?.aborted) return reject(signal.reason)
    const request = new XMLHttpRequest()
    request.open('PUT', apiUrl(path))
    request.setRequestHeader('Authorization', 'Bearer ' + token)
    request.responseType = 'json'
    request.timeout = 20000
    request.upload.onprogress = (e) => {
      if (e.lengthComputable) update(Math.round((100 * e.loaded) / e.total))
    }
    const cancel = () => request.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    window.addEventListener('offline', cancel)
    request.onloadend = () => {
      window.removeEventListener('offline', cancel)
      signal?.removeEventListener('abort', cancel)
    }
    request.onabort = () => reject(signal?.reason || Error('Upload cancelled.'))
    request.onload = () =>
      request.status === 200
        ? resolve(request.response)
        : reject(failure(request.status, path, token, request.response))
    request.onerror = request.ontimeout = () =>
      reject(Error('Image upload failed. Check your connection.'))
    request.send(blob)
  })
}
