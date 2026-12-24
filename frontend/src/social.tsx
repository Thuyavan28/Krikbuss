import { Action } from './action'
import { WindowRows } from './window'
import { useEffect, useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  Target,
  ChevronRight,
  Trophy,
  Lock,
  Send,
  MessagesSquare,
  Timer,
  ArrowDown,
  ShieldCheck,
  ShieldAlert,
  Check,
} from 'lucide-react'
import { sidesOf, current, upcoming, buckets, type Match } from '../../shared/model'
import { api, notify, patch, sheet, time, protectedAction, useLive, queries, read } from './live'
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
export function Leaders({ compact = false }: { compact?: boolean }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['leaders'],
    queryFn: () => api('/leaderboard'),
  })
  const id = useLive((s) => s.session?.user.id)
  return (
    <section className="panel">
      <div className="panelTitle">
        <h2>
          <Trophy />
          Leaderboard
        </h2>
        {compact && (
          <Link to="/leaderboard">
            View all <ChevronRight />
          </Link>
        )}
      </div>
      {data?.length ? (
        data.slice(0, compact ? 5 : data.length).map((r: any, k: number) => (
          <motion.div layout="position" className="item" key={r.userId}>
            <span>
              {k + 1}. {r.name} {r.userId === id ? '(you)' : ''}
              {!compact && (
                <small>
                  {r.exact} exact · {r.accuracy}% accuracy · {r.streak} streak
                </small>
              )}
            </span>
            <b>{r.points} pts</b>
          </motion.div>
        ))
      ) : (
        <p className="pad">
          {error?.message ||
            (isLoading ? 'Loading rankings…' : 'Rankings appear after the first prediction settles.')}
        </p>
      )}
    </section>
  )
}
export function Chat() {
  const { data, error, isLoading } = useQuery({ queryKey: ['chat'], queryFn: () => api('/chat') })
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => api('/api/settings'),
    retry: false,
    refetchInterval: (q) => (q.state.data?.moderation ? 30000 : 10000),
  })
  const available = settings.data?.moderation === true && !settings.isError
  const matchNo = useLive((s) => s.snapshot?.match.cycleId)
  const innings = useLive((s) => s.snapshot?.match.innings)
  const batting = useLive((s) =>
    s.snapshot ? sidesOf(s.snapshot.match)[current(s.snapshot.match).team].short : '',
  )
  const fan = useLive((s) => s.session?.user.id)
  const [loadingOlder, loadOlder] = useState(false),
    [older, setOlder] = useState<any[]>([]),
    text = useLive((s) => s.fanDraft),
    [err, setErr] = useState(''),
    pending = useLive((s) => s.sendingChat)
  const connected = useLive((s) => s.connected)
  const all = [...new Map([...(data || []), ...older].map((m) => [m._id, m])).values()]
  const canPost = connected && available
  const status = !connected
    ? 'Reconnecting'
    : settings.isLoading
      ? 'Checking chat'
      : available
        ? 'Moderated chat'
        : 'Posting paused'
  const notice = !connected
    ? 'You can keep typing while we reconnect.'
    : settings.isLoading
      ? 'Checking whether you can post…'
      : settings.isError
        ? 'Couldn’t check chat availability. Your draft will stay here.'
        : settings.data?.moderationStatus === 'quota'
          ? 'The chat review limit has been reached. You can still write a draft.'
          : 'Message review is unavailable. You can still write a draft.'
  const listRef = useRef<HTMLDivElement>(null)
  function latest() {
    const scroller = listRef.current?.querySelector('.chatWindow') || listRef.current
    if (scroller) scroller.scrollTop = scroller.scrollHeight
  }
  const newest = all[0]?._id
  const lastAuthor = all[0]?.userId
  useEffect(() => {
    if (newest && lastAuthor === fan) latest()
  }, [newest, lastAuthor, fan])
  useEffect(() => {
    patch({ unread: 0 })
  }, [])
  async function send() {
    if (!read().connected || read().sendingChat || !text.trim() || !available) return
    patch({ sendingChat: true })
    setErr('')
    try {
      const approved = await api('/chat', { text })
      if (read().fanDraft === text) patch({ fanDraft: '' })
      queries.setQueryData(['chat'], (messages: any[] | undefined) => [
        approved,
        ...(messages || []).filter((m) => m._id !== approved._id),
      ])
      void queries.invalidateQueries({ queryKey: ['chat'] })
    } catch (e: any) {
      setErr(e.message)
      void settings.refetch()
    } finally {
      patch({ sendingChat: false })
    }
  }
  return (
    <section className="panel fanRoom">
      <div className="panelTitle">
        <h2>
          <MessagesSquare />
          Fan Zone
        </h2>
        <button onClick={() => sheet('Chat rules')}>Chat rules</button>
      </div>
      <div className="conversationStatus">
        <span>
          Match {matchNo} · Innings {innings} · {batting} batting
        </span>
        <strong role="status">
          {canPost ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
          {status}
        </strong>
      </div>
      <div className="messages" id="messages" ref={listRef}>
        {all.length >= 30 && (
          <button
            className="chip"
            disabled={loadingOlder}
            onClick={async () => {
              loadOlder(true)
              try {
                const more = await api('/chat?before=' + all.at(-1)._id)
                if (!more.length) notify('Start of chat')
                setOlder([...older, ...more])
              } catch {
                notify('Unable to load history')
              } finally {
                loadOlder(false)
              }
            }}
          >
            {loadingOlder ? 'Loading...' : 'Older messages'}
          </button>
        )}
        {!all.length && (
          <div className="conversationEmpty">
            <MessagesSquare size={26} aria-hidden />
            <h3>
              {isLoading
                ? 'Loading messages…'
                : error
                  ? 'Messages unavailable'
                  : 'Who’s changing the game?'}
            </h3>
            <p>
              {error?.message ||
                (!isLoading &&
                  (available
                    ? 'Start the conversation with your take on the match.'
                    : 'No messages yet.'))}
            </p>
          </div>
        )}
        <WindowRows
          chat
          items={all.slice().reverse()}
          keyFor={(x) => x._id}
          render={(x) => (
            <div className="message" key={x._id}>
              <span className="fanFace" aria-hidden>
                {x.name
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((word: string) => word[0])
                  .join('')
                  .toUpperCase()}
              </span>
              <div>
                <strong>
                  {x.name}
                  {fan === x.userId ? ' (you)' : ''}
                </strong>{' '}
                <small>{time(x.at)}</small>
                <p>{x.text}</p>
              </div>
            </div>
          )}
        />
      </div>
      <div className="pad">
        {!canPost && (
          <div className="chatPause">
            <span id="pauseReason" role="status">
              {notice}
            </span>
            {connected && !settings.isLoading && (
              <button
                type="button"
                className="chip"
                disabled={settings.isFetching}
                onClick={() => settings.refetch()}
              >
                {settings.isFetching ? 'Checking…' : 'Check again'}
              </button>
            )}
          </div>
        )}
        <form
          className="inlineform"
          onSubmit={(e) => {
            e.preventDefault()
            if (available && !pending && connected && text.trim()) protectedAction(send)
          }}
        >
          <input
            aria-label="Message"
            onFocus={(event) =>
              event.currentTarget.closest('.pad')?.scrollIntoView({ block: 'nearest' })
            }
            maxLength={280}
            placeholder="Write a message"
            aria-describedby={canPost ? 'fanLimit' : 'pauseReason fanLimit'}
            value={text}
            onChange={(e) => {
              patch({ fanDraft: e.target.value })
              setErr('')
            }}
          />
          <Action
            busy={pending}
            disabled={pending || !connected || !text.trim() || !available}
            aria-label="Send message"
          >
            <Send size={17} />
          </Action>
          {all.length > 0 && (
            <button type="button" className="icon" aria-label="Latest messages" onClick={latest}>
              <ArrowDown />
            </button>
          )}
        </form>
        <div className="composeNote">
          <small>
            {pending
              ? 'Checking your message…'
              : !canPost
                ? 'Send will be available when chat resumes.'
                : fan
                  ? 'Messages are reviewed before posting.'
                  : 'Sign in to post. Anyone can follow the conversation.'}
          </small>
          <small id="fanLimit">{text.length}/280</small>
        </div>
        {err && canPost && <p role="alert">{err}</p>}
      </div>
    </section>
  )
}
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
                {data.clients != null && <>{data.clients} connections · Dispatch {data.latency} ms · </>}
                MongoDB{' '}
                {data.database ? 'online' : 'offline'} · Redis {data.redis}
              </p>
              <h3>Commentary jobs</h3>
              <p>
                {Object.entries(data.queue || {})
                  .map(([k, v]) => k + ' ' + v)
                  .join(' · ') || (data.clients == null ? 'Managed by the match server' : 'Local processing')}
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
