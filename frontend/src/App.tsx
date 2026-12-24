import { Topbar } from './components/layout/Topbar'
import { top } from './routes/navigation'
import { Trace } from './components/loaders/Trace'
import { useRef, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'motion/react'
import { CircleCheck, CircleAlert, X, ArrowLeft, WifiOff, Activity } from 'lucide-react'
import { useLive, patch, sheet } from './stores/live'
import { time } from './utils/format'
import { Hero, Field, Feed, Scorecard, Mini } from './components/cricket/Scoreboard'
import { Lineups } from './features/matches/Players'
import { Predict, History } from './features/predictions/Predictions'
import { Leaders } from './features/leaderboard/Leaders'
import { Chat } from './features/chat/Chat'
import { Admin } from './pages/Admin'
import './styles/style.css'
import './styles/mobile.css'
import './styles/broadcast.css'
import './styles/experience.css'
import './styles/season.css'
import { MatchDirectory, FixturePage } from './features/matches/Directory'
import './styles/matches.css'
import { Home, ArchivePage } from './pages/Home'
import Intro from './components/animations/Intro'

const Sheets = lazy(() => import('./components/popups/Sheets').then((m) => ({ default: m.Sheets })))
const Charts = lazy(() => import('./components/charts/Charts'))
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

export function App() {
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
    if (!googlePending.current || (restoring && localStorage.signedIn)) return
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
  const unavailable = !!issue && !snapshot && !path.startsWith('/archive/')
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
          {issue}
          {snapshot && ' · Saved at ' + time(snapshot.match.updatedAt)}
        </div>
      )}
      {unavailable ? (
        <section className="panel pad stack">
          <h2>{issue === 'Offline' ? 'No saved match on this device' : 'Can’t reach the match yet'}</h2>
          <p>Scores will load automatically when your connection returns.</p>
          <button className="chip" onClick={() => window.dispatchEvent(new Event('krikbuzz:retry'))}>
            Try again
          </button>
        </section>
      ) : path.startsWith('/matches') || path.startsWith('/fixture/') ? (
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
