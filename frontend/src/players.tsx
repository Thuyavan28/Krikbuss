import { createContext, useContext, memo, useState, lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Hand, ShieldCheck } from 'lucide-react'
import {
  teams,
  club,
  sidesOf,
  current,
  overs,
  rate,
  type Match,
  type Stat,
  type Snapshot,
} from '../../shared/model'
import { profiles, rosters, badge, defaultXI } from '../../shared/roster'
import { patch, sheet, api, useLive, read } from './live'
import { Crest, Bat } from './match'
import { Trace } from './trace'
const MapView = lazy(() => import('./maps'))
export const ArchiveContext = createContext<Snapshot | undefined>(undefined)
export function openPlayer(name: string, archive?: Snapshot) {
  if (archive) patch({ archive })
  const player = (read().archive || read().snapshot)?.match.players.flat().find((p) => p.name === name)
  if (player) {
    patch({ player })
    sheet(name)
  }
}
export function Badge({ name, m }: { name: string; m?: Match }) {
  const archived = useContext(ArchiveContext)
  const lineup = useLive((s) => (archived || s.archive || s.snapshot)?.match.lineups)
  const tag = badge(name, m || ({ lineups: lineup } as Match))
  return tag ? <span className="badge">{tag}</span> : null
}
export const Person = memo(function Person({
  name,
  small = false,
  active = false,
}: {
  name: string
  small?: boolean
  active?: boolean
}) {
  const archived = useContext(ArchiveContext)
  return (
    <button
      className={'player person ' + (small ? 'short' : '')}
      onClick={() => openPlayer(name, archived)}
    >
      <span>
        {name} {!small && <Badge name={name} />}
      </span>
      {active && <Bat />}
    </button>
  )
})
export function TeamInfo({ m, k }: { m: Match; k: number }) {
  const archived = useContext(ArchiveContext)
  const id = club(m, k),
    team = teams[id],
    xi = (m.lineups || defaultXI(m.clubs))[k],
    i = current(m)
  return (
    <div className={'teamInfo colors' + k}>
      <Crest team={id} />
      <div>
        <small>{team.short} · PLAYING XI</small>
        <h2>{team.name}</h2>
        <p>
          {m.result ? 'Complete' : i.team === k ? 'Batting' : 'Bowling'} ·{' '}
          {((m.toss ?? m.sides[0].team) === k ? 'Won toss' : 'Lost toss') +
            ' · ' +
            (m.sides[0].team === k ? 'Batted first' : 'Bowled first')}
        </p>
      </div>
      <button
        onClick={() => openPlayer(rosters[id].find((p) => p.playerId === xi.captain)!.name, archived)}
      >
        <ShieldCheck size={16} />
        Captain · {rosters[id].find((p) => p.playerId === xi.captain)!.name}
      </button>
    </div>
  )
}
export function RoleIcon({ role }: { role: string }) {
  if (role.includes('keeper')) return <Hand size={15} aria-hidden="true" />
  if (role.endsWith('bowler')) return <span className="leather" aria-hidden="true" />
  return <Bat variant={role === 'All-rounder' ? 'all-rounder' : 'batter'} />
}
export function Lineups({ m }: { m: Match }) {
  const archived = useContext(ArchiveContext)
  const teams = sidesOf(m)
  const [sel, set] = useState(current(m).team)
  const i = current(m)
  return (
    <div className="xis">
      <div className="mobilePick">
        {teams.map((t, k) => (
          <button className={'chip ' + (sel === k ? 'selected' : '')} key={k} onClick={() => set(k)}>
            {t.name}
          </button>
        ))}
      </div>
      {teams.map((team, k) => (
        <section key={k} className={'panel xi colors' + k + (sel === k ? ' chosen' : '')}>
          <TeamInfo m={m} k={k} />
          {m.players[k].map((p, n) => {
            const meta = profiles[p.name],
              active = i.done
                ? ''
                : k === i.team
                  ? n === i.striker
                    ? 'Striker'
                    : n === i.other
                      ? 'Non-striker'
                      : ''
                  : i.bowler === n
                    ? 'Bowling'
                    : ''
            return (
              <button
                key={p.name}
                className={'xiRow player ' + (active ? 'playing' : '') + (p.out ? ' out' : '')}
                style={{ animationDelay: n * 24 + 'ms' }}
                onClick={() => openPlayer(p.name, archived)}
              >
                <span className="bio">
                  <strong>
                    {p.name} <Badge name={p.name} m={m} />
                  </strong>
                  <small>
                    <RoleIcon role={meta.primaryRole} />
                    {meta.primaryRole} · {meta.battingStyle}
                    {meta.bowlingStyle ? ' · ' + meta.bowlingStyle : ''}
                  </small>
                </span>
                <span className="xiEnd">
                  #{meta.jerseyNumber}
                  <small>{active || (p.out ? 'Out' : '')}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            )
          })}
        </section>
      ))}
    </div>
  )
}
function History({ id }: { id: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['player-history', id, useLive((s) => s.snapshot?.match.cycleId)],
    queryFn: () => api('/players/' + id),
  })
  if (isLoading) return <Trace label="Reading match history" />
  return data?.length ? (
    data.map((row: { cycleId: number; stats: Stat }) => (
      <div key={row.cycleId} className="item">
        <b>Match {row.cycleId}</b>
        <span>
          {row.stats.runs} ({row.stats.balls}) · {row.stats.wickets}/{row.stats.conceded} (
          {overs(row.stats.bowled)})
        </span>
      </div>
    ))
  ) : (
    <p>{error?.message || 'No earlier performances recorded.'}</p>
  )
}
export function Profile({ name, snapshot }: { name: string; snapshot: Snapshot }) {
  const [tab, select] = useState(0)
  const { match: m, balls } = snapshot,
    meta = profiles[name],
    p = m.players.flat().find((x) => x.name === name)
  if (!p) return <p>This player belongs to a previous match. Open that match to see their figures.</p>
  const batting = balls.filter((b) => b.batter === name && b.extraType !== 'wd'),
    bowling = balls.filter((b) => b.bowler === name && b.legal)
  const bat = [
    ['Runs', p.runs],
    ['Balls', p.balls],
    ['Fours', p.fours],
    ['Sixes', p.sixes],
    ['Strike rate', rate(p.runs, p.balls, 100)],
    ['Dot balls %', rate(batting.filter((b) => !b.total).length, p.balls, 100)],
    ['Boundaries %', rate(p.fours + p.sixes, p.balls, 100)],
  ]
  const bowl = [
    ['Overs', overs(p.bowled)],
    ['Maidens', p.maidens],
    ['Runs', p.conceded],
    ['Wickets', p.wickets],
    ['Economy', rate(p.conceded, p.bowled)],
    ['Dot balls', bowling.filter((b) => !b.total).length],
    ['Wides', p.wd],
    ['No-balls', p.nb],
  ]
  return (
    <div className="profile">
      <div className={'bioHead colors' + meta.teamIndex}>
        <div>
          <small>
            #{meta.jerseyNumber} · {teams[meta.teamIndex].name} · Match {m.cycleId}{' '}
            <Badge name={name} m={m} />
          </small>
          <h3>{meta.primaryRole}</h3>
          <p>
            {meta.battingStyle}
            {meta.bowlingStyle ? ' · ' + meta.bowlingStyle : ''}
          </p>
        </div>
        <Crest team={meta.teamIndex} />
      </div>
      <div className="subtabs">
        {['Overview', 'Batting', 'Bowling', 'Shot map', 'Match history'].map((x, k) => (
          <button aria-pressed={k === tab} key={x} onClick={() => select(k)}>
            {x}
          </button>
        ))}
      </div>
      <div className="enter" key={tab}>
        {tab === 3 ? (
          <Suspense fallback={<Trace label="Reading shot data" />}>
            <MapView {...snapshot} batter={name} />
          </Suspense>
        ) : tab === 4 ? (
          <History id={meta.playerId} />
        ) : (
          <>
            {tab !== 2 && <p>Batting · {p.out || (p.balls ? 'Not out' : 'No balls faced')}</p>}
            <div className="metrics">
              {(tab === 0
                ? [...bat.slice(0, 2), bat[4], bowl[0], bowl[3], bowl[4]]
                : tab === 1
                  ? bat
                  : bowl
              ).map(([key, value]) => (
                <div key={key}>
                  <small>{key}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            {tab === 0 && (
              <>
                <h3>Previous matches</h3>
                <History id={meta.playerId} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
