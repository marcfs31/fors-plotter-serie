import { SendHorizontal } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { MonitorLine } from '../../core/engine'
import { sourceLabel } from '../../shared/api'
import { useTexts } from './i18n'
import { useSetting } from './settings'

const ENDINGS = { none: '', lf: '\n', cr: '\r', crlf: '\r\n' }
const SHOWN = 500

interface Props {
  lines: readonly MonitorLine[]
  /** Ids of the connected sources. */
  targets: string[]
  onSend(source: string, text: string, ending: string): void
}

export function Monitor({ lines, targets, onSend }: Props) {
  const { t } = useTexts()
  const [chosen, setChosen] = useState('')
  const [from, setFrom] = useState('')
  const target = targets.includes(chosen) ? chosen : targets[0]
  const connected = target !== undefined
  const [text, setText] = useState('')
  const [ending, setEnding] = useSetting<keyof typeof ENDINGS>('ending', 'lf')
  const [onlyMessages, setOnlyMessages] = useState(false)
  const [times, setTimes] = useSetting('monitorTimes', false)
  const log = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const history = useRef<{ items: string[]; at: number }>({ items: [], at: 0 })

  const heard = [...new Set([...targets, ...lines.map((l) => l.source)])]
  const several = heard.length > 1
  const only = several && heard.includes(from) ? from : ''
  const shown = lines
    .filter((l) => (!onlyMessages || l.kind !== 'data') && (!only || l.source === only))
    .slice(-SHOWN)
  const lastId = shown.at(-1)?.id

  useLayoutEffect(() => {
    if (stick.current && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [lastId, onlyMessages, only])

  const recall = (step: number): void => {
    const h = history.current
    h.at = Math.min(Math.max(h.at + step, 0), h.items.length)
    setText(h.items[h.at] ?? '')
  }

  return (
    <section className="monitor" aria-label={t.monitor}>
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
            {several && !only && <span className="from">{sourceLabel(l.source)}</span>}
            {l.kind === 'sent' ? t.sent(l.text) : l.text}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!connected) return
          onSend(target, text, ENDINGS[ending])
          if (text) history.current.items.push(text)
          history.current.at = history.current.items.length
          setText('')
        }}
      >
        {targets.length > 1 && (
          <select aria-label={t.sendTo} title={t.sendTo} value={target} onChange={(e) => setChosen(e.target.value)}>
            {targets.map((id) => (
              <option key={id} value={id}>
                {sourceLabel(id)}
              </option>
            ))}
          </select>
        )}
        <input
          aria-label={t.message}
          placeholder={connected ? t.message : t.connectToSend}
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
        <select aria-label={t.lineEnding} value={ending} onChange={(e) => setEnding(e.target.value as keyof typeof ENDINGS)}>
          <option value="none">{t.noEnding}</option>
          <option value="lf">{t.newLine}</option>
          <option value="cr">{t.carriageReturn}</option>
          <option value="crlf">{t.bothEndings}</option>
        </select>
        <button type="submit" disabled={!connected}>
          <SendHorizontal aria-hidden />
          {t.send}
        </button>
        {several && (
          <select aria-label={t.filterSource} title={t.filterSource} value={only} onChange={(e) => setFrom(e.target.value)}>
            <option value="">{t.allSources}</option>
            {heard.map((id) => (
              <option key={id} value={id}>
                {sourceLabel(id)}
              </option>
            ))}
          </select>
        )}
        <label>
          <input type="checkbox" checked={onlyMessages} onChange={(e) => setOnlyMessages(e.target.checked)} />
          {t.hidePlotted}
        </label>
        <label>
          <input type="checkbox" checked={times} onChange={(e) => setTimes(e.target.checked)} />
          {t.showTimes}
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
