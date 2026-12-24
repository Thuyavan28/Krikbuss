import { useEffect, useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Target, ChevronRight, Lock, Timer, Check } from 'lucide-react'
import { current, upcoming, buckets, type Match } from '../../../../shared/model'
import { api } from '../../services/api'
import { notify, patch, sheet, protectedAction, useLive, queries, read } from '../../stores/live'
function useHistory() {
  const id = useLive((s) => s.session?.user.id)
  return useQuery({ queryKey: ['history', id], queryFn: () => api('/predictions'), enabled: !!id })
}
export function Predict({ m }: { m: Match }) {
  const i = current(m),
    over = upcoming(m)
  const picks = useHistory().data
  const latest = picks?.find((p: any) => p.status === 'settled')
  const shown = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (latest && shown.current !== undefined && latest._id !== shown.current)
      notify('Over ' + latest.over + ' · ' + latest.runs + ' runs · +' + latest.points + ' points')
    if (picks) shown.current = latest?._id || ''
  }, [latest?._id, picks])
  return (
    <Choice
      key={m.cycleId + '-' + m.innings + '-' + over}
      m={m}
      over={over}
      left={i.attempts ? 6 - (i.legal % 6) : 0}
    />
  )
}
export function Choice({ m, over, left }: { m: Match; over: number; left: number }) {
  const [index, choose] = useState(-1)
  const connected = useLive((s) => s.connected)
  const picked = useHistory().data?.find(
    (p: any) => p.cycleId === m.cycleId && p.innings === m.innings && p.over === over,
  )
  const submit = () =>
    protectedAction(() => {
      const now = read().snapshot!.match
      if (upcoming(now) !== over || now.innings !== m.innings || m.cycleId !== now.cycleId)
        return notify('Over locked. Pick the next over.')
      sheet('Confirm prediction', async () => {
        const live = read().snapshot?.match
        if (
          !live ||
          !read().connected ||
          live.cycleId !== m.cycleId ||
          live.innings !== m.innings ||
          upcoming(live) !== over
        ) {
          sheet()
          return notify('This over has closed. Check the current match.')
        }
        try {
          await api('/predictions', {
            over,
            innings: m.innings,
            cycleId: m.cycleId,
            bucket: buckets[index],
          })
        } catch (error) {
          if ((error as { status?: number }).status !== 409) throw error
          sheet()
          void queries.invalidateQueries({ queryKey: ['history'] })
          return notify((error as Error).message)
        }
        await queries.invalidateQueries({ queryKey: ['history'] })
        sheet()
        notify('Prediction saved · ' + buckets[index] + ' runs in over ' + over)
      })
    })
  return (
    <section className="panel prediction">
      <div className="panelTitle">
        <h2>
          <Target />
          Predict the over
        </h2>
        {over > 0 && !picked && (
          <span className="deadline">
            <Timer size={15} />
            {left ? left + ' ball' + (left === 1 ? '' : 's') + ' left' : 'Closing soon'}
          </span>
        )}
      </div>
      <p>{over ? 'How many runs in over ' + over + '?' : 'Predictions reopen next innings.'}</p>
      <div className="choices">
        {buckets.map((b, k) => (
          <button
            aria-pressed={picked ? picked.bucket === b : index === k}
            key={b}
            onClick={() => choose(k)}
            disabled={!over || !!picked || !connected}
          >
            {b.replace('-', '–')}
          </button>
        ))}
      </div>
      <button
        className={'primary w-full ' + (picked ? 'success' : '')}
        disabled={index < 0 || !over || !!picked || !connected}
        onClick={submit}
      >
        {picked ? (
          <>
            <Check size={18} />
            Prediction saved
          </>
        ) : !connected ? (
          'Awaiting connection'
        ) : !over ? (
          <>
            <Lock size={16} />
            Locked
          </>
        ) : (
          <>
            Submit prediction <ChevronRight size={18} />
          </>
        )}
      </button>
      <small>
        Exact pick +10 pts <b /> Adjacent +3 pts
      </small>
    </section>
  )
}
export function History() {
  const { data, error } = useHistory()
  const user = useLive((s) => s.session)
  return (
    <section className="panel pad">
      <h2>My predictions</h2>
      {!user ? (
        <button className="chip" onClick={() => sheet('Sign in')}>
          Sign in for your history
        </button>
      ) : data?.length ? (
        data.map((p: any) => (
          <button
            type="button"
            className="item w-full text-left"
            key={p._id}
            onClick={() => {
              patch({ prediction: p })
              sheet('Prediction details')
            }}
          >
            <span>
              Match {p.cycleId} · Innings {p.innings} · Over {p.over}
              <small>
                {p.bucket} runs {p.runs != null ? ' · Actual ' + p.runs : ''}
              </small>
            </span>
            <b key={p.status}>{p.status === 'settled' ? '+' + p.points + ' pts' : p.status}</b>
          </button>
        ))
      ) : (
        <p>{error?.message || 'No predictions yet.'}</p>
      )}
    </section>
  )
}
