import { useQuery } from '@tanstack/react-query'
import { api } from '../services/api'
import { notify, sheet, useLive } from '../stores/live'
export function Admin() {
  const { data, error } = useQuery({
    queryKey: ['admin'],
    queryFn: () => api('/admin'),
    refetchInterval: 5000,
  })
  const m = useLive((s) => s.snapshot!.match)
  return (
    <section className="panel pad">
      <h2>Match operations</h2>
      {error
        ? error.message
        : data && (
            <>
              <p>
                Sequence {m.seq} · Innings {m.innings} · {data.mode} · {data.interval} ms
              </p>
              <p>
                {data.clients != null && (
                  <>
                    {data.clients} connections · Dispatch {data.latency} ms ·{' '}
                  </>
                )}
                MongoDB {data.database ? 'online' : 'offline'} · Redis {data.redis}
              </p>
              <h3>Commentary jobs</h3>
              <p>
                {Object.entries(data.queue || {})
                  .map(([k, v]) => k + ' ' + v)
                  .join(' · ') ||
                  (data.clients == null ? 'Managed by the match server' : 'Local processing')}
              </p>
              <h3>Moderation</h3>
              <p>
                {Object.entries(data.moderation)
                  .map(([k, v]) => k + ' ' + v)
                  .join(' · ')}
              </p>
              {data.cycles.map((c: any) => (
                <p key={c.cycleId}>{c.result}</p>
              ))}
              <button
                className="primary"
                onClick={() =>
                  sheet('Advance by one ball', async () => {
                    await api('/simulate', {})
                    sheet()
                    notify('Delivery recorded')
                  })
                }
              >
                Advance by one ball
              </button>
            </>
          )}
    </section>
  )
}
