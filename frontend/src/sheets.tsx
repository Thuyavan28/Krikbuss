import { useQuery } from '@tanstack/react-query'
import { Trophy, Radio, Users, CircleDot } from 'lucide-react'
import { type Snapshot } from '../../shared/model'
import { Account, signOut } from './account'
import { Action } from './action'
import { Profile, TeamInfo } from './players'
import { Results } from './results'
import { lazy, Suspense } from 'react'
import { Trace } from './trace'
const Maps = lazy(() => import('./maps'))
import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Link } from 'react-router-dom'
import { X, Mic, Copy, Send, ChevronRight, Square, Trash2 } from 'lucide-react'
import { api, patch, sheet, read, useLive, notify, time, chime } from './live'
import { fact, teams, sidesOf, tossText, current, overs } from '../../shared/model'
function Notifications() {
  const [on, toggle] = useState(false),
    [busy, pending] = useState(true),
    [message, status] = useState('')
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  const snapshot = useLive((s) => s.snapshot),
    connected = useLive((s) => s.connected)
  const [confirm, ask] = useState(false)
  const [matchOn, setMatchOn] = useState(localStorage.matchAlerts !== 'off')
  const [extraPush, setExtraPush] = useState(localStorage.extraPush === 'on')
  const [enabled, enable] = useState(localStorage.alerts !== 'off')
  useEffect(() => {
    if (supported)
      navigator.serviceWorker
        .getRegistration()
        .then((r) => r?.pushManager.getSubscription())
        .then((s) => toggle(!!s))
        .catch(() => status('Unable to check permission.'))
        .finally(() => pending(false))
  }, [])
  async function change() {
    pending(true)
    ask(false)
    status('')
    try {
      if (!on && (await Notification.requestPermission()) !== 'granted')
        throw Error('Allow notifications in browser settings to receive wickets.')
      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) throw Error('Push is still starting. Reload the page and try again.')
      let sub = await reg.pushManager.getSubscription()
      if (on && sub) {
        await api('/api/push', sub.toJSON(), 'DELETE')
        await sub.unsubscribe()
        toggle(false)
        status('Wicket push disabled.')
      } else {
        const { publicKey } = await api('/api/settings')
        sub ||= await reg.pushManager.subscribe({
          applicationServerKey: publicKey,
          userVisibleOnly: true,
        })
        try {
          await api('/api/push', { ...sub.toJSON(), matchAlerts: extraPush })
        } catch (e) {
          await sub.unsubscribe()
          throw e
        }
        toggle(true)
        status('Wicket push enabled for this browser.')
      }
    } catch (e: any) {
      status(e.message)
    } finally {
      pending(false)
    }
  }
  return (
    <div className="stack">
      {snapshot && <AlertFeed snapshot={snapshot} />}
      <h3>Alert settings</h3>
      <label className="switch">
        Match starts, toss and results
        <input
          type="checkbox"
          checked={matchOn}
          onChange={() => {
            localStorage.matchAlerts = matchOn ? 'off' : 'on'
            setMatchOn(!matchOn)
          }}
        />
      </label>
      <label className="switch">
        In-app wicket alerts
        <input
          type="checkbox"
          checked={enabled}
          onChange={() => {
            localStorage.alerts = enabled ? 'off' : 'on'
            enable(!enabled)
          }}
        />
      </label>
      <p>Get wicket notifications even when this tab is closed.</p>
      {supported && (
        <label className="switch">
          Include match updates in push
          <input
            type="checkbox"
            disabled={busy}
            checked={extraPush}
            onChange={async () => {
              const next = !extraPush
              pending(true)
              try {
                if (on) {
                  const sub = await (
                    await navigator.serviceWorker.getRegistration()
                  )?.pushManager.getSubscription()
                  if (!sub) throw Error('Enable push to receive match updates.')
                  await api('/api/push', { ...sub.toJSON(), matchAlerts: next })
                }
                localStorage.extraPush = next ? 'on' : 'off'
                setExtraPush(next)
                status('')
              } catch (e: any) {
                status(e.message)
              } finally {
                pending(false)
              }
            }}
          />
        </label>
      )}
      {confirm ? (
        <div className="stack" role="group" aria-label="Wicket alert permission">
          <h3>Allow {extraPush ? 'match and wicket' : 'wicket'} alerts?</h3>
          <p>Your browser will ask for permission. Turn push off here at any time.</p>
          <button className="primary" onClick={change}>
            Allow notifications
          </button>
          <button onClick={() => ask(false)}>Cancel</button>
        </div>
      ) : supported ? (
        <Action
          busy={busy}
          pending="Checking permission..."
          variant="trace"
          disabled={!connected}
          onClick={() => (on ? change() : ask(true))}
        >
          {busy
            ? 'Checking…'
            : on
              ? extraPush
                ? 'Disable match and wicket push'
                : 'Disable wicket push'
              : extraPush
                ? 'Enable match and wicket push'
                : 'Enable wicket push'}
        </Action>
      ) : (
        <p>Push isn’t supported in this browser.</p>
      )}
      <p role="status">{message}</p>
    </div>
  )
}
function AlertFeed({ snapshot: { match: m, balls } }: { snapshot: Snapshot }) {
  const pair = sidesOf(m)
  const { data } = useQuery<{ items: { cycleId: number; result: string; at: number; star: string }[] }>(
    {
      queryKey: ['recent-finals', m.cycleId, !!m.result],
      queryFn: () => api('/archive'),
      staleTime: 60000,
    },
  )
  const start = m.startedAt || balls[0]?.at
  const prev = data?.items.find((x) => x.cycleId < m.cycleId)
  const wickets = balls
    .filter((b) => b.wicket)
    .slice(-5)
    .reverse()
  return (
    <section className="alertFeed">
      <h3>Match updates</h3>
      {m.result && (
        <Link to={'/archive/' + m.cycleId} onClick={() => sheet()}>
          <Trophy />
          <div>
            <small>Final · Match {m.cycleId}</small>
            <strong>{m.result}</strong>
            <span>See final scorecard and awards</span>
          </div>
          <ChevronRight />
        </Link>
      )}
      <Link to="/live" onClick={() => sheet()}>
        <Radio />
        <div>
          <small>
            Match {m.cycleId} started {start ? ' · ' + time(start) : ''}
          </small>
          <strong>
            {pair[0].name} v {pair[1].name}
          </strong>
          <span>{m.venue}</span>
        </div>
        <ChevronRight />
      </Link>
      <Link to="/lineups" onClick={() => sheet()}>
        <Users />
        <div>
          <small>Toss · Match {m.cycleId}</small>
          <strong>{tossText(m)}</strong>
          <span>View both playing XIs</span>
        </div>
        <ChevronRight />
      </Link>
      {prev && (
        <Link to={'/archive/' + prev.cycleId} onClick={() => sheet()}>
          <Trophy />
          <div>
            <small>
              Final · Match {prev.cycleId} · {time(prev.at)}
            </small>
            <strong>{prev.result}</strong>
            <span>Player of the Match · {prev.star}</span>
          </div>
          <ChevronRight />
        </Link>
      )}
      {!!wickets.length && <h3>Recent wickets</h3>}
      {wickets.map((b) => (
        <button
          key={b.seq}
          onClick={() => {
            patch({ replay: b, archive: { match: m, balls } })
            sheet('Delivery details')
          }}
        >
          <CircleDot />
          <div>
            <small>
              Innings {b.innings} · {b.label} ov · {time(b.at)}
            </small>
            <strong>
              {b.batter} · {b.score}/{b.wickets}
            </strong>
            <span>Bowled by {b.bowler}</span>
          </div>
          <ChevronRight />
        </button>
      ))}
    </section>
  )
}
function Settings() {
  const session = useLive((s) => s.session)
  return (
    <div className="stack">
      {session ? (
        <h3>{session.user.name}</h3>
      ) : (
        <button className="primary" onClick={() => sheet('Sign in')}>
          Sign in
        </button>
      )}
      {[
        'Scorecard',
        'Analytics',
        'Predictions',
        'Leaderboard',
        'Commentary',
        'Lineups',
        ...(session?.user.role === 'admin' ? ['Admin'] : []),
      ].map((s) => (
        <Link className="switch" to={'/' + s.toLowerCase()} onClick={() => sheet()} key={s}>
          {s}
          <ChevronRight size={17} />
        </Link>
      ))}
      <button className="switch" onClick={() => sheet('Notifications')}>
        Notifications
        <ChevronRight size={17} />
      </button>
      <button className="switch" onClick={() => sheet('Appearance')}>
        Appearance
        <ChevronRight />
      </button>
      {session?.user.authProviders?.includes('password') && (
        <button className="switch" onClick={() => sheet('Change password')}>
          Change password
          <ChevronRight />
        </button>
      )}
      <label className="switch">
        Reduce motion
        <input
          type="checkbox"
          defaultChecked={localStorage.reduce === 'true'}
          onChange={(e) => {
            localStorage.reduce = e.target.checked
            ;(window as any).setTheme()
          }}
        />
      </label>
      <label className="switch">
        Alert sounds
        <input
          type="checkbox"
          defaultChecked={localStorage.sound === 'on'}
          onChange={(e) => {
            localStorage.sound = e.target.checked ? 'on' : 'off'
            if (e.target.checked) chime()
          }}
        />
      </label>
      {session && (
        <button className="chip" onClick={signOut}>
          Sign out
        </button>
      )}
    </div>
  )
}
type Exchange = { q: string; answer: string; seq: number; cycleId: number; at: number }
const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
let history: Exchange[] = []
function Ask() {
  const [text, set] = useState(''),
    [loading, busy] = useState(false),
    [error, err] = useState(''),
    [list, update] = useState(history),
    [listening, listen] = useState(false)
  const mic = useRef<any>(null),
    online = useLive((s) => s.connected)
  useEffect(() => () => mic.current?.abort(), [])
  async function ask(q: string) {
    if (!q.trim() || loading) return
    busy(true)
    err('')
    try {
      const data = await api('/ask', { question: q })
      history = [{ ...data, q }, ...history].slice(0, 20)
      update(history)
      set('')
    } catch (e: any) {
      set(q)
      err(e.message)
    } finally {
      busy(false)
    }
  }
  function voice() {
    if (listening) return mic.current?.stop()
    try {
      const rec = (mic.current = new Speech())
      rec.lang = 'en-IN'
      rec.onstart = () => listen(true)
      rec.onend = () => listen(false)
      rec.onresult = (e: any) => set(e.results[0][0].transcript)
      rec.onerror = () => err('Voice unavailable. Check microphone access or type a question.')
      rec.start()
    } catch {
      err('Could not start voice input.')
    }
  }
  return (
    <div className="stack">
      <div className="flex flex-wrap gap-2">
        {['Who is the top scorer?', 'Current score?', 'Last over?', 'Required rate?'].map((q) => (
          <button className="chip typed" key={q} disabled={!online || loading} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="inlineform"
        onSubmit={(e) => {
          e.preventDefault()
          ask(text)
        }}
      >
        <input
          type="text"
          aria-label="Question"
          placeholder="Ask about the match"
          maxLength={250}
          minLength={3}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        {Speech && (
          <button
            className={'icon ' + (listening ? 'listening' : '')}
            aria-label="Voice input"
            type="button"
            onClick={voice}
          >
            {listening ? <Square /> : <Mic />}
          </button>
        )}
        <Action
          busy={loading}
          aria-label="Send question"
          disabled={!online || loading || text.trim().length < 3}
        >
          <Send size={17} />
        </Action>
      </form>
      {!Speech && <small>Voice input is unavailable here. You can type a question.</small>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => ask(text)}>Retry</button>
        </p>
      )}
      {loading && <Trace compact label="Reading match data" />}
      {list.map((x, k) => (
        <div className="answer" key={x.q + x.seq + k}>
          <small>{x.q}</small>
          <p>{x.answer}</p>
          <small>
            Match {x.cycleId} · #{x.seq} · {time(x.at)}{' '}
            <button
              aria-label="Copy answer"
              onClick={() =>
                navigator.clipboard
                  .writeText(x.answer)
                  .then(() => notify('Copied'))
                  .catch(() => notify('Copy unavailable'))
              }
            >
              <Copy size={14} />
            </button>
          </small>
        </div>
      ))}
      {!!list.length && (
        <button onClick={() => update((history = []))}>
          <Trash2 size={15} /> Clear history
        </button>
      )}
    </div>
  )
}
function Content({ name }: { name: string }) {
  const snapshot = useLive((s) =>
      [
        'Sign in',
        'Create account',
        'Profile',
        'My Profile',
        'Make it yours',
        'Appearance',
        'Change password',
        'Prediction History',
        'Ask the Match',
      ].includes(name)
        ? undefined
        : s.archive || s.snapshot,
    ),
    p = useLive((s) => s.player),
    after = useLive((s) => s.after),
    connected = useLive((s) => s.connected)
  const [error, err] = useState(''),
    [busy, set] = useState(false)
  if (
    [
      'Create account',
      'Sign in',
      'Profile',
      'My Profile',
      'Make it yours',
      'Appearance',
      'Change password',
      'Prediction History',
    ].includes(name)
  )
    return <Account name={name} />
  if (name === 'Menu' || name === 'Account Settings') return <Settings />
  if (name === 'Notifications') return <Notifications />
  if (name === 'Ask the Match') return <Ask />
  if (name === 'Chat rules')
    return (
      <p>
        Keep it about cricket. No threats, insults, hate or spam. Messages are checked before
        publication. Limit of five submissions every ten seconds.
      </p>
    )
  if (!snapshot && !['Remove profile picture', 'Sign out'].includes(name)) return null
  const m = snapshot?.match!,
    i = m && current(m)
  if (name === 'Delivery details') {
    const ball = read().replay!
    return (
      <div className="stack">
        <h3>
          Match {ball.cycleId} · Innings {ball.innings} · {ball.label}
        </h3>
        <p>
          {ball.bowler} to {ball.batter}
        </p>
        <b>
          {ball.score}/{ball.wickets}
        </b>
        <p>{ball.commentary || fact(ball)}</p>
        {ball.milestones?.map((x) => (
          <strong key={x}>{x}</strong>
        ))}
        {ball.shot && (
          <button className="chip" onClick={() => sheet('Shot replay')}>
            Simulated shot replay
          </button>
        )}
        <Link
          className="primary"
          to={m.result ? '/archive/' + ball.cycleId : '/commentary'}
          onClick={() => sheet()}
        >
          View match
        </Link>
      </div>
    )
  }
  if (name === 'Prediction details') {
    const chosen = read().prediction!
    return (
      <div className="stack">
        <h3>
          Match {chosen.cycleId} · Innings {chosen.innings} · Over {chosen.over}
        </h3>
        <p>Your pick · {chosen.bucket} runs</p>
        <b>
          {chosen.status === 'settled'
            ? chosen.runs + ' runs scored · +' + chosen.points + ' points'
            : chosen.status === 'void'
              ? 'Incomplete or unplayed over · no points'
              : 'Waiting for this over to finish'}
        </b>
        <p>An exact pick earns 10 points. An adjacent range earns 3.</p>
      </div>
    )
  }
  if (name === 'Match info')
    return (
      <div className="stack">
        <h3>Simulated T20 · Match {m.cycleId}</h3>
        <p>{tossText(m)}.</p>
        <p>Two innings, 20 overs per side. Six legal balls per over. A no-ball awards a free hit.</p>
        {m.sides.map((s) => (
          <b key={s.team}>
            {sidesOf(m)[s.team].name} · {s.runs}/{s.wickets} ({overs(s.legal)})
          </b>
        ))}
        <p>{m.result || 'Innings ' + m.innings + ' · ' + (120 - i.legal) + ' balls remaining'}</p>
        <Link className="primary" onClick={() => sheet()} to="/lineups">
          View lineups
        </Link>
      </div>
    )
  if (p?.name === name) return <Profile name={name} snapshot={snapshot!} />
  const t = sidesOf(m).findIndex((team) => team.name === name)
  if (t !== -1)
    return (
      <>
        <TeamInfo m={m} k={t} />
        <Link className="primary w-full" to="/lineups" onClick={() => sheet()}>
          Playing XI
        </Link>
      </>
    )
  if (name === 'Match highlights' || name === 'Last result')
    return <Results snapshot={snapshot!} latest={name === 'Last result'} />
  if (['Shot replay', 'Wagon wheel', 'Pitch map'].includes(name))
    return (
      <Suspense fallback={<Trace label="Reading delivery data" />}>
        <Maps
          {...snapshot!}
          pitch={name === 'Pitch map'}
          replay={name === 'Shot replay' ? read().replay : undefined}
        />
      </Suspense>
    )
  return (
    <div className="stack">
      <p>
        {name === 'Confirm prediction'
          ? 'Your choice is final for this over. Predictions close at the first delivery.'
          : name + '?'}
      </p>
      {error && <p role="alert">{error}</p>}
      <Action
        busy={busy}
        pending={name === 'Confirm prediction' ? 'Submitting pick...' : 'Working...'}
        variant={name === 'Confirm prediction' ? 'chomper' : 'trace'}
        failed={!!error}
        disabled={!connected && name !== 'Sign out'}
        onClick={async () => {
          set(true)
          patch({ working: true })
          try {
            await after?.()
          } catch (e: any) {
            err(e.message)
          } finally {
            patch({ working: false })
            set(false)
          }
        }}
      >
        Confirm
      </Action>
    </div>
  )
}
function profilesInSheet(n: string) {
  return (
    teams.some((t) => t.players.includes(n)) ||
    ['Shot replay', 'Wagon wheel', 'Pitch map', 'Last result', 'Match highlights'].includes(n)
  )
}
export function Sheets() {
  const name = useLive((s) => s.sheet),
    working = useLive((s) => s.working)
  const last = useRef(''),
    focus = useRef<HTMLElement | null>(null)
  const drag = useRef<number | null>(null)
  if (name) last.current = name
  return (
    <Dialog.Root
      open={!!name}
      onOpenChange={(open) => {
        if (!open && !working) sheet()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={
            'dialog ' +
            (['Sign in', 'Create account'].includes(last.current)
              ? 'authBox '
              : last.current === 'Ask the Match'
                ? 'assistantDrawer '
                : '') +
            (profilesInSheet(last.current) ? 'wide' : '')
          }
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            focus.current = document.activeElement as HTMLElement
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            focus.current?.focus()
          }}
        >
          <div
            className="panelTitle"
            onPointerDown={(e) => {
              if (window.innerWidth > 820 || (e.target as HTMLElement).closest('button')) return
              drag.current = e.clientY
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (drag.current != null)
                e.currentTarget.parentElement!.style.transform =
                  'translateY(' + Math.max(0, e.clientY - drag.current) + 'px)'
            }}
            onPointerCancel={(e) => {
              drag.current = null
              e.currentTarget.parentElement!.style.transform = ''
            }}
            onPointerUp={(e) => {
              if (!working && drag.current != null && e.clientY - drag.current > 75) sheet()
              drag.current = null
              e.currentTarget.parentElement!.style.transform = ''
            }}
          >
            <Dialog.Title>{last.current}</Dialog.Title>
            <Dialog.Close disabled={working} className="icon" aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          <div className="pad">
            <Content key={last.current} name={last.current} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
