import { SendHorizontal } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { MonitorLine } from '../../core/engine'
import { useSetting } from './settings'

const ENDINGS = { none: '', lf: '\n', cr: '\r', crlf: '\r\n' }
const SHOWN = 500

interface Props {
  lines: readonly MonitorLine[]
  connected: boolean
  onSend(text: string, ending: string): void
}

export function Monitor({ lines, connected, onSend }: Props) {
  const [text, setText] = useState('')
  const [ending, setEnding] = useSetting<keyof typeof ENDINGS>('ending', 'lf')
  const [onlyMessages, setOnlyMessages] = useState(false)
  const [times, setTimes] = useSetting('monitorTimes', false)
  const log = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const history = useRef<{ items: string[]; at: number }>({ items: [], at: 0 })

  const shown = (onlyMessages ? lines.filter((l) => l.kind !== 'data') : lines).slice(-SHOWN)
  const lastId = shown.at(-1)?.id

  useLayoutEffect(() => {
    if (stick.current && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [lastId, onlyMessages])

  const recall = (step: number): void => {
    const h = history.current
    h.at = Math.min(Math.max(h.at + step, 0), h.items.length)
    setText(h.items[h.at] ?? '')
  }

  return (
    <section className="monitor" aria-label="Monitor">
      <div
        className="log"
        ref={log}
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
      >
        {shown.map((l) => (
          <div key={l.id} className={l.kind}>
            {times && <span className="time">{clock(l.t)}</span>}
            {l.kind === 'sent' ? `You sent: ${l.text}` : l.text}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!connected) return
          onSend(text, ENDINGS[ending])
          if (text) history.current.items.push(text)
          history.current.at = history.current.items.length
          setText('')
        }}
      >
        <input
          aria-label="Message to the board"
          placeholder={connected ? 'Message to the board' : 'Connect to send messages'}
          value={text}
          disabled={!connected}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') recall(-1)
            else if (e.key === 'ArrowDown') recall(1)
            else return
            e.preventDefault()
          }}
        />
        <select aria-label="Line ending" value={ending} onChange={(e) => setEnding(e.target.value as keyof typeof ENDINGS)}>
          <option value="none">No line ending</option>
          <option value="lf">New line</option>
          <option value="cr">Carriage return</option>
          <option value="crlf">Both NL and CR</option>
        </select>
        <button type="submit" disabled={!connected}>
          <SendHorizontal aria-hidden />
          Send message
        </button>
        <label>
          <input type="checkbox" checked={onlyMessages} onChange={(e) => setOnlyMessages(e.target.checked)} />
          Hide plotted lines
        </label>
        <label>
          <input type="checkbox" checked={times} onChange={(e) => setTimes(e.target.checked)} />
          Show times
        </label>
      </form>
    </section>
  )
}

function clock(t: number): string {
  const d = new Date(t)
  const pad = (n: number, width = 2): string => String(n).padStart(width, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
}
