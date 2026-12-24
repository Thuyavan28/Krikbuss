import { useContext } from 'react'
import { patch } from '../../stores/live'
import { useState, useMemo } from 'react'
import { Maximize2, ZoomIn, ZoomOut, RotateCcw, Play, Activity } from 'lucide-react'
import { sidesOf, type Snapshot, type Ball } from '../../../../shared/model'
import { ArchiveContext } from '../../context/ArchiveContext'
import { Person } from '../../components/cricket/Person'
import { sheet, useLive } from '../../stores/live'
import { outcome } from '../../components/cricket/Ribbon'
const ink = ['#fff', '#c6ced6', '#f4f76b', '#c995ff', '#a8d8ea', '#45e1c6', '#ff973f']
const labels: [string, number, number][] = [
  ['Straight boundary', 0, -77],
  ['Long-off', -36, -63],
  ['Long-on', 36, -63],
  ['Mid-wicket', 42, -23],
  ['Deep mid-wicket', 67, -40],
  ['Deep cover', -61, -38],
  ['Cover', -37, -22],
  ['Point', -39, 3],
  ['Deep point', -80, 3],
  ['Square leg', 42, 3],
  ['Deep square leg', 68, 27],
  ['Fine leg', 34, 63],
  ['Third man', -38, 62],
]
export function MapsPage(props: Snapshot) {
  const archived = useContext(ArchiveContext)
  const [pitch, set] = useState(false)
  return (
    <div className="panel radar">
      <div className="panelTitle">
        <div className="subtabs">
          {['Wagon wheel', 'Pitch map'].map((s, k) => (
            <button key={s} aria-pressed={pitch === !!k} onClick={() => set(!!k)}>
              {s}
            </button>
          ))}
        </div>
        <button
          aria-label="Expand visualization"
          onClick={() => {
            if (archived) patch({ archive: archived })
            sheet(pitch ? 'Pitch map' : 'Wagon wheel')
          }}
        >
          <Maximize2 size={17} />
        </button>
      </div>
      <MapView key={String(pitch) + props.match.cycleId} {...props} pitch={pitch} />
    </div>
  )
}
function location(b: Ball, pitch: boolean) {
  return pitch
    ? [(b.pitch!.x - 50) * 1.18, b.pitch!.y * 1.35 - 68]
    : [b.shot!.endpointX * 1.09, b.shot!.endpointY]
}
export default function MapView({
  match,
  balls,
  batter,
  pitch = false,
  replay,
}: Snapshot & { batter?: string; pitch?: boolean; replay?: Ball }) {
  const team = batter ? match.players.findIndex((side) => side.some((p) => p.name === batter)) : null
  const [which, choose] = useState(0),
    [player, setPlayer] = useState(''),
    [phase, setPhase] = useState(''),
    [from, setFrom] = useState(1),
    [to, setTo] = useState(20),
    [filter, set] = useState(''),
    [labelsOn, label] = useState(true),
    [markers, show] = useState(true),
    [zoom, scale] = useState(1),
    [latest, only] = useState(false),
    [seq, pick] = useState(0),
    [play, run] = useState(0)
  const recent = useLive((s) => s.event?.seq)
  const n = team == null ? which || match.innings : match.sides.findIndex((i) => i.team === team) + 1
  const i = match.sides[n - 1],
    name = batter || player
  const base = useMemo(
    () => balls.filter((b) => b.innings === n && (pitch ? b.pitch : b.shot && b.batRuns > 0)),
    [balls, n, pitch],
  )
  const selected = replay
    ? [replay]
    : base.filter(
        (b) =>
          (!name || (pitch ? b.bowler : b.batter) === name) &&
          b.over >= from &&
          b.over <= to &&
          (!filter || (pitch ? outcome(b) : String(b.batRuns)) === filter) &&
          (!phase || phase === (b.over <= 6 ? 'Powerplay' : b.over <= 15 ? 'Middle' : 'Death')),
      )
  const shots = latest ? selected.slice(-1) : selected
  const active = shots.find((b) => b.seq === seq) || shots.at(-1)
  const mirror = active?.shot?.battingHand === 'Left-handed' ? -1 : 1
  const compact = !!(batter || replay)
  function reset() {
    choose(0)
    setPlayer('')
    setPhase('')
    setFrom(1)
    setTo(20)
    set('')
    label(true)
    show(true)
    scale(1)
    only(false)
    pick(0)
  }
  const players = i ? match.players[pitch ? 1 - i.team : i.team] : []
  if (!i && !replay) return <p>This player’s batting innings hasn’t started.</p>
  return (
    <div className={'mapBody ' + (compact ? 'solo' : '')}>
      <div className="mapStage">
        <div className="mapTools">
          <b>{pitch ? 'Simulated pitch' : active?.shot?.battingHand || 'Scoring shots'}</b>
          <button
            aria-label="Zoom out"
            onClick={() => scale(Math.max(1, zoom - 0.25))}
            disabled={zoom <= 1}
          >
            <ZoomOut size={17} />
          </button>
          <button
            aria-label="Zoom in"
            onClick={() => scale(Math.min(2.5, zoom + 0.25))}
            disabled={zoom >= 2.5}
          >
            <ZoomIn size={17} />
          </button>
          <button aria-label="Reset view" onClick={reset}>
            <RotateCcw size={17} />
          </button>
        </div>
        <svg
          className="ground"
          viewBox="-106 -90 212 180"
          aria-label={pitch ? 'Pitch locations' : 'Shot trajectories'}
          role="group"
        >
          <defs>
            <pattern
              id={pitch ? 'pitchStripe' : 'fieldStripe'}
              width="22"
              height="22"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-26)"
            >
              <path fill="#ffffff" opacity=".042" d="M0 0h11v22H0z" />
            </pattern>
          </defs>
          <g style={{ transform: 'scale(' + zoom + ')' }}>
            {pitch ? (
              <g>
                <rect x="-38" y="-78" width="76" height="156" rx="1" fill="#c6a376" />
                <rect x="-38" y="-78" width="76" height="156" fill="url(#pitchStripe)" />
                {['Short', 'Good length', 'Full', 'Yorker'].map((t, k) => (
                  <g key={t}>
                    <path
                      d={'M-38 ' + [-68, -18, 24, 48][k] + 'h76'}
                      stroke="#664e32"
                      strokeDasharray="2 2"
                      strokeWidth=".45"
                    />
                    <text x="43" y={[-43, 3, 37, 59][k]}>
                      {t}
                    </text>
                  </g>
                ))}
                <path d="M-9 -68v136M9 -68v136" stroke="#926c49" strokeWidth=".6" fill="none" />
                <path
                  d="M-42 -68h84M-42 68h84M-4 78v-7M0 78v-7M4 78v-7"
                  stroke="white"
                  strokeWidth="1.2"
                />
                <text x="0" y="86" textAnchor="middle">
                  Batting end
                </text>
              </g>
            ) : (
              <>
                <ellipse rx="81" ry="75" fill="#225840" />
                <ellipse rx="76.3" ry="70" fill="#26694d" stroke="#e1ecd1" strokeWidth=".75" />
                <ellipse rx="76" ry="70" fill="url(#fieldStripe)" />
                <ellipse
                  rx="33"
                  ry="31"
                  strokeDasharray="1.7 1.2"
                  strokeWidth=".45"
                  stroke="#d8ead6"
                  fill="none"
                />
                <path d="M-3 2v-20h6V2Z" fill="#dec392" />
                <path d="M-4 0h8M-4 -16h8" stroke="white" strokeWidth=".6" />
              </>
            )}
            {shots.map((b) => {
              const [x, y] = location(b, pitch),
                sel = active?.seq === b.seq
              const color = b.wicket ? '#ec4053' : ink[b.batRuns] || ink[0]
              return (
                <g key={b.seq} className="ray" onClick={() => pick(b.seq)} opacity={sel ? 1 : 0.78}>
                  <title>{b.label + ' · ' + b.batter + ' · ' + outcome(b)}</title>
                  {!pitch && (
                    <>
                      <path
                        key={sel ? play : 0}
                        className={b.seq === recent || replay || (sel && play) ? 'traceShot' : ''}
                        pathLength="1"
                        d={'M0 0L' + x + ' ' + y}
                        stroke={color}
                        strokeWidth={sel ? 1.3 : 0.77}
                      />
                      <path d={'M0 0L' + x + ' ' + y} stroke="transparent" strokeWidth="3" />
                    </>
                  )}
                  {(markers || pitch) && (
                    <circle
                      cx={x}
                      cy={y}
                      r={sel ? 2.4 : 1.6}
                      fill={color}
                      stroke={sel ? '#fff' : '#193d34'}
                      strokeWidth=".55"
                    />
                  )}
                </g>
              )
            })}
            {labelsOn &&
              !pitch &&
              labels.map(([word, x, y]) => (
                <text key={word} textAnchor="middle" x={x * mirror} y={y}>
                  {word}
                </text>
              ))}
          </g>
        </svg>
        {!pitch && (
          <div className="legend">
            {ink.slice(1).map((c, k) => (
              <button
                aria-pressed={filter === String(k + 1)}
                key={c}
                onClick={() => set(filter === String(k + 1) ? '' : String(k + 1))}
                disabled={!!replay}
              >
                <i style={{ background: c }} />
                {k + 1}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mapOptions">
        {!replay && (
          <>
            <div className="mapFilters">
              {!batter && (
                <>
                  <label>
                    Innings & team
                    <select
                      value={which}
                      onChange={(e) => {
                        choose(+e.target.value)
                        setPlayer('')
                        pick(0)
                      }}
                    >
                      <option value={0}>Live innings</option>
                      {match.sides.map((s, j) => (
                        <option key={j} value={j + 1}>
                          {j + 1} · {sidesOf(match)[s.team].name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {pitch ? 'Bowler' : 'Batter'}
                    <select
                      value={player}
                      onChange={(e) => {
                        setPlayer(e.target.value)
                        pick(0)
                      }}
                    >
                      <option value="">All players</option>
                      {players.map((p) => (
                        <option key={p.name}>{p.name}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                Phase
                <select value={phase} onChange={(e) => setPhase(e.target.value)}>
                  <option value="">All phases</option>
                  {['Powerplay', 'Middle', 'Death'].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label>
                {pitch ? 'Outcome' : 'Runs'}
                <select value={filter} onChange={(e) => set(e.target.value)}>
                  <option value="">All</option>
                  {(pitch ? [...new Set(base.map(outcome))] : ['1', '2', '3', '4', '5', '6']).map(
                    (x) => (
                      <option key={x}>{x}</option>
                    ),
                  )}
                </select>
              </label>
              {[from, to].map((v, k) => (
                <label key={k}>
                  {k ? 'To over' : 'From over'}
                  <select
                    value={v}
                    onChange={(e) => {
                      const x = +e.target.value
                      if (k) {
                        setTo(x)
                        setFrom(Math.min(x, from))
                      } else {
                        setFrom(x)
                        setTo(Math.max(x, to))
                      }
                    }}
                  >
                    {Array.from({ length: 20 }, (_, j) => (
                      <option key={j}>{j + 1}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {player && <Person small name={player} />}
            <div className="mapChecks">
              {!pitch && (
                <>
                  <label>
                    <input type="checkbox" checked={labelsOn} onChange={() => label(!labelsOn)} />
                    Labels
                  </label>
                  <label>
                    <input type="checkbox" checked={markers} onChange={() => show(!markers)} />
                    Markers
                  </label>
                </>
              )}
              <label>
                <input type="checkbox" checked={latest} onChange={() => only(!latest)} />
                Latest only
              </label>
            </div>
          </>
        )}
        {active ? (
          <div className="record">
            {!replay && (
              <label>
                {shots.length} recorded · {pitch ? 'deliveries' : 'shots'}
                <select
                  aria-label="Selected delivery"
                  value={active.seq}
                  onChange={(e) => pick(+e.target.value)}
                >
                  {shots
                    .slice()
                    .reverse()
                    .map((b) => (
                      <option value={b.seq} key={b.seq}>
                        {b.label} · {outcome(b)} · #{b.seq}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="duel">
              <Person name={active.bowler} small /> to <Person name={active.batter} small />
            </div>
            <b>
              {active.label} · {outcome(active)} · #{active.seq}
            </b>
            {pitch ? (
              <p>
                Simulated {active.pitch!.speed} km/h · {active.pitch!.bowlingType} ·{' '}
                {active.pitch!.line} · {active.pitch!.length}
              </p>
            ) : (
              <>
                <p>
                  {active.shot!.shotType} · {active.shot!.direction} · {active.shot!.distance} m ·{' '}
                  {active.shot!.trajectoryType}
                </p>
                <button className="chip" onClick={() => run(play + 1)}>
                  <Play size={14} />
                  Replay shot
                </button>
              </>
            )}
          </div>
        ) : (
          <p>
            <Activity size={18} /> No recorded {pitch ? 'deliveries' : 'scoring shots'} for this
            selection.
          </p>
        )}
      </div>
    </div>
  )
}
