import { Action } from '../../components/ui/Action'
import { WindowRows } from '../../components/ui/WindowRows'
import { useEffect, useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Send, MessagesSquare, ArrowDown, ShieldCheck, ShieldAlert } from 'lucide-react'
import { sidesOf, current } from '../../../../shared/model'
import { api } from '../../services/api'
import { notify, patch, sheet, protectedAction, useLive, queries, read } from '../../stores/live'
import { time } from '../../utils/format'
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
