import { Trace } from './trace'
import { useRef, lazy, Suspense, useCallback, useEffect, useState, memo } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { motion, MotionConfig } from 'motion/react'
import {
  Bell,
  House,
  CircleCheck,
  CircleAlert,
  X,
  Radio,
  Target,
  MessagesSquare,
  Trophy,
  Menu,
  UserRound,
  ArrowLeft,
  WifiOff,
  Activity,
} from 'lucide-react'
import { useLive, patch, start, sheet, queries, time } from './live'
import { Hero, Field, Feed, Scorecard, Lineups, Mini } from './match'
import { Predict, Leaders, Chat, History, Admin } from './social'
const Sheets = lazy(() => import('./sheets').then((m) => ({ default: m.Sheets })))
import './style.css'
import './mobile.css'
import './broadcast.css'
import './experience.css'
import './season.css'
import { MatchDirectory, FixturePage } from './matches'
import './matches.css'
import { Home, ArchivePage } from './home'
import { Avatar } from './avatar'
const Charts = lazy(() => import('./charts'))
import Intro from './intro'
const top = [
  ['/live', 'Overview'],
  ['/commentary', 'Commentary'],
  ['/scorecard', 'Scorecard'],
  ['/analytics', 'Analytics'],
  ['/lineups', 'Lineups'],
]
const destinations = [
  ['/', 'Home', House],
  ['/matches', 'Matches', Radio],
  ['/predictions', 'Predictions', Target],
  ['/leaderboard', 'Leaderboard', Trophy],
  ['/fans', 'Fan Zone', MessagesSquare],
] as const
export function Logo() {
  return (
    <Link to="/" className="brand" aria-label="Krikbuzz Live home">
      <svg viewBox="0 0 44 34" width="42" fill="currentColor">
        <path d="M0 27 13 6h6L6 27zm9 0L22 6h6L15 27z" />
        <circle cx="31" cy="16.5" r="12" />
        <path
          d="M23 8q12 4 15 17m-17-14q11 4 14 16"
          stroke="var(--blue)"
          strokeWidth="1.9"
          strokeDasharray="2 1"
          fill="none"
        />
      </svg>
      KRIKBUZZ <span>LIVE</span>
    </Link>
  )
}
const Topbar = memo(function Topbar() {
  const user = useLive((s) => s.session?.user),
    alertDot = useLive((s) => s.alertDot),
    unread = useLive((s) => s.unread)
  const path = useLocation().pathname
  const profile = useLive(
    (s) => s.sheet === 'Profile' || s.sheet === 'Sign in' || s.sheet === 'My Profile',
  )
  const active = (href: string) =>
    href === '/matches'
      ? top.some((t) => t[0] === path) ||
        path.startsWith('/archive/') ||
        path.startsWith('/matches') ||
        path.startsWith('/fixture/')
      : path === href
  return (
    <header
      className={path.startsWith('/matches') || path.startsWith('/fixture/') ? 'directoryHeader' : ''}
    >
      <div className="wrap bar">
        <Logo />
        <nav className="desktop">
          {destinations.map(([href, label, I]) => (
            <Link className={active(href) ? 'active' : ''} key={href} to={href}>
              {active(href) && <motion.i layoutId="navLine" className="navMark" />}
              {href === '/matches' && <i className="redDot" />}
              {label}
              {href === '/fans' && !!unread && <small>{unread}</small>}
            </Link>
          ))}
        </nav>
        <div className="tools">
          <button
            className="ask"
            title="Ask about the live match"
            aria-label="Match AI"
            onClick={() => sheet('Ask the Match')}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 28 28"
              aria-hidden="true"
              fill="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                d="M9 3h10a6.5 6.5 0 0 1 6.5 6.5v6a6.5 6.5 0 0 1-6.5 6.5h-7.5L5 25.5v-5A6.5 6.5 0 0 1 2.5 15.4V9.5A6.5 6.5 0 0 1 9 3Z"
              />
              <g transform="rotate(45 13 12.5)">
                <rect x="11.8" y="4" width="2.4" height="5.3" rx="1" />
                <rect x="10.3" y="9.8" width="5.4" height="10.2" rx="1.3" />
              </g>
              <circle className="aiBall" cx="18.8" cy="16.2" r="2.4" />
            </svg>
            <span>Match AI</span>
          </button>
          <button className="icon" aria-label="Notifications" onClick={() => sheet('Notifications')}>
            <Bell />
            {alertDot && <i className="bellDot" />}
          </button>
          <button
            className={user ? 'userButton' : 'login'}
            aria-label={user ? 'Profile' : 'Sign in'}
            onClick={() => sheet(user ? 'Profile' : 'Sign in')}
          >
            {user ? (
              <Avatar user={user} />
            ) : (
              <>
                <UserRound size={17} />
                Sign in
              </>
            )}
          </button>
          <button className="icon hamburger" aria-label="Menu" onClick={() => sheet('Menu')}>
            <Menu />
          </button>
        </div>
      </div>
      <nav aria-label="Bottom navigation" className="bottom">
        {[destinations[0], destinations[1], destinations[2], destinations[4]].map(
          ([href, label, I]) => (
            <Link key={href} to={href} className={active(href) && !profile ? 'active' : ''}>
              {active(href) && !profile && <motion.i className="currentNav" layoutId="bottomActive" />}
              <I />
              {href === '/predictions' ? 'Predict' : label}
              {href === '/fans' && !!unread && <small>{unread}</small>}
            </Link>
          ),
        )}
        <button
          aria-label="Profile"
          className={profile ? 'active' : ''}
          onClick={() => sheet(user ? 'Profile' : 'Sign in')}
        >
          {profile && <motion.i className="currentNav" layoutId="bottomActive" />}
          {user ? (
            <Avatar user={user} fallback={user.email?.trim().charAt(0).toUpperCase()} />
          ) : (
            <UserRound />
          )}
          Profile
        </button>
      </nav>
    </header>
  )
})
export function Loader() {
  return <Trace label="Loading analytics" />
}
function Toast() {
  const message = useLive((s) => s.toast)
  if (!message) return null
  const [title, ...rest] = message.split(' · '),
    error = /failed|unavailable|locked|lost|incorrect|closed/i.test(title)
  const Icon = error ? CircleAlert : CircleCheck
  return (
    <div className="toast" role={error ? 'alert' : 'status'} key={message}>
      <Icon size={19} />
      <div>
        <b>{title}</b>
        {rest.length > 0 && <p>{rest.join(' · ')}</p>}
      </div>
      <button aria-label="Dismiss notification" onClick={() => patch({ toast: '' })}>
        <X size={17} />
      </button>
    </div>
  )
}
// A one-time preview also works for returning fans. Refresh restores the normal launch.
const launchUrl = new URL(window.location.href)
const replayIntro = launchUrl.searchParams.get('intro') === '1'
const googleEntry = launchUrl.searchParams.get('auth') === 'google'
if (googleEntry) {
  launchUrl.searchParams.delete('auth')
  window.history.replaceState(window.history.state, '', launchUrl)
}
if (replayIntro) {
  launchUrl.searchParams.delete('intro')
  window.history.replaceState(window.history.state, '', launchUrl)
}

function App() {
  const reduce = useLive((s) => s.reduce),
    session = useLive((s) => s.session),
    path = useLocation().pathname
  const [intro, setIntro] = useState(
    () =>
      !googleEntry &&
      !reduce &&
      (replayIntro || (!sessionStorage.cricketSplash && !localStorage.signedIn)),
  )
  const finishIntro = useCallback(() => {
    sessionStorage.cricketSplash = '1'
    setIntro(false)
  }, [])
  const showingIntro = intro && !reduce && (!session || replayIntro)
  useEffect(() => {
    if ((session && !replayIntro) || reduce) finishIntro()
  }, [session, reduce, finishIntro])
  useEffect(() => {
    const visibility = () => {
      document.documentElement.toggleAttribute('data-paused', document.hidden)
    }
    document.addEventListener('visibilitychange', visibility)
    const observer = new MutationObserver(() =>
      patch({ reduce: document.documentElement.dataset.reduce === 'true' }),
    )
    observer.observe(document.documentElement, { attributes: true })
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])
  useEffect(() => {
    window.scrollTo(0, 0)
    sheet()
    document.querySelector('.tabrow a.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [path])
  const restoring = useLive((s) => s.restoring)
  const googlePending = useRef(googleEntry)
  useEffect(() => {
    if (!googlePending.current || restoring) return
    googlePending.current = false
    if (!session) sheet('Sign in')
  }, [restoring, session])
  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
      <div inert={showingIntro}>
        <Topbar />
        <Board />
      </div>
      {showingIntro && <Intro done={finishIntro} />}
      <Suspense fallback={null}>
        <Sheets />
      </Suspense>
      <Toast />
    </MotionConfig>
  )
}
function Board() {
  const path = useLocation().pathname,
    nav = useNavigate(),
    snapshot = useLive((s) => (path.startsWith('/archive/') ? undefined : s.snapshot)),
    connected = useLive((s) => s.connected),
    issue = useLive((s) => s.issue),
    reduce = useLive((s) => s.reduce)
  const hub = top.some((t) => t[0] === path),
    live = path === '/live'
  return (
    <main
      className={
        path.startsWith('/matches') || path.startsWith('/fixture/') ? 'wrap directoryMain' : 'wrap'
      }
    >
      {issue && (
        <div className="banner" role="status">
          <WifiOff size={16} />
          <Trace label={issue} compact />
          {snapshot ? ' · Saved at ' + time(snapshot.match.updatedAt) : ' · Waiting for match data'}
        </div>
      )}
      {path.startsWith('/matches') || path.startsWith('/fixture/') ? (
        !snapshot ? (
          <Trace label="Loading matches" />
        ) : path.startsWith('/fixture/') ? (
          <FixturePage
            key={path.split('/')[2]}
            id={Number(path.split('/')[2])}
            match={snapshot.match}
          />
        ) : (
          <MatchDirectory snapshot={snapshot} connected={connected} />
        )
      ) : path.startsWith('/archive/') ? (
        <ArchivePage key={path} id={Number(path.split('/')[2])} tab={path.split('/')[3] || 'summary'} />
      ) : path === '/' ? (
        <Home snapshot={snapshot} connected={connected} />
      ) : !snapshot ? (
        <Trace label={path === '/scorecard' ? 'Loading scorecard' : 'Loading match data'} />
      ) : (
        <>
          <Mini m={snapshot.match} connected={connected} />
          <Hero m={snapshot.match} connected={connected} />
          {hub ? (
            <div className="tabrow">
              <nav aria-label="Match tabs">
                {top.map(([url, label]) => (
                  <NavLink key={url} to={url}>
                    {label}
                    {path === url && (
                      <motion.div
                        layoutId="line"
                        transition={{ duration: reduce ? 0 : 0.24, ease: [0.2, 0, 0, 1] }}
                      />
                    )}
                  </NavLink>
                ))}
              </nav>
              <span className="status">
                <Activity size={16} />
                {connected ? 'Live updates' : issue || 'Connecting'}{' '}
                <time>{time(snapshot.match.updatedAt)}</time>
              </span>
            </div>
          ) : (
            <div className="back">
              <button onClick={() => (window.history.state?.idx ? nav(-1) : nav('/'))}>
                <ArrowLeft size={17} />
                Back
              </button>
              <Link to="/live">Match centre</Link>
            </div>
          )}
          <div key={path} className="enter">
            {path === '/analytics' ? (
              <Suspense fallback={<Loader />}>
                <Charts {...snapshot} />
              </Suspense>
            ) : path === '/lineups' ? (
              <Lineups m={snapshot.match} />
            ) : path === '/leaderboard' ? (
              <Leaders />
            ) : path === '/admin' ? (
              <Admin />
            ) : (
              <div className="columns">
                <div className="stack">
                  {live ? (
                    <>
                      <Field {...snapshot} />
                      <Feed {...snapshot} />
                    </>
                  ) : path === '/commentary' ? (
                    <Feed {...snapshot} />
                  ) : path === '/scorecard' ? (
                    <Scorecard {...snapshot} />
                  ) : path === '/predictions' ? (
                    <>
                      <Predict m={snapshot.match} />
                      <History />
                    </>
                  ) : path === '/fans' ? (
                    <Chat />
                  ) : (
                    <Link to="/live">Return to live matches</Link>
                  )}
                </div>
                <aside className="stack">
                  {path === '/predictions' ? (
                    <Leaders />
                  ) : (
                    <>
                      <Predict m={snapshot.match} />
                      <Suspense fallback={<Loader />}>
                        <Charts {...snapshot} compact />
                      </Suspense>
                      <Leaders compact />
                    </>
                  )}
                </aside>
              </div>
            )}
          </div>
        </>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queries}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
void start()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
