import { Eye, EyeOff } from 'lucide-react'
import type { Engine } from '../../core/engine'
import { MAX_SERIES } from '../../core/store'
import { signalName, useTexts } from './i18n'
import { seriesStyle, type Theme } from './theme'

interface Props {
  engine: Engine
  hidden: ReadonlySet<string>
  cursor: number | null
  theme: Theme
  onToggle(name: string): void
}

export function SignalList({ engine, hidden, cursor, theme, onToggle }: Props) {
  const { store, xMode } = engine
  const { t, format } = useTexts()
  return (
    <aside className="signals" aria-label={t.signals}>
      <header>
        <h2>{t.signals}</h2>
        <span className="figure">
          {cursor === null
            ? t.latest
            : xMode === 'samples'
              ? t.sample(format.count(cursor))
              : format.time(cursor, 0.05)}
        </span>
      </header>
      {store.series.length === 0 && <p className="hint">{t.signalsHint}</p>}
      <ul>
        {store.series.map(({ id, name }) => {
          const off = hidden.has(name)
          const label = signalName(t, name)
          const { color, dash } = seriesStyle(id, theme)
          const s = off ? null : engine.stats(id)
          const value = cursor === null ? store.latest(id) : store.valueAt(id, cursor, xMode)
          return (
            <li key={id} className={off ? 'off' : ''}>
              <button
                type="button"
                className="signal"
                aria-pressed={!off}
                title={off ? t.showSignal(label) : t.hideSignal(label)}
                onClick={() => onToggle(name)}
              >
                <svg className="key" viewBox="0 0 20 4" aria-hidden="true">
                  <line x1="0" x2="20" y1="2" y2="2" stroke={color} strokeWidth="3" strokeDasharray={dash.map((d) => d / 2).join(' ')} />
                </svg>
                <span className="name">{label}</span>
                {off ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
              {s && (
                <>
                  <div className="value">{format.value(value)}</div>
                  <dl>
                    <div>
                      <dt>{t.min}</dt>
                      <dd>{format.value(s.min)}</dd>
                    </div>
                    <div>
                      <dt>{t.mean}</dt>
                      <dd>{format.value(s.mean)}</dd>
                    </div>
                    <div>
                      <dt>{t.max}</dt>
                      <dd>{format.value(s.max)}</dd>
                    </div>
                  </dl>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {store.refusedSeries > 0 && (
        <p className="hint">{t.tooManySignals(format.count(MAX_SERIES))}</p>
      )}
    </aside>
  )
}
