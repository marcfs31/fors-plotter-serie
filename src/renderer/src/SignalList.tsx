import { Eye, EyeOff, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { Calculation } from '../../core/calculations'
import type { Engine } from '../../core/engine'
import { MAX_SERIES, type SeriesInfo, seriesKey } from '../../core/store'
import { CalculationForm } from './CalculationForm'
import { useTexts } from './i18n'
import { seriesStyle, type Theme } from './theme'

interface Props {
  engine: Engine
  hidden: ReadonlySet<string>
  cursor: number | null
  theme: Theme
  calculations: readonly Calculation[]
  labelOf(s: SeriesInfo): string
  onToggle(key: string): void
  onAddCalculation(calculation: Calculation): void
  onRemoveCalculation(id: string): void
}

export function SignalList(props: Props) {
  const { engine, hidden, cursor, theme, calculations, labelOf, onToggle, onAddCalculation, onRemoveCalculation } = props
  const [adding, setAdding] = useState(false)
  const { store, xMode } = engine
  const { t, format } = useTexts()
  const active = new Set(store.series.map((s) => s.calculation?.id))
  const waiting = store.series.length ? calculations.filter((c) => !active.has(c.id)) : []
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
        {store.series.map((series) => {
          const { id, calculation } = series
          const key = seriesKey(series)
          const off = hidden.has(key)
          const label = labelOf(series)
          const { color, dash } = seriesStyle(id, theme)
          const s = off ? null : engine.stats(id)
          const value = cursor === null ? store.latest(id) : store.valueAt(id, cursor, xMode)
          return (
            <li key={id} className={off ? 'off' : ''}>
              <button
                type="button"
                className={calculation ? 'signal calculated' : 'signal'}
                aria-pressed={!off}
                title={off ? t.showSignal(label) : t.hideSignal(label)}
                onClick={() => onToggle(key)}
              >
                <svg className="key" viewBox="0 0 20 4" aria-hidden="true">
                  <line x1="0" x2="20" y1="2" y2="2" stroke={color} strokeWidth="3" strokeDasharray={dash.map((d) => d / 2).join(' ')} />
                </svg>
                <span className="name">{label}</span>
                {off ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
              {calculation && (
                <button
                  type="button"
                  className="remove"
                  title={t.removeSignal(label)}
                  onClick={() => onRemoveCalculation(calculation.id)}
                >
                  <X aria-label={t.removeSignal(label)} />
                </button>
              )}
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
        {waiting.map((c) => (
          <li key={c.id} className="off">
            <span className="signal calculated">
              <span className="name">{c.name}</span>
            </span>
            <button
              type="button"
              className="remove"
              title={t.removeSignal(c.name)}
              onClick={() => onRemoveCalculation(c.id)}
            >
              <X aria-label={t.removeSignal(c.name)} />
            </button>
            <span className="note">{t.waitingForInput}</span>
          </li>
        ))}
      </ul>
      {store.series.length > 0 &&
        (adding ? (
          <CalculationForm
            series={store.series}
            labelOf={labelOf}
            onCancel={() => setAdding(false)}
            onAdd={(c) => {
              onAddCalculation(c)
              setAdding(false)
            }}
          />
        ) : (
          <button type="button" className="add" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            {t.addCalculation}
          </button>
        ))}
      {store.refusedSeries > 0 && (
        <p className="hint">{t.tooManySignals(format.count(MAX_SERIES))}</p>
      )}
    </aside>
  )
}
