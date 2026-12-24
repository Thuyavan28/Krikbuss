import { lazy, Suspense, useState, useMemo, useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Scores } from '../features/matches/Directory'
import { useResults, type Result } from '../hooks/useMatchHistory'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, ArrowRight, ArrowLeft, ChevronRight, Radio, Trophy } from 'lucide-react'
import { api } from '../services/api'
import { useLive, sheet, patch } from '../stores/live'
import { eventName } from '../utils/format'
import { Crest } from '../components/cricket/TeamIcons'
import { Scorecard } from '../components/cricket/Scoreboard'
import { Lineups } from '../features/matches/Players'
import { ArchiveContext } from '../context/ArchiveContext'
import { openPlayer } from '../components/cricket/Person'
import { Trace } from '../components/loaders/Trace'
import {
  current,
  rate,
  overs,
  sidesOf,
  tossText,
  fact,
  mark,
  type Snapshot,
  type Match,
  type Stat,
} from '../../../shared/model'
import { awards, profiles } from '../../../shared/roster'

const Charts = lazy(() => import('../components/charts/Charts'))
type Past = Snapshot & { summaries: { innings: number; source: string; highlights: string[] }[] }
const date = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const archive = (id: number) => '/archive/' + id
function usePast(id?: number) {
  return useQuery<Past>({
    queryKey: ['archive', id],
    queryFn: () => api(archive(id!)),
    enabled: !!id,
    staleTime: 60000,
  })
}
const shots = ['drive', 'bowl', 'field', 'catch']
function CoverPhotos() {
  const reduce = useLive((s) => s.reduce)
  const layer = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  useEffect(() => {
    if (reduce) return
    const photos = layer.current!.querySelectorAll('img')
    const timer = window.setInterval(() => {
      if (document.hidden || !layer.current || layer.current.getBoundingClientRect().bottom <= 0) return
      setActive((previous) => {
        for (let step = 1; step < shots.length; step++) {
          const next = (previous + step) % shots.length
          if (photos[next].complete && photos[next].naturalWidth) return next
        }
        return previous
      })
    }, 4500)
    return () => window.clearInterval(timer)
  }, [reduce])
  return (
    <div ref={layer} className="coverPhotos" aria-hidden="true">
      {shots.map((shot, index) => (
        <img
          key={shot}
          src={'/images/' + shot + '.webp'}
          alt=""
          className={shot}
          data-active={active === index}
          fetchPriority={index ? 'low' : 'high'}
        />
      ))}
    </div>
  )
}
function Feature({ snapshot, connected }: { snapshot?: Snapshot; connected: boolean }) {
  const user = useLive((s) => s.session?.user),
    restoring = useLive((s) => s.restoring)
  const [newHere, set] = useState(!localStorage.welcomed)
  const welcome = !user && newHere && (!restoring || !localStorage.signedIn),
    m = snapshot?.match,
    i = m && current(m)
  return (
    <section className={'cover ' + (welcome ? 'welcome' : '')}>
      <CoverPhotos />
      <div className="kicker">
        <i />{' '}
        {welcome
          ? 'Welcome to Krikbuzz Live'
          : user
            ? 'Coastal T20 · Hi, ' + user.name.split(' ')[0]
            : 'Coastal T20 Series'}
      </div>
      {welcome ? (
        <>
          <h1>
            Every ball.
            <br />
            <em>Your call.</em>
          </h1>
          <p>Follow live scores, predict the next over and join the fans.</p>
          <div className="cta">
            <button onClick={() => sheet('Sign in')}>
              Sign in <ArrowRight size={17} />
            </button>
            <button onClick={() => sheet('Create account')}>Create account</button>
          </div>
          <button
            className="browse"
            onClick={() => {
              localStorage.welcomed = '1'
              set(false)
            }}
          >
            Explore matches <ChevronRight size={16} />
          </button>
        </>
      ) : m && i ? (
        <>
          <h1>
            {sidesOf(m)[m.sides[0].team].name}
            <br />
            <em>
              <span>vs</span> {sidesOf(m)[1 - m.sides[0].team].name}
            </em>
          </h1>
          <div className="coverScore">
            <b>{m.result ? 'FINAL' : connected ? 'LIVE' : 'SAVED'}</b>
            {sidesOf(m)[i.team].short} {i.runs}/{i.wickets} <span>({overs(i.legal)} ov)</span>
          </div>
          <div className="cta">
            <Link to="/live">
              View Match Centre <ArrowUpRight size={18} />
            </Link>
          </div>
        </>
      ) : (
        <h1>
          Coastal
          <br />
          <em>T20 Series</em>
        </h1>
      )}
    </section>
  )
}
function MatchCard({ m, connected }: { m: Match; connected: boolean }) {
  const i = current(m),
    chase = m.innings === 2,
    need = m.target - i.runs,
    left = 120 - i.legal
  return (
    <Link className="gameCard" to={m.result ? archive(m.cycleId) : '/live'} state={{ fromHome: true }}>
      <div className="cardMeta">
        <b>{m.result ? 'FINAL' : connected ? 'LIVE' : 'SAVED'}</b> Simulated T20 · Match {m.cycleId}
        <ArrowUpRight />
      </div>
      <Scores clubs={m.clubs} sides={m.sides} />
      <div className="pace">
        <span>{chase ? '2nd' : '1st'} innings</span>
        <span>CRR {rate(i.runs, i.legal)}</span>
        {chase && !i.done && <span>RRR {rate(need, left)}</span>}
      </div>
      <div className="gameFoot">
        <div>
          <b>
            {m.result ||
              (i.done
                ? 'Innings break'
                : chase
                  ? sidesOf(m)[i.team].short + ' need ' + need + ' from ' + left + ' balls'
                  : sidesOf(m)[i.team].short + ' batting · ' + left + ' balls left')}
          </b>
          <small>{tossText(m)}</small>
        </div>
        <span>
          View match <ArrowRight size={15} />
        </span>
      </div>
    </Link>
  )
}
function moments(snap: Snapshot) {
  const { balls, match: m } = snap
  return balls
    .slice()
    .reverse()
    .filter((b) => b.milestones?.length || b.end || b.wicket || b.batRuns >= 4)
    .map((b) => ({
      b,
      name: b.wicket ? b.bowler : b.batter,
      title: b.end ? (b.innings === 2 ? 'Result' : 'Innings break') : b.milestones?.[0] || eventName(b),
      body: b.end
        ? b.innings === 2
          ? m.result
          : sidesOf(m)[m.sides[0].team].short + ' finish on ' + b.score + '/' + b.wickets
        : fact(b),
    }))
}
function Highlights({
  snapshot,
  heading = 'Match highlights',
  previous = false,
  full = false,
}: {
  snapshot: Snapshot
  heading?: string
  previous?: boolean
  full?: boolean
}) {
  const events = useMemo(() => moments(snapshot), [snapshot.balls, snapshot.match.result])
  const [more, toggle] = useState(false)
  const types = new Set<string>()
  const selected =
    more || full
      ? events
      : events.filter(({ title }) => {
          if (types.has(title) || types.size === 3) return false
          types.add(title)
          return true
        })
  return (
    <section className="highlights" aria-label={heading}>
      <div className="sectionHead">
        <h2>{heading}</h2>
        {previous ? (
          <Link to={archive(snapshot.match.cycleId) + '/highlights'} state={{ fromHome: true }}>
            View all <ChevronRight size={16} />
          </Link>
        ) : (!full && events.length > selected.length) || more ? (
          <button onClick={() => toggle(!more)}>
            {more ? 'Show less' : 'View all'} <ChevronRight size={16} />
          </button>
        ) : null}
      </div>
      {previous && (
        <p className="previousResult">
          {snapshot.match.sides
            .map(
              (side) => sidesOf(snapshot.match)[side.team].short + ' ' + side.runs + '/' + side.wickets,
            )
            .join(' · ')}
        </p>
      )}
      {!events.length && !previous && <p>Boundaries, milestones and wickets will appear here.</p>}
      <div className="moments">
        {selected.map(({ b, name, title, body }) => (
          <button
            key={b.seq}
            className="moment"
            onClick={() => {
              patch({ archive: snapshot, replay: b })
              sheet('Delivery details')
            }}
          >
            <Crest team={profiles[name].teamIndex} />
            <div>
              <small>
                Match {b.cycleId} · Inn {b.innings} · {b.label} ov
              </small>
              <h3>{title}</h3>
              <p>{body}</p>
              <span className="momentDetails">
                View details <ArrowUpRight size={14} />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}
function Performers({ snapshot, results }: { snapshot: Snapshot; results: Result[] }) {
  const [completed, select] = useState(false),
    [id, pick] = useState(0)
  const past = usePast(completed ? id || results[0]?.cycleId : undefined),
    source = completed ? past.data : snapshot
  const m = source?.match
  const list = m?.players.flat() || []
  const top = (f: (p: Stat) => number, bowl = false, min = 1) =>
    list.filter((p) => (bowl ? p.bowled : p.balls) >= min).sort((a, b) => f(b) - f(a))[0]
  const picks: [string, Stat | undefined, (s: Stat) => string | number][] = [
    ['Most runs', top((p) => p.runs), (p) => p.runs],
    ['Most wickets', top((p) => p.wickets, true), (p) => p.wickets],
    ['Strike rate', top((p) => p.runs / p.balls), (p) => rate(p.runs, p.balls, 100)],
    ['Best economy', top((p) => -p.conceded / p.bowled, true), (p) => rate(p.conceded, p.bowled)],
    ['Most sixes', top((p) => p.sixes), (p) => p.sixes],
    ['Player of the Match', m?.result ? awards(m).player : undefined, (p) => 'MVP'],
  ]
  return (
    <section>
      <div className="sectionHead">
        <h2>Top performers</h2>
      </div>
      <div className="performTabs">
        <button aria-pressed={!completed} onClick={() => select(false)}>
          Current match
        </button>
        <button aria-pressed={completed} onClick={() => select(true)}>
          Completed matches
        </button>
        {completed && !!results.length && (
          <select
            aria-label="Choose completed match"
            value={id || results[0].cycleId}
            onChange={(e) => pick(+e.target.value)}
          >
            {results.map((c) => (
              <option key={c.cycleId} value={c.cycleId}>
                Match {c.cycleId}
              </option>
            ))}
          </select>
        )}
      </div>
      {m ? (
        <div className="performers">
          {picks.map(([label, p, value]) => (
            <button
              key={label}
              disabled={!p}
              onClick={() => p && openPlayer(p.name, completed ? source : undefined)}
            >
              {p && <Crest team={profiles[p.name].teamIndex} />}
              <div>
                <small>{label}</small>
                <h3>
                  {p?.name || (label === 'Player of the Match' ? 'After the result' : 'Awaiting play')}
                </h3>
              </div>
              <b>{p && value(p)}</b>
            </button>
          ))}
        </div>
      ) : (
        <p>
          {past.error?.message ||
            (past.isLoading ? 'Loading performances...' : 'No completed matches yet.')}
        </p>
      )}
    </section>
  )
}
function Discovery({ snapshot, connected }: { snapshot: Snapshot; connected: boolean }) {
  const m = snapshot.match
  const history = useResults(m)
  const results = history.data?.pages.flatMap((p) => p.items) || [],
    prev = usePast(results.find((result) => result.cycleId < m.cycleId)?.cycleId)
  return (
    <>
      <MatchCard m={m} connected={connected} />
      <Highlights
        key={m.cycleId}
        snapshot={snapshot}
        heading={m.result || !connected ? 'Match highlights' : 'Live highlights'}
      />
      {prev.data && <Highlights snapshot={prev.data} heading="Last match highlights" previous />}
      <Performers snapshot={snapshot} results={results} />
    </>
  )
}
export function Home({ snapshot, connected }: { snapshot?: Snapshot; connected: boolean }) {
  return (
    <div className="home enter">
      <Feature snapshot={snapshot} connected={connected} />
      {snapshot ? (
        <Discovery snapshot={snapshot} connected={connected} />
      ) : (
        <Trace label="Loading matches" />
      )}
    </div>
  )
}
function Overs({ data }: { data: Past }) {
  const [innings, choose] = useState(1)
  const teams = sidesOf(data.match)
  const groups = new Map<number, Snapshot['balls']>()
  for (const b of data.balls) {
    if (b.innings !== innings) continue
    if (!groups.has(b.over)) groups.set(b.over, [])
    groups.get(b.over)!.push(b)
  }
  return (
    <section className="overBook panel">
      <div className="inningsChoice">
        {data.match.sides.map((side, k) => (
          <button key={k} aria-pressed={innings === k + 1} onClick={() => choose(k + 1)}>
            {teams[side.team].short} · {k === 0 ? '1st' : '2nd'} innings
          </button>
        ))}
      </div>
      <div className="overGrid overLabels">
        <span>Over</span>
        <span>Balls</span>
        <span>Runs</span>
      </div>
      {[...groups].reverse().map(([over, balls]) => {
        const end = balls.at(-1)!
        const batters = [...new Set(balls.map((b) => b.batter))]
        const total = balls.reduce((sum, b) => sum + b.total, 0)
        return (
          <div key={over} className="overGrid overLine">
            <div>
              <strong>Ov {over}</strong>
              <small>
                {end.score}/{end.wickets}
              </small>
            </div>
            <div>
              <p>
                {balls[0].bowler} to {batters.join(' & ')}
              </p>
              <div className="overBalls">
                {balls.map((b) => (
                  <button
                    key={b.seq}
                    className={
                      b.wicket ? 'fall' : b.batRuns === 6 ? 'six' : b.batRuns === 4 ? 'four' : ''
                    }
                    aria-label={b.label + ' · ' + fact(b)}
                    onClick={() => {
                      patch({ archive: data, replay: b })
                      sheet('Delivery details')
                    }}
                  >
                    {mark(b)}
                  </button>
                ))}
              </div>
            </div>
            <strong>{total}</strong>
          </div>
        )
      })}
      {!groups.size && <p className="pad">No recorded deliveries for this innings.</p>}
    </section>
  )
}
export function ArchivePage({ id, tab }: { id: number; tab: string }) {
  const { state } = useLocation()
  const back = state?.fromHome ? '/' : '/matches/completed'
  const { data, error, refetch, isPaused } = usePast(id)
  if (!data)
    return error || !id || isPaused ? (
      <div className="panel pad stack">
        <h2>Match unavailable</h2>
        <p>{isPaused ? 'Reconnect to open this archived match.' : error?.message}</p>
        <button className="primary" onClick={() => refetch()}>
          Retry
        </button>
        <Link to={back} replace={!!state?.fromHome}>
          {state?.fromHome ? 'Home' : 'Completed matches'}
        </Link>
      </div>
    ) : (
      <Trace label="Opening archived match" />
    )
  const m = data.match,
    { player } = awards(m)
  const pair = sidesOf(m)
  const tabs = [
    ['summary', 'Summary'],
    ['scorecard', 'Scorecard'],
    ['squads', 'Squads'],
    ['overs', 'Overs'],
    ['highlights', 'Highlights'],
  ]
  return (
    <ArchiveContext.Provider value={data}>
      <div className="archive stack enter">
        <div className="back">
          <Link to={back} replace={!!state?.fromHome}>
            <ArrowLeft size={17} /> {state?.fromHome ? 'Home' : 'Matches'}
          </Link>
          <Link to="/live">
            <Radio size={16} />
            Live match
          </Link>
        </div>
        <section className="recap panel">
          <div className="recapHead">
            <span>FINAL · MATCH {id}</span>
            <time>{date(m.updatedAt)}</time>
          </div>
          <Scores sides={m.sides} clubs={m.clubs} />
          <h1>{m.result}</h1>
          <button className="matchStar" onClick={() => openPlayer(player.name, data)}>
            <Crest team={profiles[player.name].teamIndex} />
            <span>
              <small>
                <Trophy size={14} />
                Player of the Match
              </small>
              <strong>{player.name}</strong>
              <span>
                {profiles[player.name].teamId} · {player.runs} ({player.balls})
                {player.bowled > 0 ? ' · ' + player.wickets + '/' + player.conceded + ' bowling' : ''}
              </span>
            </span>
            <ChevronRight size={18} />
          </button>
        </section>
        <nav className="archiveTabs" aria-label="Completed match">
          {tabs.map(([key, label]) => (
            <Link
              key={key}
              state={state}
              replace={!!state?.fromHome}
              aria-current={key === tab ? 'page' : undefined}
              to={archive(id) + (key === 'summary' ? '' : '/' + key)}
            >
              {label}
            </Link>
          ))}
        </nav>
        {tab === 'scorecard' ? (
          <Scorecard {...data} />
        ) : tab === 'squads' ? (
          <Lineups m={m} />
        ) : tab === 'overs' ? (
          <Overs data={data} />
        ) : tab === 'highlights' ? (
          <>
            <Summaries data={data} />
            <Highlights full snapshot={data} />
          </>
        ) : (
          <>
            <section className="panel pad recapInfo">
              <h2>
                {pair[0].short} v {pair[1].short}
              </h2>
              <p>{m.venue || 'Coastal T20 Series'} · 20 overs</p>
              <p>{tossText(m)}</p>
            </section>
            <Summaries data={data} />
            <Highlights snapshot={data} />
            <Suspense fallback={<Trace label="Loading shot maps" />}>
              <Charts {...data} />
            </Suspense>
          </>
        )}
      </div>
    </ArchiveContext.Provider>
  )
}

function Summaries({ data }: { data: Past }) {
  return (
    <div className="summaryPair">
      {data.match.sides.map((i, k) => {
        const summary = data.summaries.find((x) => x.innings === k + 1)
        return (
          <section key={k} className="panel pad">
            <h3>
              {sidesOf(data.match)[i.team].name} · Innings {k + 1}
            </h3>
            <small>{summary?.source || 'Match data'}</small>
            {summary ? (
              summary.highlights.map((h) => <p key={h}>{h}</p>)
            ) : (
              <p>
                {i.runs}/{i.wickets} in {overs(i.legal)} overs. No saved summary.
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}
