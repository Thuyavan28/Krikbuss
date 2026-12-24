import { Action } from '../../components/ui/Action'
import { Trace } from '../../components/loaders/Trace'
import { useEffect, useRef, useState } from 'react'
import { Mic, Copy, Send, Square, Trash2 } from 'lucide-react'
import { api } from '../../services/api'
import { useLive, notify } from '../../stores/live'
import { time } from '../../utils/format'
type Exchange = { q: string; answer: string; seq: number; cycleId: number; at: number }
const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
let history: Exchange[] = []
export function Ask() {
  const [text, set] = useState(''),
    [loading, busy] = useState(false),
    [error, err] = useState(''),
    [list, update] = useState(history),
    [listening, listen] = useState(false)
  const mic = useRef<any>(null),
    online = useLive((s) => s.connected)
  useEffect(() => () => mic.current?.abort(), [])
  async function ask(q: string) {
    if (!q.trim() || loading) return
    busy(true)
    err('')
    try {
      const data = await api('/ask', { question: q })
      history = [{ ...data, q }, ...history].slice(0, 20)
      update(history)
      set('')
    } catch (e: any) {
      set(q)
      err(e.message)
    } finally {
      busy(false)
    }
  }
  function voice() {
    if (listening) return mic.current?.stop()
    try {
      const rec = (mic.current = new Speech())
      rec.lang = 'en-IN'
      rec.onstart = () => listen(true)
      rec.onend = () => listen(false)
      rec.onresult = (e: any) => set(e.results[0][0].transcript)
      rec.onerror = () => err('Voice unavailable. Check microphone access or type a question.')
      rec.start()
    } catch {
      err('Could not start voice input.')
    }
  }
  return (
    <div className="stack">
      <div className="flex flex-wrap gap-2">
        {['Who is the top scorer?', 'Current score?', 'Last over?', 'Required rate?'].map((q) => (
          <button className="chip typed" key={q} disabled={!online || loading} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="inlineform"
        onSubmit={(e) => {
          e.preventDefault()
          ask(text)
        }}
      >
        <input
          type="text"
          aria-label="Question"
          placeholder="Ask about the match"
          maxLength={250}
          minLength={3}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        {Speech && (
          <button
            className={'icon ' + (listening ? 'listening' : '')}
            aria-label="Voice input"
            type="button"
            onClick={voice}
          >
            {listening ? <Square /> : <Mic />}
          </button>
        )}
        <Action
          busy={loading}
          aria-label="Send question"
          disabled={!online || loading || text.trim().length < 3}
        >
          <Send size={17} />
        </Action>
      </form>
      {!Speech && <small>Voice input is unavailable here. You can type a question.</small>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => ask(text)}>Retry</button>
        </p>
      )}
      {loading && <Trace compact label="Reading match data" />}
      {list.map((x, k) => (
        <div className="answer" key={x.q + x.seq + k}>
          <small>{x.q}</small>
          <p>{x.answer}</p>
          <small>
            Match {x.cycleId} · #{x.seq} · {time(x.at)}{' '}
            <button
              aria-label="Copy answer"
              onClick={() =>
                navigator.clipboard
                  .writeText(x.answer)
                  .then(() => notify('Copied'))
                  .catch(() => notify('Copy unavailable'))
              }
            >
              <Copy size={14} />
            </button>
          </small>
        </div>
      ))}
      {!!list.length && (
        <button onClick={() => update((history = []))}>
          <Trash2 size={15} /> Clear history
        </button>
      )}
    </div>
  )
}
