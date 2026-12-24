import { Trophy, Play, ChevronRight } from 'lucide-react'
import { type Ball, type Match, current } from '../../../../shared/model'
import { useLive, sheet, patch } from '../../stores/live'
export function outcome(b: Ball) {
  return b.wicket
    ? 'Wicket'
    : b.extraType
      ? { wd: 'Wide', nb: 'No ball', b: 'Bye', lb: 'Leg bye' }[b.extraType]
      : ['Dot ball', '1 run', '2 runs', '3 runs', 'Four', '5 runs', 'Six'][b.batRuns]
}
export function Ribbon({ m }: { m: Match }) {
  const b = useLive((s) => s.snapshot?.balls.at(-1)),
    fresh = useLive((s) => s.event?.seq === b?.seq)
  if (!b) return null
  const label = outcome(b)
  return (
    <div className="ribbon">
      <div className="signal">
        <code>{b.label}</code>
        <strong key={b.seq} className={label + (fresh ? ' flash' : '')}>
          {label}
          {b.wicket && <i />}
        </strong>
        {b.shot ? (
          <button
            aria-label={'Replay ' + b.shot.shotType + ' · ' + b.shot.direction}
            onClick={() => {
              patch({ replay: b })
              sheet('Shot replay')
            }}
          >
            <Play size={13} />
            <b>{b.shot.shotType}</b> <span>· {b.shot.direction}</span>
          </button>
        ) : (
          <span>{b.pitch ? b.pitch.speed + ' km/h' : 'Last ball'}</span>
        )}
        <small>
          {m.result ||
            (b.end
              ? 'Innings complete'
              : current(m).free
                ? 'Free hit'
                : b.overEnd
                  ? 'Over complete · ' + b.overRuns + ' runs'
                  : b.shot && b.pitch
                    ? b.pitch.speed + ' km/h'
                    : '')}
        </small>
      </div>
      <div className="ribbonLinks">
        {m.cycleId > 1 && (
          <button aria-label="Last result" onClick={() => sheet('Last result')}>
            <Trophy size={15} />
            <span>Last result</span>
          </button>
        )}
        <button onClick={() => sheet('Match highlights')}>
          Highlights <ChevronRight size={15} />
        </button>
      </div>
    </div>
  )
}
