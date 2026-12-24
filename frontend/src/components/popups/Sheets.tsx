import { Ask } from '../../features/assistant/Ask'
import { Notifications } from '../../features/notifications/Notifications'
import { Account, signOut } from '../../features/profile/Account'
import { Action } from '../ui/Action'
import { Profile, TeamInfo } from '../../features/matches/Players'
import { Results } from '../../features/matches/Results'
import { lazy, Suspense } from 'react'
import { Trace } from '../loaders/Trace'
import { useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Link } from 'react-router-dom'
import { X, ChevronRight } from 'lucide-react'
import { patch, sheet, read, useLive } from '../../stores/live'
import { chime } from '../../utils/chime'
import { fact, teams, sidesOf, tossText, current, overs } from '../../../../shared/model'

const Maps = lazy(() => import('../../features/analytics/Maps'))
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
