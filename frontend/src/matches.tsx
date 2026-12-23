import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Bell,
  BellRing,
  ChevronRight,
  Timer,
  Trophy,
  Clock3,
  MapPin,
  Radio,
} from 'lucide-react'
import {
  type Fixture,
  type Match,
  type Snapshot,
  club,
  sidesOf,
  current,
  overs,
} from '../../shared/model'
import { badge, profiles } from '../../shared/roster'
import { useQuery, useInfiniteQuery } from '@tanstack/react-query'
import type { Pair, Innings } from '../../shared/model'
import { Crest } from './match'
import { RoleIcon } from './players'
import { api, notify, sheet } from './live'
import { Trace } from './trace'

export type Result = {
  clubs?: Pair
  cycleId: number
  result: string
  at: number
  star: string
  sides: Innings[]
  venue?: string
}
export function Scores({ sides, clubs }: { sides: Innings[]; clubs?: Pair }) {
  return (
    <div className="pair">
      {[sides[0].team, 1 - sides[0].team].map((k, n) => {
        const i = sides[n]
        return (
          <div key={k}>
            <Crest team={club({ clubs }, k)} />
            {sidesOf({ clubs })[k].name}
            {i ? (
              <strong key={i.runs + '-' + i.wickets}>
                {i.runs}/{i.wickets} <small>({overs(i.legal)})</small>
              </strong>
            ) : (
              <small>Yet to bat</small>
            )}
          </div>
        )
      })}
    </div>
  )
}
function useFixtures(cycleId: number) {
  return useQuery<Fixture[]>({
    queryKey: ['fixtures', cycleId],
    queryFn: () => api('/fixtures'),
    staleTime: Infinity,
  })
}
export function useResults(m: Match) {
  return useInfiniteQuery({
    queryKey: ['cycles', m.cycleId, !!m.result],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<{ items: Result[]; total: number }>('/archive' + (pageParam ? '?before=' + pageParam : '')),
    getNextPageParam: (p, pages) =>
      pages.reduce((a, x) => a + x.items.length, 0) < p.total ? p.items.at(-1)?.cycleId : undefined,
    staleTime: Infinity,
  })
}
const lists = [
  ['Live', '/matches'],
  ['Upcoming', '/matches/upcoming'],
  ['Completed', '/matches/completed'],
]
const sections = ['Info', 'Live', 'Scorecard', 'Squads', 'Overs', 'Highlights']
const startLabel = (f: Fixture) => 'Starts after match ' + (f.cycleId - 1)
const when = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function Reminder({ id }: { id: number }) {
  const key = 'fixture-alert-' + id
  const [on, toggle] = useState(() => localStorage.getItem(key) === 'on')
  return (
    <button
      className="fixtureBell"
      aria-label={'Remind me about match ' + id}
      aria-pressed={on}
      onClick={() => {
        if (on) localStorage.removeItem(key)
        else localStorage.setItem(key, 'on')
        toggle(!on)
        notify(on ? 'Reminder removed' : 'Match ' + id + ' · In-app reminder set for the first ball')
      }}
    >
      {on ? <BellRing /> : <Bell />}
    </button>
  )
}

function FixtureBody({ item, connected }: { item: Fixture | Match; connected?: boolean }) {
  const match = 'sides' in item ? item : undefined
  const first = 'first' in item ? item.first : item.sides[0].team
  const teams = sidesOf(item)
  return (
    <>
      <div className="fixtureMeta">
        <b>Match {item.cycleId}</b>
        {item.venue && (
          <span>
            <MapPin size={14} />
            {item.venue}
          </span>
        )}
        {match && <em className="fixtureStatus">{connected ? 'LIVE' : 'SAVED'}</em>}
      </div>
      <div className="fixtureSides">
        {[first, 1 - first].map((k, n) => {
          const side = match?.sides[n]
          const batting = match && current(match).team === k
          return (
            <strong
              key={k}
              className={match ? (batting ? 'liveSide battingSide' : 'liveSide') : undefined}
            >
              <Crest team={club(item, k)} />
              {teams[k].name}
              {match &&
                (side ? (
                  <span>
                    {side.runs}/{side.wickets} <small>({overs(side.legal)})</small>
                  </span>
                ) : (
                  <small>Yet to bat</small>
                ))}
            </strong>
          )
        })}
        <i>vs</i>
      </div>
    </>
  )
}

function UpcomingRow({ item: f }: { item: Fixture }) {
  return (
    <div className="matchRow fixtureCard">
      <Link to={'/fixture/' + f.cycleId + '/scorecard'}>
        <FixtureBody item={f} />
        <span className="scheduleTime">
          <Clock3 size={15} />
          {startLabel(f)}
          <ChevronRight size={17} />
        </span>
      </Link>
      <Reminder id={f.cycleId} />
    </div>
  )
}

function LiveFixture({ m, connected }: { m: Match; connected: boolean }) {
  const i = current(m)
  const teams = sidesOf(m)
  const first = m.sides[0].team
  const toss = m.toss ?? first
  const left = 120 - i.legal
  const summary = i.done
    ? 'Innings break · Target ' + m.target
    : m.target
      ? teams[i.team].short +
        ' need ' +
        (m.target - i.runs) +
        ' from ' +
        left +
        (left === 1 ? ' ball' : ' balls')
      : teams[toss].name + ' chose to ' + (toss === first ? 'bat' : 'bowl')
  return (
    <Link
      className="matchRow liveFixture"
      aria-label={'Open live match ' + m.cycleId + ' · ' + teams.map((t) => t.name).join(' v ')}
      aria-describedby="liveFixtureBody"
      to="/live"
    >
      <div id="liveFixtureBody">
        <FixtureBody item={m} connected={connected} />
        <span className="scheduleTime scoreLine">
          <Radio size={15} />
          {summary}
          <ChevronRight size={17} />
        </span>
      </div>
    </Link>
  )
}

export function MatchDirectory({ snapshot, connected }: { snapshot: Snapshot; connected: boolean }) {
  const navigate = useNavigate()
  const m = snapshot.match
  const { pathname } = useLocation()
  const which = Math.max(
    0,
    lists.findIndex(([, url]) => url === pathname),
  )
  const fixtures = useFixtures(m.cycleId)
  const archive = useResults(m)
  const counts = [m.result ? 0 : 1, fixtures.data?.length, archive.data?.pages[0].total]
  return (
    <section className="directory matchHub">
      <div className="scheduleBar">
        <div className="scheduleTitle">
          <button
            type="button"
            className="matchesBack"
            aria-label="Back"
            onClick={() =>
              window.history.state?.idx ? navigate(-1) : navigate('/', { replace: true })
            }
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <h1>Matches</h1>
          <button
            className="fixtureBell"
            aria-label="Match notifications"
            onClick={() => sheet('Notifications')}
          >
            <Bell />
          </button>
        </div>
        <nav aria-label="Match status">
          {lists.map(([name, url], k) => (
            <Link key={url} aria-current={which === k ? 'page' : undefined} to={url} replace>
              {name}
              <span aria-hidden="true">{counts[k] ?? '–'}</span>
            </Link>
          ))}
        </nav>
      </div>
      <div className="seriesBand">
        <h2>
          <Trophy aria-hidden="true" /> Coastal T20 Series
        </h2>
        <span>Simulated T20</span>
      </div>
      <div className="fixtureList" key={which}>
        {which === 0 ? (
          m.result ? (
            <p className="directoryEmpty">The next match will begin shortly.</p>
          ) : (
            <LiveFixture m={m} connected={connected} />
          )
        ) : (
          <MatchRows upcoming={which === 1} fixtures={fixtures} archive={archive} />
        )}
      </div>
    </section>
  )
}
function MatchRows({
  upcoming,
  fixtures,
  archive,
}: {
  upcoming: boolean
  fixtures: ReturnType<typeof useFixtures>
  archive: ReturnType<typeof useResults>
}) {
  const finished = archive.data?.pages.flatMap((p) => p.items) || []
  const empty = (message: string) => <p className="directoryEmpty">{message}</p>
  return upcoming ? (
    fixtures.isLoading ? (
      <Trace label="Loading fixtures" />
    ) : fixtures.data?.length ? (
      fixtures.data.map((f) => <UpcomingRow item={f} key={f.cycleId} />)
    ) : (
      empty(fixtures.error?.message || 'No scheduled matches.')
    )
  ) : archive.isLoading ? (
    <Trace label="Loading results" />
  ) : finished.length ? (
    <>
      {finished.map((item) => (
        <div className="matchRow resultCard" key={item.cycleId}>
          <Link to={'/archive/' + item.cycleId}>
            <div className="fixtureMeta">
              <b>Match {item.cycleId}</b>
              <span>{when(item.at)}</span>
              <ChevronRight size={16} />
            </div>
            <Scores sides={item.sides} clubs={item.clubs} />
            <span className="resultLine">{item.result}</span>
            {item.venue && (
              <span className="resultVenue">
                <MapPin size={13} />
                {item.venue}
              </span>
            )}
            <span className="rowAward">
              <Trophy size={14} />
              Player of the Match <strong>{item.star}</strong>
            </span>
          </Link>
        </div>
      ))}
      {archive.hasNextPage && (
        <button
          className="loadMatches"
          disabled={archive.isFetchingNextPage}
          onClick={() => archive.fetchNextPage()}
        >
          {archive.isFetchingNextPage ? 'Loading…' : 'Earlier matches'}
        </button>
      )}
    </>
  ) : (
    empty(archive.error?.message || 'Results appear after the first match finishes.')
  )
}
export function FixturePage({ id, match: m }: { id: number; match: Match }) {
  const fixtures = useFixtures(m.cycleId)
  const { pathname } = useLocation()
  const tab = sections.find((t) => t.toLowerCase() === pathname.split('/')[3]) || 'Scorecard'
  const [side, setSide] = useState(0)
  if (id > 0 && Number.isSafeInteger(id) && id <= m.cycleId) {
    if (id < m.cycleId || m.result)
      return (
        <Navigate
          replace
          to={'/archive/' + id + (['Info', 'Live'].includes(tab) ? '' : '/' + tab.toLowerCase())}
        />
      )
    return (
      <Navigate
        replace
        to={
          tab === 'Squads'
            ? '/lineups'
            : tab === 'Scorecard'
              ? '/scorecard'
              : tab === 'Overs'
                ? '/commentary'
                : '/live'
        }
      />
    )
  }
  const f = fixtures.data?.find((f) => f.cycleId === id)
  if (!f)
    return fixtures.isLoading ? (
      <Trace label="Loading fixture" />
    ) : (
      <section className="pad stack">
        <p>{fixtures.error?.message || 'This fixture is no longer on the schedule.'}</p>
        <Link to="/matches/upcoming">Upcoming matches</Link>
      </section>
    )
  const pair = sidesOf(f)
  const order = [f.first, 1 - f.first]
  const team = pair[order[side]]
  return (
    <section className="directory fixtureDetail">
      <div className="scheduleBar">
        <div className="scheduleTitle">
          <Link aria-label="Back to upcoming matches" to="/matches/upcoming" replace>
            <ArrowLeft />
          </Link>
          <h1>{order.map((k) => pair[k].short).join(' v ')}</h1>
          <Reminder id={id} />
        </div>
        <nav aria-label="Upcoming match">
          {sections.map((s) => (
            <Link
              replace
              key={s}
              aria-current={tab === s ? 'page' : undefined}
              to={'/fixture/' + id + '/' + s.toLowerCase()}
            >
              {s}
            </Link>
          ))}
        </nav>
      </div>
      {tab === 'Info' ? (
        <div className="fixtureInfo">
          <h2>
            {pair[order[0]].name} v {pair[order[1]].name}
          </h2>
          <dl>
            {[
              ['Series', 'Coastal T20 Series'],
              ['Fixture', 'Match ' + id],
              ['Format', 'Simulated T20'],
              ['Venue', f.venue],
              ['Start', startLabel(f)],
              ['Toss', 'At the start of play'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : tab === 'Squads' ? (
        <div className="fixtureInfo">
          <div className="inningsChoice">
            {order.map((k, j) => (
              <button key={k} aria-pressed={j === side} onClick={() => setSide(j)}>
                {pair[k].name}
              </button>
            ))}
          </div>
          {team.players.map((name) => (
            <div className="rosterRow" key={name}>
              <span>
                <strong>
                  {name} {badge(name)}
                </strong>
                <small>
                  <RoleIcon role={profiles[name].primaryRole} />
                  {profiles[name].primaryRole}
                </small>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="notStarted">
          <Timer aria-hidden="true" strokeWidth={1.7} />
          <p>Match has not started yet.</p>
        </div>
      )}
    </section>
  )
}
