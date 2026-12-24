import { useQuery } from '@tanstack/react-query'
import { Trophy, Radio, Users, CircleDot } from 'lucide-react'
import { type Snapshot } from '../../../../shared/model'
import { Action } from '../../components/ui/Action'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { api } from '../../services/api'
import { patch, sheet, useLive } from '../../stores/live'
import { time } from '../../utils/format'
import { sidesOf, tossText } from '../../../../shared/model'
export function Notifications() {
  const [on, toggle] = useState(false),
    [busy, pending] = useState(true),
    [message, status] = useState('')
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  const snapshot = useLive((s) => s.snapshot),
    connected = useLive((s) => s.connected)
  const [confirm, ask] = useState(false)
  const [matchOn, setMatchOn] = useState(localStorage.matchAlerts !== 'off')
  const [extraPush, setExtraPush] = useState(localStorage.extraPush === 'on')
  const [enabled, enable] = useState(localStorage.alerts !== 'off')
  useEffect(() => {
    if (supported)
      navigator.serviceWorker
        .getRegistration()
        .then((r) => r?.pushManager.getSubscription())
        .then((s) => toggle(!!s))
        .catch(() => status('Unable to check permission.'))
        .finally(() => pending(false))
  }, [])
  async function change() {
    pending(true)
    ask(false)
    status('')
    try {
      if (!on && (await Notification.requestPermission()) !== 'granted')
        throw Error('Allow notifications in browser settings to receive wickets.')
      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) throw Error('Push is still starting. Reload the page and try again.')
      let sub = await reg.pushManager.getSubscription()
      if (on && sub) {
        await api('/api/push', sub.toJSON(), 'DELETE')
        await sub.unsubscribe()
        toggle(false)
        status('Wicket push disabled.')
      } else {
        const { publicKey } = await api('/api/settings')
        sub ||= await reg.pushManager.subscribe({
          applicationServerKey: publicKey,
          userVisibleOnly: true,
        })
        try {
          await api('/api/push', { ...sub.toJSON(), matchAlerts: extraPush })
        } catch (e) {
          await sub.unsubscribe()
          throw e
        }
        toggle(true)
        status('Wicket push enabled for this browser.')
      }
    } catch (e: any) {
      status(e.message)
    } finally {
      pending(false)
    }
  }
  return (
    <div className="stack">
      {snapshot && <AlertFeed snapshot={snapshot} />}
      <h3>Alert settings</h3>
      <label className="switch">
        Match starts, toss and results
        <input
          type="checkbox"
          checked={matchOn}
          onChange={() => {
            localStorage.matchAlerts = matchOn ? 'off' : 'on'
            setMatchOn(!matchOn)
          }}
        />
      </label>
      <label className="switch">
        In-app wicket alerts
        <input
          type="checkbox"
          checked={enabled}
          onChange={() => {
            localStorage.alerts = enabled ? 'off' : 'on'
            enable(!enabled)
          }}
        />
      </label>
      <p>Get wicket notifications even when this tab is closed.</p>
      {supported && (
        <label className="switch">
          Include match updates in push
          <input
            type="checkbox"
            disabled={busy}
            checked={extraPush}
            onChange={async () => {
              const next = !extraPush
              pending(true)
              try {
                if (on) {
                  const sub = await (
                    await navigator.serviceWorker.getRegistration()
                  )?.pushManager.getSubscription()
                  if (!sub) throw Error('Enable push to receive match updates.')
                  await api('/api/push', { ...sub.toJSON(), matchAlerts: next })
                }
                localStorage.extraPush = next ? 'on' : 'off'
                setExtraPush(next)
                status('')
              } catch (e: any) {
                status(e.message)
              } finally {
                pending(false)
              }
            }}
          />
        </label>
      )}
      {confirm ? (
        <div className="stack" role="group" aria-label="Wicket alert permission">
          <h3>Allow {extraPush ? 'match and wicket' : 'wicket'} alerts?</h3>
          <p>Your browser will ask for permission. Turn push off here at any time.</p>
          <button className="primary" onClick={change}>
            Allow notifications
          </button>
          <button onClick={() => ask(false)}>Cancel</button>
        </div>
      ) : supported ? (
        <Action
          busy={busy}
          pending="Checking permission..."
          variant="trace"
          disabled={!connected}
          onClick={() => (on ? change() : ask(true))}
        >
          {busy
            ? 'Checking…'
            : on
              ? extraPush
                ? 'Disable match and wicket push'
                : 'Disable wicket push'
              : extraPush
                ? 'Enable match and wicket push'
                : 'Enable wicket push'}
        </Action>
      ) : (
        <p>Push isn’t supported in this browser.</p>
      )}
      <p role="status">{message}</p>
    </div>
  )
}
function AlertFeed({ snapshot: { match: m, balls } }: { snapshot: Snapshot }) {
  const pair = sidesOf(m)
  const { data } = useQuery<{ items: { cycleId: number; result: string; at: number; star: string }[] }>(
    {
      queryKey: ['recent-finals', m.cycleId, !!m.result],
      queryFn: () => api('/archive'),
      staleTime: 60000,
    },
  )
  const start = m.startedAt || balls[0]?.at
  const prev = data?.items.find((x) => x.cycleId < m.cycleId)
  const wickets = balls
    .filter((b) => b.wicket)
    .slice(-5)
    .reverse()
  return (
    <section className="alertFeed">
      <h3>Match updates</h3>
      {m.result && (
        <Link to={'/archive/' + m.cycleId} onClick={() => sheet()}>
          <Trophy />
          <div>
            <small>Final · Match {m.cycleId}</small>
            <strong>{m.result}</strong>
            <span>See final scorecard and awards</span>
          </div>
          <ChevronRight />
        </Link>
      )}
      <Link to="/live" onClick={() => sheet()}>
        <Radio />
        <div>
          <small>
            Match {m.cycleId} started {start ? ' · ' + time(start) : ''}
          </small>
          <strong>
            {pair[0].name} v {pair[1].name}
          </strong>
          <span>{m.venue}</span>
        </div>
        <ChevronRight />
      </Link>
      <Link to="/lineups" onClick={() => sheet()}>
        <Users />
        <div>
          <small>Toss · Match {m.cycleId}</small>
          <strong>{tossText(m)}</strong>
          <span>View both playing XIs</span>
        </div>
        <ChevronRight />
      </Link>
      {prev && (
        <Link to={'/archive/' + prev.cycleId} onClick={() => sheet()}>
          <Trophy />
          <div>
            <small>
              Final · Match {prev.cycleId} · {time(prev.at)}
            </small>
            <strong>{prev.result}</strong>
            <span>Player of the Match · {prev.star}</span>
          </div>
          <ChevronRight />
        </Link>
      )}
      {!!wickets.length && <h3>Recent wickets</h3>}
      {wickets.map((b) => (
        <button
          key={b.seq}
          onClick={() => {
            patch({ replay: b, archive: { match: m, balls } })
            sheet('Delivery details')
          }}
        >
          <CircleDot />
          <div>
            <small>
              Innings {b.innings} · {b.label} ov · {time(b.at)}
            </small>
            <strong>
              {b.batter} · {b.score}/{b.wickets}
            </strong>
            <span>Bowled by {b.bowler}</span>
          </div>
          <ChevronRight />
        </button>
      ))}
    </section>
  )
}
