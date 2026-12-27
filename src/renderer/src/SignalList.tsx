import { Eye, EyeOff } from 'lucide-react'
import type { Engine } from '../../core/engine'
import { formatValue, formatX } from './format'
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
  return (
    <aside className="signals" aria-label="Signals">
      <header>
        <h2>Signals</h2>
        <span className="figure">
          {cursor === null
            ? 'Latest'
            : xMode === 'samples'
              ? `Sample ${cursor.toLocaleString('en')}`
              : formatX(cursor, 'time', 0.05)}
        </span>
      </header>
      {store.series.length === 0 && <p className="hint">Each value your board prints appears here.</p>}
      <ul>
        {store.series.map(({ id, name }) => {
          const off = hidden.has(name)
          const { color, dash } = seriesStyle(id, theme)
          const s = off ? null : engine.stats(id)
          const value = cursor === null ? store.latest(id) : store.valueAt(id, cursor, xMode)
          return (
            <li key={id} className={off ? 'off' : ''}>
              <button
                type="button"
                className="signal"
                aria-pressed={!off}
                title={off ? `Show ${name}` : `Hide ${name}`}
                onClick={() => onToggle(name)}
              >
                <svg className="key" viewBox="0 0 20 4" aria-hidden="true">
                  <line x1="0" x2="20" y1="2" y2="2" stroke={color} strokeWidth="3" strokeDasharray={dash.map((d) => d / 2).join(' ')} />
                </svg>
                <span className="name">{name}</span>
                {off ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
              {s && (
                <>
                  <div className="value">{formatValue(value)}</div>
                  <dl>
                    <div>
                      <dt>Min</dt>
                      <dd>{formatValue(s.min)}</dd>
                    </div>
                    <div>
                      <dt>Mean</dt>
                      <dd>{formatValue(s.mean)}</dd>
                    </div>
                    <div>
                      <dt>Max</dt>
                      <dd>{formatValue(s.max)}</dd>
                    </div>
                  </dl>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {store.refusedSeries > 0 && (
        <p className="hint">Only the first 64 signals are plotted. Check that the names in your sketch don’t change.</p>
      )}
    </aside>
  )
}
