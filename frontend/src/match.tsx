import { Origami as KiteIcon, Star, Cat, Shield } from 'lucide-react'
import { WindowRows } from './window'
import { Person } from './players'
import { Ribbon } from './ribbon'
export { Lineups } from './players'
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Info, ChevronRight, Radio, ChevronDown, ArrowUp, Activity } from 'lucide-react'
import {
  teams,
  club,
  sidesOf,
  tossText,
  current,
  rate,
  overs,
  mark,
  fact,
  type Ball,
  type Match,
  type Stat,
  type Snapshot,
} from '../../shared/model'
import { time, sheet, patch, eventName, api, useLive } from './live'
import { useQuery } from '@tanstack/react-query'
export function Crest({ team }: { team: number }) {
  const Mark = team >= 2 ? [KiteIcon, Cat, Shield, Star][team - 2] : undefined
  return (
    <i
      role="img"
      aria-label={teams[team].short}
      className={'crest team' + team + (Mark ? ' emblem' : '')}
    >
      {Mark && <Mark aria-hidden="true" />}
    </i>
  )
}
export function Bat({ variant = 'strike' }: { variant?: 'strike' | 'batter' | 'all-rounder' }) {
  return (
    <svg
      aria-label={variant === 'strike' ? 'On strike' : undefined}
      aria-hidden={variant !== 'strike' || undefined}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <path d="m2 16 12-12 6 6L8 22q-1 1-2 0l-4-4q-1-1 0-2M17 5l4-4 2 2-4 4Z" />
      {variant !== 'batter' && <circle cx="19" cy="19" r="3.5" />}
    </svg>
  )
}
export function Mini({ m, connected }: { m: Match; connected: boolean }) {
  const i = current(m)
  useEffect(() => {
    const fn = () => document.querySelector('.mini')?.classList.toggle('stuck', window.scrollY > 280)
    window.addEventListener('scroll', fn)
    return () => window.removeEventListener('scroll', fn)
  }, [])
  return (
    <div className="mini">
      <Crest team={club(m, i.team)} />
      {sidesOf(m)[i.team].short} {i.runs}/{i.wickets} <small>({overs(i.legal)})</small>
      <span>
        {connected ? (m.innings === 2 ? 'Target ' + m.target : '1st innings') : 'Saved score'}
      </span>
    </div>
  )
}
export function Hero({ m, connected }: { m: Match; connected: boolean }) {
  const last = useLive((s) => s.event),
    highlight = last && last.seq === m.seq && Date.now() - last.at < 1600 ? eventName(last) : null
  const i = current(m),
    left = 120 - i.legal,
    need = m.target - i.runs
  return (
    <>
      <section className="hero" aria-label="Live scoreboard">
        <div className="meta">
          <span className={connected ? 'on' : ''}>
            {connected && <i />}
            {connected ? 'LIVE' : 'SAVED'}
          </span>{' '}
          T20 <b /> Match {m.cycleId} <b /> Simulation <b /> {m.innings === 1 ? '1st' : '2nd'} innings
        </div>
        <button className="info" aria-label="Match info" onClick={() => sheet('Match info')}>
          <Info size={16} />
          <span>Match info</span>
        </button>
        <div className="versus">
          {sidesOf(m).map((team, t) => {
            const side = m.sides.find((x) => x.team === t)
            return (
              <div key={t} className="team">
                <button
                  className="teamOpen"
                  aria-label={team.name + ' information'}
                  onClick={() => sheet(team.name)}
                >
                  <Crest team={club(m, t)} />
                </button>
                <div>
                  <h2>
                    {team.name}
                    {t === i.team && !i.done && <Bat />}
                  </h2>
                  {side ? (
                    <div className="score">
                      <strong key={side.runs + '/' + side.wickets}>
                        {side.runs}/{side.wickets}
                      </strong>
                      <span>({overs(side.legal)})</span>
                    </div>
                  ) : (
                    <div className="waiting">Yet to bat</div>
                  )}
                </div>
              </div>
            )
          })}
          <em>
            VS
            {highlight && (
              <span key={m.seq} className={highlight}>
                {highlight}
              </span>
            )}
          </em>
        </div>
        <div className="heroFoot" key={m.cycleId + '-' + m.innings + !!m.result}>
          <strong aria-live="polite">
            {m.result ||
              (m.innings === 1
                ? i.done
                  ? 'Target ' + m.target
                  : tossText(m)
                : sidesOf(m)[i.team].name + ' need ' + need + ' from ' + left + ' balls')}
          </strong>
          <div>
            CRR <b>{rate(i.runs, i.legal)}</b>
            <i />
            {m.innings === 2 ? (
              <>
                {'RRR '}
                <b>{rate(Math.max(0, need), left)}</b>
                <i />
                Target <b>{m.target}</b>
              </>
            ) : (
              <>
                Projected <b>{i.legal ? Math.round((i.runs * 120) / i.legal) : '—'}</b>
              </>
            )}
          </div>
        </div>
      </section>
      <Ribbon m={m} />
    </>
  )
}
function Table({
  list,
  bowling = false,
  full = false,
  active,
  partner,
}: {
  list: Stat[]
  bowling?: boolean
  full?: boolean
  active?: string
  partner?: string
}) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>{bowling ? 'Bowler' : 'Batter'}</th>
            {(bowling
              ? ['O', 'M', 'R', 'W', ...(full ? ['WD', 'NB'] : []), 'Econ']
              : ['R', 'B', '4s', '6s', 'SR']
            ).map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr
              key={p.name}
              className={
                p.name === active
                  ? 'atCrease'
                  : p.name === partner
                    ? 'partner'
                    : p.out
                      ? 'dismissed'
                      : ''
              }
            >
              <td>
                <Person name={p.name} active={!bowling && active === p.name} />
                {bowling && p.name === active && (
                  <span className="leather" role="img" aria-label="Bowling" />
                )}
                {full &&
                  (bowling ? p.wickets : p.runs) > 0 &&
                  [...list].sort((a, b) => (bowling ? b.wickets - a.wickets : b.runs - a.runs))[0] ===
                    p && <small className="leader">{bowling ? 'Leading bowler' : 'Top score'}</small>}
                {full && !bowling && <small>{p.out || 'not out'}</small>}
              </td>
              {(bowling
                ? [
                    overs(p.bowled),
                    p.maidens,
                    p.conceded,
                    p.wickets,
                    ...(full ? [p.wd, p.nb] : []),
                    rate(p.conceded, p.bowled),
                  ]
                : [p.runs, p.balls, p.fours, p.sixes, rate(p.runs, p.balls, 100)]
              ).map((v, k) => (
                <td
                  key={k}
                  data-label={
                    (bowling
                      ? ['O', 'M', 'R', 'W', ...(full ? ['WD', 'NB'] : []), 'Econ']
                      : ['R', 'B', '4s', '6s', 'SR'])[k]
                  }
                  className={k === (bowling ? 3 : 0) ? 'bold' : ''}
                >
                  <span key={v}>{v}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function BallDot({ b }: { b: Ball }) {
  return <span className={'dot ' + eventName(b)}>{mark(b)}</span>
}
export function Field({ match: m, balls }: Snapshot) {
  const i = current(m),
    bat = m.players[i.team],
    bowler = m.players[1 - i.team][i.bowler]
  const recent: Ball[] = []
  for (let k = balls.length - 1, n = 0; k >= 0 && n < 6 && balls[k].innings === m.innings; k--) {
    recent.unshift(balls[k])
    if (balls[k].legal) n++
  }
  return (
    <section className="panel field">
      <div className="panelTitle">
        <h2>
          <Activity />
          Live score
        </h2>
        <Link to="/scorecard">
          Full scorecard <ChevronRight />
        </Link>
      </div>
      <Table
        list={[bat[i.striker], bat[i.other]].sort((a, b) => bat.indexOf(a) - bat.indexOf(b))}
        partner={i.done ? '' : bat[i.other].name}
        active={i.done ? '' : bat[i.striker].name}
      />
      <Table bowling list={[bowler]} active={i.done ? '' : bowler.name} />
      <div className="recent">
        <div>
          Partnership{' '}
          <strong>
            {i.stand} ({i.standBalls})
          </strong>
        </div>
        <div>
          Last 6{' '}
          <div className="flex gap-1.5">
            {recent.map((b) => (
              <BallDot key={b.seq} b={b} />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
const filters = [
  'All deliveries',
  'Highlights',
  'Fours',
  'Sixes',
  'Wickets',
  'Extras',
  'Milestones',
  'Overs',
  'First innings',
  'Second innings',
]
export function Feed({ match: m, balls }: Snapshot) {
  const [filter, setFilter] = useState(0),
    [limit, setLimit] = useState(12),
    [paused, pause] = useState(0)
  const { data } = useQuery({ queryKey: ['summaries', m.cycleId], queryFn: () => api('/summaries') })
  useEffect(() => {
    const onScroll = () => {
      const area = document.querySelector('#feed .virtual')
      if (
        (area?.scrollTop || 0) === 0 &&
        (document.querySelector('#feed')?.getBoundingClientRect().top || 0) > -60
      )
        pause(0)
      else pause((x) => x || m.seq)
    }
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [m.seq])
  useEffect(() => {
    pause(0)
    setLimit(12)
  }, [m.cycleId])
  const shown = balls
    .filter(
      (b) =>
        (!paused || b.seq <= paused) &&
        [
          true,
          b.batRuns >= 4 || b.wicket || b.end || b.milestones?.length,
          b.batRuns === 4,
          b.batRuns === 6,
          b.wicket,
          b.extras,
          b.milestones?.length,
          b.overEnd,
          b.innings === 1,
          b.innings === 2,
        ][filter],
    )
    .reverse()
  const summary = data?.find((row: { cycleId: number }) => row.cycleId === m.cycleId)
  return (
    <section className="panel feed" id="feed">
      <div className="panelTitle">
        <h2>
          <Radio />
          Commentary
        </h2>
        <label className="select">
          <select
            aria-label="Filter deliveries"
            value={filter}
            onChange={(e) => setFilter(+e.target.value)}
          >
            {filters.map((f, k) => (
              <option value={k} key={f}>
                {f}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      {summary && (
        <details>
          <summary>
            Innings highlights · Match {summary.cycleId}, innings {summary.innings}
          </summary>
          {summary.highlights.map((h: string) => (
            <p key={h}>{h}</p>
          ))}
          <small>{summary.source}</small>
        </details>
      )}
      {paused > 0 && m.seq > paused && (
        <button
          className="fresh"
          onClick={() => {
            pause(0)
            document.querySelector('#feed .virtual')?.scrollTo(0, 0)
            document.querySelector('#feed')?.scrollIntoView()
          }}
        >
          <ArrowUp size={16} />
          New deliveries ({m.seq - paused})
        </button>
      )}
      <WindowRows
        items={shown.slice(0, limit)}
        keyFor={(b) => b.seq}
        render={(b, k) => (
          <div key={b.seq}>
            {k > 0 && (shown[k - 1].over !== b.over || shown[k - 1].innings !== b.innings) && (
              <div className="over">
                Innings {b.innings} · Over {b.over} · {b.overRuns} runs
              </div>
            )}
            <article>
              <code>{b.label}</code>
              <BallDot b={b} />
              <div>
                <div className="duel">
                  <Person small name={b.bowler} /> to <Person small name={b.batter} />
                </div>
                {(b.milestones || []).map((msg) => (
                  <span className="feat" key={msg}>
                    {msg}
                  </span>
                ))}
                {b.end ? (
                  <span className="feat">{b.innings === 2 ? m.result : 'Innings complete'}</span>
                ) : (
                  b.overEnd && <span className="feat overEnd">Over complete · {b.overRuns} runs</span>
                )}
                <p>
                  {filter === 7
                    ? 'End of over ' + b.over + ' · ' + b.overRuns + ' runs'
                    : b.commentary || fact(b)}
                </p>
                <small>
                  {b.shot && (
                    <button
                      className="shotLink"
                      onClick={() => {
                        patch({ replay: b })
                        sheet('Shot replay')
                      }}
                    >
                      {b.shot.shotType} · {b.shot.direction} ↗
                    </button>
                  )}{' '}
                  {time(b.at)} · {b.source === 'Gemini' ? 'Gemini' : 'Match data'}
                </small>
              </div>
              <b>
                {b.score}/{b.wickets}
              </b>
            </article>
          </div>
        )}
      />
      {!shown.length && <p className="pad">No matching deliveries yet.</p>}
      {limit < shown.length && (
        <button className="more" onClick={() => setLimit(limit + 20)}>
          Older deliveries <ChevronDown size={15} />
        </button>
      )}
    </section>
  )
}
export function Scorecard({ match: m, balls }: Snapshot) {
  const [selected, select] = useState(0),
    n = selected <= m.innings && selected ? selected : m.innings
  const i = m.sides[n - 1],
    bat = m.players[i.team],
    bowling = m.players[1 - i.team].filter((p) => p.bowled + p.nb + p.wd),
    list = balls.filter((b) => b.innings === n)
  const wickets = list.filter((b) => b.wicket)
  return (
    <section className="panel scorecard">
      <div className="panelTitle">
        {m.sides.map((s, k) => (
          <button key={k} className={i === s ? 'chip selected' : 'chip'} onClick={() => select(k + 1)}>
            {sidesOf(m)[s.team].short} {s.runs}/{s.wickets}
          </button>
        ))}
      </div>
      <Table
        full
        partner={i.done ? '' : bat[i.other].name}
        list={bat.filter((p, k) => p.balls || k === i.striker || k === i.other)}
        active={i.done ? '' : bat[i.striker].name}
      />
      <div className="pad">
        <b>Extras</b>{' '}
        {Object.entries(i.extras)
          .map(([k, v]) => v + ' ' + k)
          .join(' · ')}
        <p>
          <b>Total</b> {i.runs}/{i.wickets} ({overs(i.legal)} overs)
        </p>
        <p>
          Powerplay · {list.filter((b) => b.over <= 6).at(-1)?.score ?? 0}/
          {list.filter((b) => b.over <= 6).at(-1)?.wickets ?? 0}{' '}
          {m.target ? ' · Target ' + m.target : ''}
        </p>
        {m.result && <strong>{m.result}</strong>}
        <h3>Yet to bat</h3>
        <div className="reserve">
          {bat.slice(i.wickets + 2).map((p) => (
            <Person key={p.name} small name={p.name} />
          ))}
          {i.wickets >= 9 && 'None'}
        </div>
      </div>
      <Table bowling list={bowling} active={i.done ? '' : m.players[1 - i.team][i.bowler].name} full />
      <div className="pad">
        <h3>Fall of wickets & partnerships</h3>
        {wickets.map((b, k) => (
          <p key={b.seq}>
            {b.score}/{b.wickets} · <Person name={b.batter} small /> ({b.label}) · Partnership{' '}
            {b.score - (wickets[k - 1]?.score || 0)}
          </p>
        ))}
        {!wickets.length && 'No wickets yet'}
        <p>
          Latest partnership · {i.stand} from {i.standBalls} balls
        </p>
      </div>
    </section>
  )
}
