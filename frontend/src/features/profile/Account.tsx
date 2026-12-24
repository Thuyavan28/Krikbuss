import { upload } from '../../services/api'
import { signIn, logout } from '../../services/auth.service'
import { sidesOf } from '../../../../shared/model'
import { useEffect, useLayoutEffect, useState, useRef } from 'react'
import { useForm } from 'react-hook-form'
import {
  Camera,
  Eye,
  EyeOff,
  ChevronRight,
  Settings,
  LogOut,
  Palette,
  UserRound,
  Target,
  History as Clock,
  Bell,
  Trophy,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { GoogleButton } from '../auth/GoogleButton'
import { useOnline } from '../../hooks/useOnline'
import { Action } from '../../components/ui/Action'
import { Logo } from '../../components/common/Logo'
import { History } from '../predictions/Predictions'
import { api } from '../../services/api'
import { applyTheme } from '../../utils/theme'
import { notify, patch, queries, read, sheet, useLive } from '../../stores/live'
import { type Session } from '../../types/session'
import type { User, Theme } from '../../../../shared/model'

import { Avatar } from '../../components/common/Avatar'
function setFan(user: User) {
  const session = read().session
  if (session?.user.id === user.id) patch({ session: { ...session, user } })
}
function usePhoto() {
  const [image, change] = useState<HTMLImageElement>(),
    [error, err] = useState(''),
    [progress, set] = useState<number>()
  const [pos, place] = useState([1, 50, 50])
  const input = useRef<HTMLInputElement>(null),
    frame = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!image || !frame.current) return
    const [z, x, y] = pos,
      side = Math.min(image.naturalWidth, image.naturalHeight) / z
    const ctx = frame.current.getContext('2d')!
    ctx.clearRect(0, 0, 320, 320)
    ctx.drawImage(
      image,
      ((image.naturalWidth - side) * x) / 100,
      ((image.naturalHeight - side) * y) / 100,
      side,
      side,
      0,
      0,
      320,
      320,
    )
  }, [image, pos])
  async function pick(file?: File) {
    if (!file) return
    err('')
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5242880)
      return err('Use a JPG, PNG or WebP up to 5 MB.')
    const img = new Image(),
      url = URL.createObjectURL(file)
    try {
      img.src = url
      await img.decode()
      if (img.naturalWidth * img.naturalHeight > 25000000) throw Error()
      change(img)
      place([1, 50, 50])
    } catch {
      err('Choose a valid photo up to 25 megapixels.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  async function save() {
    if (!image) return
    set(0)
    try {
      const blob = await new Promise<Blob>((ok, no) =>
        frame.current!.toBlob(
          (b) => (b ? ok(b) : no(Error('Unable to crop picture.'))),
          'image/webp',
          0.92,
        ),
      )
      setFan(await upload(blob, set))
      change(undefined)
    } finally {
      set(undefined)
    }
  }
  function editor(user: User, existing = false) {
    return (
      <div className="picEditor">
        <input
          type="file"
          hidden
          aria-label="Profile picture"
          accept="image/jpeg,image/png,image/webp"
          ref={input}
          onChange={(e) => {
            void pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <div className="photoLine">
          <button
            type="button"
            aria-label="Choose profile photo"
            onClick={() => input.current?.click()}
          >
            {image ? <canvas width="320" height="320" ref={frame} /> : <Avatar user={user} />}
            <Camera size={22} />
          </button>
          <div>
            <button type="button" onClick={() => input.current?.click()}>
              {image || user.avatarUrl ? 'Replace photo' : 'Add photo'}
            </button>
            {image ? (
              <button type="button" onClick={() => change(undefined)}>
                Remove
              </button>
            ) : existing && user.avatarUrl ? (
              <button
                type="button"
                onClick={() =>
                  sheet('Remove profile picture', async () => {
                    setFan(await api('/api/me/photo', undefined, 'DELETE'))
                    sheet('My Profile')
                    notify('Profile picture removed')
                  })
                }
              >
                Remove
              </button>
            ) : (
              <small>Optional · JPG, PNG or WebP · 5 MB</small>
            )}
          </div>
        </div>
        {image && (
          <div className="crop">
            {['Zoom', 'Horizontal', 'Vertical'].map((name, k) => (
              <label key={name}>
                {name}
                <input
                  type="range"
                  min={k ? 0 : 1}
                  max={k ? 100 : 4}
                  step={k ? 1 : 0.02}
                  value={pos[k]}
                  onChange={(e) => place(pos.map((v, n) => (k === n ? +e.target.value : v)))}
                />
              </label>
            ))}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    )
  }
  return { editor, save, progress, image, error }
}
function finish(after?: () => void) {
  const user = read().session!.user
  if (!user.themeSelected) sheet('Make it yours', after)
  else {
    sheet()
    after?.()
  }
}
export function Auth({ signup }: { signup: boolean }) {
  const online = useOnline()
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const dialog = root.current?.closest('[role="dialog"]')
    if (dialog) dialog.scrollTop = 0
  }, [signup])
  const {
    register,
    handleSubmit,
    watch,
    getValues,
    formState: { errors },
  } = useForm<{ name: string; email: string; password: string; confirm: string }>()
  const [visible, show] = useState(false),
    [error, err] = useState(''),
    [retry, again] = useState(false),
    [submitting, submit] = useState(false)
  const working = useLive((s) => s.working),
    photo = usePhoto(),
    after = read().after
  async function complete(session: Session, created = false) {
    patch({ session })
    applyTheme(session.user.themeSelected ? session.user.themePreference || 'system' : 'system')
    localStorage.welcomed = '1'
    localStorage.signedIn = '1'
    try {
      await photo.save()
    } catch (e: any) {
      again(true)
      err('Your account is ready. ' + e.message + ' Retry or add a picture later in your profile.')
      return
    }
    notify(
      created
        ? 'Account created · Welcome to Krikbuzz Live, ' + session.user.name + '!'
        : 'Welcome back, ' + session.user.name + '! · You’re signed in.',
    )
    finish(after)
  }
  const onSubmit = handleSubmit(async ({ name, email, password }) => {
    if (read().working || !navigator.onLine) return
    patch({ working: true })
    submit(true)
    err('')
    try {
      await complete(
        await signIn(signup, {
          name,
          email: email.trim(),
          password,
        }),
        signup,
      )
    } catch (e: any) {
      err(e.message)
    } finally {
      patch({ working: false })
      submit(false)
    }
  })
  return (
    <div className="join" ref={root}>
      <div className="authArt" aria-hidden="true" />
      <div className="joinBody">
        <Logo />
        <h2>{retry ? 'Your account is ready' : signup ? 'Create your account' : 'Welcome back'}</h2>
        <p>
          {signup
            ? 'Make predictions and follow every delivery.'
            : after
              ? 'Sign in to continue where you left off.'
              : 'Sign in to see your picks and join the Fan Zone.'}
        </p>
        {!retry && (
          <>
            <div inert={submitting}>
              <GoogleButton signup={signup} done={complete} />
            </div>
            <div className="divider">or use email</div>
          </>
        )}
        <form
          onSubmit={
            retry
              ? (e) => {
                  e.preventDefault()
                  if (working) return
                  patch({ working: true })
                  void complete(read().session!, signup).finally(() => patch({ working: false }))
                }
              : onSubmit
          }
          noValidate
        >
          <fieldset disabled={working}>
            {(signup || retry) && photo.editor({ name: watch('name') || 'Fan', id: '', role: 'fan' })}
            {!retry && (
              <>
                {signup && (
                  <label>
                    Full name
                    <input
                      autoComplete="name"
                      {...register('name', {
                        validate: (v) =>
                          (v.trim().length >= 2 &&
                            v.trim().length <= 40 &&
                            /^[\p{L}\p{M} .'-]+$/u.test(v)) ||
                          'Enter a name with 2 to 40 characters.',
                      })}
                    />
                    <small role="alert">{errors.name?.message}</small>
                  </label>
                )}
                <label>
                  Email address
                  <input
                    autoComplete="email"
                    type="email"
                    {...register('email', {
                      validate: (v) =>
                        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) || 'Enter a valid email address.',
                    })}
                  />
                  <small role="alert">{errors.email?.message}</small>
                </label>
                <div className="password">
                  <label>
                    Password
                    <input
                      autoComplete={signup ? 'new-password' : 'current-password'}
                      type={visible ? 'text' : 'password'}
                      placeholder="At least 8 characters"
                      {...register('password', {
                        validate: (v) =>
                          (v.length >= 8 && new TextEncoder().encode(v).length <= 72) ||
                          'Use at least 8 characters and at most 72 bytes.',
                      })}
                    />
                  </label>
                  <button
                    type="button"
                    className="icon"
                    aria-label={visible ? 'Hide password' : 'Show password'}
                    onClick={() => show(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </div>
                {errors.password && <small role="alert">{errors.password.message}</small>}
                {signup && (
                  <label>
                    Confirm password
                    <input
                      type={visible ? 'text' : 'password'}
                      autoComplete="new-password"
                      {...register('confirm', {
                        validate: (v) => v === getValues('password') || 'Passwords must match.',
                      })}
                    />
                    <small role="alert">{errors.confirm?.message}</small>
                  </label>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <Action
              disabled={!online}
              busy={submitting || photo.progress != null}
              failed={!!error}
              variant={photo.progress != null ? 'trace' : 'seam'}
              pending={
                photo.progress != null
                  ? 'Uploading ' + photo.progress + '%'
                  : signup
                    ? 'Creating account...'
                    : 'Signing in...'
              }
            >
              {retry ? 'Retry upload' : signup ? 'Create account' : 'Sign in'}
            </Action>
          </fieldset>
        </form>
        {retry ? (
          <button disabled={working} onClick={() => finish(after)}>
            Add later
          </button>
        ) : (
          <>
            <button
              className="swap"
              disabled={working}
              onClick={() => sheet(signup ? 'Sign in' : 'Create account', after)}
            >
              {signup ? 'Already have an account?' : 'New here?'}{' '}
              <strong>{signup ? 'Sign in' : 'Create account'}</strong>
            </button>
          </>
        )}
      </div>
    </div>
  )
}
export function Appearance({ first }: { first: boolean }) {
  const session = useLive((s) => s.session),
    after = read().after
  const [theme, select] = useState<Theme>(session?.user.themePreference || 'system'),
    [error, err] = useState('')
  const match = useRef(read().snapshot?.match)
  const side = match.current?.sides.at(-1)
  const original = useRef(localStorage.theme || 'system'),
    busy = useLive((s) => s.working)
  useEffect(() => () => applyTheme(original.current), [])
  return (
    <div className="stack">
      <p>Choose how Krikbuzz Live looks on your device.</p>
      <div className="previews">
        {(['light', 'dark', 'system'] as const).map((t) => (
          <button
            key={t}
            disabled={busy}
            aria-pressed={theme === t}
            onClick={() => {
              select(t)
              applyTheme(t)
            }}
          >
            <span aria-hidden className={'sample ' + t}>
              <i />
              <strong>
                {side && match.current ? sidesOf(match.current)[side.team].short : 'T20'}
                <br />
                {side ? side.runs + '/' + side.wickets : '–/–'}
              </strong>
              <i />
            </span>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <Action
        variant="trace"
        busy={busy}
        pending="Saving..."
        onClick={async () => {
          patch({ working: true })
          try {
            if (session) setFan(await api('/api/me', { themePreference: theme }, 'PATCH'))
            original.current = theme
            applyTheme(theme)
            sheet()
            if (!first) notify('Appearance saved')
            after?.()
          } catch (e: any) {
            err(e.message)
          } finally {
            patch({ working: false })
          }
        }}
      >
        {first ? 'Continue' : 'Save appearance'}
      </Action>
    </div>
  )
}
export function signOut() {
  sheet('Sign out', async () => {
    await logout()
    localStorage.removeItem('signedIn')
    patch({ session: undefined, fanDraft: '' })
    queries.clear()
    sheet()
    notify('Signed out')
  })
}
export function AccountMenu({ user }: { user: User }) {
  return (
    <div className="stack profileMenu">
      <div>
        <Avatar user={user} />
        <div className="profileIdentity">
          <h3>{user.name}</h3>
          {user.email && <small>{user.email}</small>}
        </div>
      </div>
      {(
        [
          ['My Profile', UserRound],
          ['My Predictions', Target, '/predictions'],
          ['Prediction History', Clock],
          ['Leaderboard', Trophy, '/leaderboard'],
          ['Notifications', Bell],
          ['Appearance', Palette],
          ['Account Settings', Settings],
          ['Sign out', LogOut],
        ] as const
      ).map(([title, I, url]) =>
        url ? (
          <Link key={title} to={url} onClick={() => sheet()}>
            <I />
            {title}
            <ChevronRight />
          </Link>
        ) : (
          <button key={title} onClick={() => (title === 'Sign out' ? signOut() : sheet(title))}>
            <I />
            {title}
            <ChevronRight />
          </button>
        ),
      )}
    </div>
  )
}
function MyProfile({ user }: { user: User }) {
  const { data, error: rankError } = useQuery({
    queryKey: ['leaders'],
    queryFn: () => api('/leaderboard'),
  })
  const rank = data?.findIndex((x: any) => x.userId === user.id) ?? -1,
    row = data?.[rank]
  const [name, rename] = useState(user.name),
    [error, err] = useState(''),
    photo = usePhoto()
  const busy = useLive((s) => s.working)
  return (
    <div className="stack">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          patch({ working: true })
          err('')
          try {
            if (name.trim() !== user.name) {
              setFan(await api('/api/me', { name }, 'PATCH'))
              void queries.invalidateQueries({ queryKey: ['leaders'] })
            }
            await photo.save()
            notify(photo.image ? 'Profile picture updated' : 'Profile saved')
          } catch (e: any) {
            err(e.message)
          } finally {
            patch({ working: false })
          }
        }}
      >
        <fieldset disabled={busy} className="stack">
          {photo.editor(user, true)}
          <label>
            Full name
            <input
              required
              minLength={2}
              maxLength={40}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <p>
            {user.email}
            <br />
            <small>
              Joined {user.createdAt && new Date(user.createdAt).toLocaleDateString()} ·{' '}
              {user.authProviders?.join(' + ')}
            </small>
          </p>
          {error && <p role="alert">{error}</p>}
          <Action
            variant="trace"
            busy={busy}
            disabled={!photo.image && name.trim() === user.name}
            pending={photo.progress == null ? 'Saving...' : 'Uploading ' + photo.progress + '%'}
          >
            Save profile
          </Action>
        </fieldset>
      </form>
      {rankError ? (
        <p>{rankError.message}</p>
      ) : (
        <div className="numbers">
          {[
            ['Points', row?.points ?? 0],
            ['Accuracy', (row?.accuracy ?? 0) + '%'],
            ['Rank', rank < 0 ? '—' : rank + 1],
            ['Streak', row?.streak ?? 0],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <h2>{v}</h2>
            </div>
          ))}
        </div>
      )}
      {['Appearance', 'Notifications', 'Account Settings'].map((k) => (
        <button className="switch" key={k} onClick={() => sheet(k)}>
          {k}
          <ChevronRight />
        </button>
      ))}
      <button onClick={signOut}>Sign out</button>
    </div>
  )
}
function Password() {
  const [error, err] = useState(''),
    busy = useLive((s) => s.working)
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        patch({ working: true })
        try {
          const session = await api(
            '/api/me/password',
            Object.fromEntries(new FormData(e.currentTarget)),
            'PUT',
          )
          patch({ session })
          sheet()
          notify('Password changed')
        } catch (e: any) {
          err(e.message)
        } finally {
          patch({ working: false })
        }
      }}
    >
      <label>
        Current password
        <input type="password" name="current" autoComplete="current-password" required minLength={8} />
      </label>
      <label>
        New password
        <input type="password" name="password" autoComplete="new-password" required minLength={8} />
      </label>
      {error && <p role="alert">{error}</p>}
      <Action busy={busy} variant="trace" pending="Updating...">
        Change password
      </Action>
    </form>
  )
}
export function Account({ name }: { name: string }) {
  const user = useLive((s) => s.session?.user)
  if (name === 'Create account' || name === 'Sign in')
    return <Auth signup={name === 'Create account'} />
  if (name === 'Make it yours' || name === 'Appearance')
    return <Appearance first={name === 'Make it yours'} />
  if (!user) return <Auth signup={false} />
  if (name === 'My Profile') return <MyProfile user={user} />
  if (name === 'Change password') return <Password />
  if (name === 'Prediction History') return <History />
  return <AccountMenu user={user} />
}
