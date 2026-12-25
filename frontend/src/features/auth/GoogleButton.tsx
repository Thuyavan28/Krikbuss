import { googleLogin, googleConfig } from '../../services/auth.service'
import { localGoogleOrigin, GOOGLE_CLIENT_ID } from '../../config/env'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { read, patch } from '../../stores/live'
import { type Session } from '../../types/session'
import { Trace } from '../../components/loaders/Trace'
import { useOnline } from '../../hooks/useOnline'
type Credential = { credential?: string }
type Identity = {
  initialize(config: {
    client_id: string
    ux_mode: 'popup'
    auto_select: false
    button_auto_select: false
    callback: (r: Credential) => void
  }): void
  renderButton(target: HTMLElement, options: Record<string, unknown>): void
}
let configuredFor = ''
let handleCredential: ((r: Credential) => void) | undefined
let library: Promise<Identity> | undefined
const currentIdentity = () =>
  (window as Window & { google?: { accounts?: { id?: Identity } } }).google?.accounts?.id

function identity(): Promise<Identity> {
  const ready = currentIdentity()
  if (typeof ready?.initialize === 'function' && typeof ready.renderButton === 'function')
    return Promise.resolve(ready)
  if (library) return library
  library = new Promise<Identity>((resolve, reject) => {
    const script = document.createElement('script')
    const finish = (id?: Identity) => {
      clearTimeout(timer)
      script.onload = script.onerror = null
      if (typeof id?.initialize === 'function' && typeof id.renderButton === 'function') resolve(id)
      else {
        script.remove()
        reject(new Error('Google sign-in did not load'))
      }
    }
    const timer = window.setTimeout(() => finish(), 5000)
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => finish(currentIdentity())
    script.onerror = () => finish()
    document.head.append(script)
  }).finally(() => {
    library = undefined
  })
  return library
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.75h3.57c2.08-1.92 3.28-4.74 3.28-8.07Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.68l-3.57-2.75c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
      />
      <path fill="#FBBC05" d="M5.84 14.1a6.61 6.61 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88Z" />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15C17.45 2.1 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38Z"
      />
    </svg>
  )
}
export function GoogleButton({ signup, done }: { signup: boolean; done: (s: Session) => Promise<void> }) {
  const online = useOnline()
  const label = signup ? 'Sign up with Google' : 'Sign in with Google'
  const callback = useRef(done)
  callback.current = done
  const { data, isPending, isFetching, refetch } = useQuery({ ...googleConfig, enabled: online })
  const allowed =
    !!data &&
    (data.allowedOrigins.includes(location.origin) ||
      (location.protocol === 'https:' &&
        !data.allowedOrigins.length &&
        (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID === data.googleClientId)))
  const clientId = allowed ? data?.googleClientId : null
  const [attempt, retry] = useState(0)
  const [phase, show] = useState<'loading' | 'ready' | 'retry'>('loading')
  const box = useRef<HTMLDivElement>(null),
    [error, err] = useState(''),
    [busy, set] = useState(false),
    [link, prompt] = useState(''),
    [password, enter] = useState('')
  const origin = read().sheet
  async function authenticate(credential: string, password?: string) {
    if (read().sheet !== origin || read().working) return
    patch({ working: true })
    set(true)
    err('')
    try {
      const session = await googleLogin(credential, password)
      if (read().sheet !== origin) return
      await callback.current(session)
    } catch (e: any) {
      if (e.link) prompt(credential)
      err(e.message)
    } finally {
      patch({ working: false })
      set(false)
    }
  }
  useEffect(() => {
    if (!online || !clientId || link) return
    const target = box.current!
    let active = true
    let observer: ResizeObserver | undefined
    let timer = 0
    let deadline = 0
    let attempts = 0
    show('loading')
    function unavailable() {
      if (!active) return
      clearTimeout(deadline)
      observer?.disconnect()
      target.replaceChildren()
      if (attempts === 1 && navigator.onLine && performance.now() - started < 3000)
        timer = window.setTimeout(load, 650)
      else show('retry')
    }
    function load() {
      attempts++
      identity()
        .then((id) => {
          if (!active) return
          handleCredential = (r) => {
            if (active && r.credential) void authenticate(r.credential)
          }
          if (configuredFor !== clientId) {
            id.initialize({
              client_id: clientId!,
              ux_mode: 'popup',
              auto_select: false,
              button_auto_select: false,
              callback: (r) => handleCredential?.(r),
            })
            configuredFor = clientId!
          }
          let lastWidth = 0
          function checkFrame() {
            const frame = target.querySelector('iframe')
            if (!active || !frame || frame.offsetHeight < 32 || frame.style.visibility === 'hidden') return
            clearTimeout(deadline)
            show('ready')
          }
          function render() {
            if (!active) return
            const width = Math.min(400, target.clientWidth)
            if (!width || width === lastWidth) return
            lastWidth = width
            try {
              clearTimeout(deadline)
              show('loading')
              const previous = target.querySelector('iframe')
              if (previous) observer?.unobserve(previous)
              target.replaceChildren()
              id.renderButton(target, {
                type: 'standard',
                theme: 'outline',
                // Google only personalizes large standard buttons. Keep accounts in the chooser.
                size: 'medium',
                text: signup ? 'signup_with' : 'signin_with',
                width,
                click_listener: () => err(''),
              })
              // GIS can insert a wrapper before its iframe is usable.
              const frame = target.querySelector('iframe')
              if (!frame && target.querySelector('button, [role="button"]')) return show('ready')
              if (!frame) return unavailable()
              frame.addEventListener('load', checkFrame, { once: true })
              observer?.observe(frame)
              deadline = window.setTimeout(unavailable, 6000)
            } catch {
              unavailable()
            }
          }
          observer = new ResizeObserver(() => {
            render()
            checkFrame()
          })
          observer.observe(target)
          render()
        })
        .catch(unavailable)
    }
    const started = performance.now()
    load()
    return () => {
      active = false
      clearTimeout(timer)
      clearTimeout(deadline)
      observer?.disconnect()
      target.replaceChildren()
      handleCredential = undefined
    }
  }, [clientId, link, attempt, origin, online, signup])
  const placeholder = (
    <button type="button" className="googleAction" disabled aria-busy={online}>
      <GoogleMark />
      {label}
    </button>
  )
  if (!online)
    return (
      <div className="google">
        {placeholder}
        <small role="status">You’re offline. Reconnect to {signup ? 'create your account' : 'sign in'}.</small>
      </div>
    )
  if (!data && (isPending || isFetching)) return placeholder
  if (!data)
    return (
      <button className="googleAction" onClick={() => void refetch()}>
        <GoogleMark />
        Retry Google sign-in
      </button>
    )
  if (!data?.googleClientId)
    return <small className="provider">Google sign-in is not configured.</small>
  if (!allowed) {
    const local = localGoogleOrigin()
    if (local && data.allowedOrigins.includes(local))
      return (
        <a className="googleAction" href={local + location.pathname + '?auth=google'}>
          <GoogleMark />
          Continue with Google on localhost
        </a>
      )
    return <small className="provider">Google sign-in isn’t set up for this address.</small>
  }
  return (
    <div className="google">
      <div className="googleMount" hidden={!!link || busy} data-ready={phase === 'ready'} ref={box} />
      {!link && !busy && phase === 'loading' && placeholder}
      {!link && !busy && phase === 'retry' && (
        <>
          <button type="button" className="googleAction" onClick={() => retry((n) => n + 1)}>
            <GoogleMark />
            Retry Google sign-in
          </button>
          <small role="status">
            Check your connection or allow accounts.google.com in this browser.
          </small>
        </>
      )}
      {busy && <Trace label="Verifying Google account" compact />}
      {error && <p role="alert">{error}</p>}
      {link && (
        <>
          <input
            aria-label="Account password for linking"
            autoComplete="current-password"
            type="password"
            value={password}
            onChange={(e) => enter(e.target.value)}
          />
          <button
            className="primary"
            disabled={busy || password.length < 8}
            onClick={() => authenticate(link, password)}
          >
            Link and sign in
          </button>
          <button
            onClick={() => {
              prompt('')
              err('')
              enter('')
            }}
          >
            Cancel
          </button>
        </>
      )}
    </div>
  )
}
