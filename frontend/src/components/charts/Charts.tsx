import { MapsPage } from '../../features/analytics/Maps'
import { useState } from 'react'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts'
import { ChartNoAxesColumn, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { current, sidesOf, rate, type Snapshot } from '../../../../shared/model'
import { useLive } from '../../stores/live'
const types = [
  'Runs per over',
  'Worm · cumulative runs',
  'Required rate',
  'Boundaries',
  'Strike rates',
  'Economy',
  'Wickets',
  'Partnerships',
  'Phases',
  'Dot balls %',
  'Manhattan',
]
export default function Charts({ match: m, balls, compact = false }: Snapshot & { compact?: boolean }) {
  const [kind, set] = useState(0),
    reduce = useLive((s) => s.reduce)
  const rows: Record<string, any>[] = []
  const teams = sidesOf(m)
  const sides = compact ? [current(m)] : m.sides
  for (const i of sides) {
    const team = teams[i.team].short,
      innings = m.sides.indexOf(i) + 1
    const add = (x: number, label: string, v: number, increment = false) => {
      rows[x] ??= { label }
      rows[x][team] = v + (increment ? rows[x][team] || 0 : 0)
    }
    if (kind === 4 || kind === 5) {
      const bowling = kind === 5
      m.players[bowling ? 1 - i.team : i.team]
        .filter((p) => (bowling ? p.bowled : p.balls))
        .forEach((p) =>
          add(
            rows.length,
            p.name,
            Number(bowling ? rate(p.conceded, p.bowled) : rate(p.runs, p.balls, 100)),
          ),
        )
      continue
    }
    for (const b of balls.filter((b) => b.innings === innings)) {
      const n = b.over
      if (kind === 9 && b.legal) {
        const per = balls.filter((d) => d.innings === innings && d.over === n && d.legal)
        add(n - 1, '' + n, Number(rate(per.filter((x) => !x.total).length, per.length, 100)))
      }
      if (kind === 0 || kind === 10) add(n - 1, '' + n, b.overRuns)
      if (kind === 1) add(n - 1, '' + n, b.score)
      if (kind === 2 && innings === 2 && b.legalBalls < 120)
        add(n - 1, '' + n, +rate(Math.max(m.target - b.score, 0), 120 - b.legalBalls))
      if (kind === 3 && b.batRuns >= 4)
        add(b.batRuns === 4 ? 0 : 1, b.batRuns === 4 ? 'Fours' : 'Sixes', 1, true)
      if (kind === 6) add(n - 1, '' + n, b.wickets)
      if (kind === 7)
        add(b.wickets - Number(b.wicket), 'Pair ' + (b.wickets + Number(!b.wicket)), b.total, true)
      if (kind === 8)
        add(
          n <= 6 ? 0 : n <= 15 ? 1 : 2,
          n <= 6 ? 'Powerplay' : n <= 15 ? 'Middle' : 'Death',
          b.total,
          true,
        )
    }
  }
  const lines = [1, 2, 6].includes(kind)
  const Graph = lines ? LineChart : BarChart
  return (
    <div className="stack">
      {!compact && <MapsPage match={m} balls={balls} />}
      <section className="panel charts">
        <div className="panelTitle">
          <h2>
            <ChartNoAxesColumn />
            {types[kind]}
          </h2>
          {compact && (
            <Link to="/analytics" aria-label="Open analytics">
              <ArrowUpRight />
            </Link>
          )}
        </div>
        {!compact && (
          <div className="filters">
            {types.map((t, k) => (
              <button
                className={'chip ' + (kind === k ? 'selected' : '')}
                key={t}
                onClick={() => set(k)}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        <div className="graph" style={{ height: compact ? 180 : 325 }}>
          {rows.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <Graph data={rows.filter(Boolean)} margin={{ right: 16, left: -20, top: 14 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                  stroke="var(--sub)"
                />
                <YAxis axisLine={false} tickLine={false} fontSize={11} stroke="var(--sub)" />
                <Tooltip
                  cursor={{ fill: 'var(--soft)' }}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                  }}
                />
                {sides.map((i, k) => {
                  const id = teams[i.team].short,
                    fill = k ? '#e79b32' : '#62b4d6'
                  return lines ? (
                    <Line
                      key={id}
                      dataKey={id}
                      stroke={fill}
                      strokeWidth={3}
                      animationDuration={250}
                      isAnimationActive={!reduce}
                    />
                  ) : (
                    <Bar
                      key={id}
                      dataKey={id}
                      fill={fill}
                      maxBarSize={30}
                      radius={[4, 4, 0, 0]}
                      animationDuration={220}
                      isAnimationActive={!reduce}
                    />
                  )
                })}
              </Graph>
            </ResponsiveContainer>
          ) : (
            <p className="pad">No data for this metric yet.</p>
          )}
        </div>
        {!compact && (
          <p className="pad">{sides.map((i) => teams[i.team].short).join(' · ')} by batting innings</p>
        )}
      </section>
    </div>
  )
}
