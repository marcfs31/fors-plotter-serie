import { CircleAlert, LoaderCircle, Pause, Unplug, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Source } from '../../core/source'
import { type SourceConfig, sourceLabel } from '../../shared/api'
import { describeError } from '../../shared/i18n'
import { useTexts } from './i18n'
import { BAUD_RATES } from './SourceBar'

interface Props {
  sources: Source[]
  onConnect(config: SourceConfig): void
}

/** One entry per open source: how it is doing, and what can be done about it. */
export function SourceStrip({ sources, onConnect }: Props) {
  const { t } = useTexts()
  if (!sources.length) return null
  return (
    <ul className="sources" aria-label={t.sources}>
      {sources.map((s) => (
        <SourceItem key={s.id} source={s} onConnect={onConnect} />
      ))}
    </ul>
  )
}

function SourceItem({ source, onConnect }: { source: Source; onConnect: Props['onConnect'] }) {
  const { t, format } = useTexts()
  const { id, config, status } = source
  const label = sourceLabel(id)
  const connected = status.state === 'connected'

  const [tone, icon, title, text] = ((): [string, ReactNode, string, string] => {
    switch (status.state) {
      case 'error':
        return ['fail', <CircleAlert aria-hidden />, t.errorTitle, describeError(t, status.error)]
      case 'waiting':
        return ['warn', <Pause aria-hidden />, t.waitingTitle(status.program), t.waitingText]
      case 'reconnecting':
        return ['warn', <LoaderCircle aria-hidden className="spin" />, t.lostTitle, t.lostText]
      case 'released':
        return ['warn', <Unplug aria-hidden />, t.freedTitle, t.freedText]
      case 'connecting':
        return ['', <LoaderCircle aria-hidden className="spin" />, '', t.connecting]
      default:
        return ['', <span className="dot" />, '', t.rate(format.count(source.rate()))]
    }
  })()

  return (
    <li className={`${tone} ${tone ? 'wide' : ''}`} role={tone === 'fail' ? 'alert' : undefined}>
      {icon}
      <span className="label">{label}</span>
      <span className={tone ? '' : 'figure'}>
        {title && <strong>{title} </strong>}
        {text}
      </span>
      {connected && config.type === 'serial' && (
        <>
          <select
            aria-label={t.speedOf(label)}
            title={t.speedHint}
            value={config.baudRate}
            onChange={(e) => onConnect({ ...config, baudRate: Number(e.target.value) })}
          >
            {BAUD_RATES.map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>
          <button type="button" title={t.freePortHint} onClick={() => void window.fors.release(id)}>
            {t.freePort}
          </button>
        </>
      )}
      {(status.state === 'released' || status.state === 'error') && (
        <button type="button" onClick={() => void window.fors.resume(id)}>
          {t.reconnect}
        </button>
      )}
      <button
        type="button"
        className="icon"
        title={t.disconnectFrom(label)}
        onClick={() => void window.fors.disconnect(id)}
      >
        <X aria-label={t.disconnectFrom(label)} />
      </button>
    </li>
  )
}
