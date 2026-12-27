import { useState } from 'react'
import {
  type Calculation,
  type CalculationKind,
  isWindow,
  MAX_WINDOW,
  MIN_WINDOW,
  type Operator
} from '../../core/calculations'
import { type SeriesInfo, seriesKey, seriesRef } from '../../core/store'
import { useTexts } from './i18n'

const KINDS = ['average', 'median', 'rate', 'scale', 'combine'] as const
const OPERATORS: Record<Operator, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' }

interface Props {
  series: SeriesInfo[]
  labelOf(s: SeriesInfo): string
  onAdd(calculation: Calculation): void
  onCancel(): void
}

export function CalculationForm({ series, labelOf, onAdd, onCancel }: Props) {
  const { t } = useTexts()
  const [kind, setKind] = useState<CalculationKind['kind']>('average')
  const [firstKey, setFirstKey] = useState('')
  const [secondKey, setSecondKey] = useState('')
  const [window, setWindow] = useState('10')
  const [factor, setFactor] = useState('1')
  const [offset, setOffset] = useState('0')
  const [operator, setOperator] = useState<Operator>('-')
  const [name, setName] = useState('')

  const first = series.find((s) => seriesKey(s) === firstKey) ?? series[0]
  const second = series.find((s) => seriesKey(s) === secondKey) ?? series[1] ?? series[0]
  if (!first || !second) return null
  const input = seriesRef(first)
  const a = labelOf(first)
  const number = (text: string): number => (text.trim() === '' ? NaN : Number(text))

  const [definition, suggestion] = ((): [CalculationKind | null, string] => {
    switch (kind) {
      case 'average':
      case 'median': {
        const n = number(window)
        return [isWindow(n) ? { kind, input, window: n } : null, t.calculationName[kind](a, window)]
      }
      case 'rate':
        return [{ kind, input }, t.calculationName.rate(a)]
      case 'scale': {
        const [f, o] = [number(factor), number(offset)]
        const sum = o ? ` ${o < 0 ? '−' : '+'} ${Math.abs(o)}` : ''
        return [
          Number.isFinite(f) && Number.isFinite(o) ? { kind, input, factor: f, offset: o } : null,
          `${a} × ${factor}${sum}`
        ]
      }
      case 'combine':
        return [
          { kind, input, operator, second: seriesRef(second) },
          `${a} ${OPERATORS[operator]} ${labelOf(second)}`
        ]
    }
  })()

  const signalSelect = (label: string, value: SeriesInfo, onChange: (key: string) => void) => (
    <label>
      <span>{label}</span>
      <select value={seriesKey(value)} onChange={(e) => onChange(e.target.value)}>
        {series.map((s) => (
          <option key={s.id} value={seriesKey(s)}>
            {labelOf(s)}
          </option>
        ))}
      </select>
    </label>
  )
  const numberInput = (label: string, value: string, onChange: (text: string) => void, valid: boolean) => (
    <label>
      <span>{label}</span>
      <input type="number" step="any" value={value} aria-invalid={!valid} onChange={(e) => onChange(e.target.value)} />
    </label>
  )

  return (
    <form
      className="calculation"
      aria-label={t.addCalculation}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      onSubmit={(e) => {
        e.preventDefault()
        if (definition) onAdd({ ...definition, id: crypto.randomUUID(), name: name.trim() || suggestion })
      }}
    >
      <label>
        <span>{t.calculation}</span>
        <select autoFocus value={kind} onChange={(e) => setKind(e.target.value as CalculationKind['kind'])}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t.calculationKind[k]}
            </option>
          ))}
        </select>
      </label>
      {signalSelect(t.signal, first, setFirstKey)}
      {(kind === 'average' || kind === 'median') && (
        <label>
          <span>{t.overSamples}</span>
          <input
            type="number"
            min={MIN_WINDOW}
            max={MAX_WINDOW}
            value={window}
            aria-invalid={!definition}
            onChange={(e) => setWindow(e.target.value)}
          />
        </label>
      )}
      {kind === 'scale' && (
        <>
          {numberInput(t.multiplyBy, factor, setFactor, Number.isFinite(number(factor)))}
          {numberInput(t.thenAdd, offset, setOffset, Number.isFinite(number(offset)))}
        </>
      )}
      {kind === 'combine' && (
        <>
          <label>
            <span>{t.operation}</span>
            <select value={operator} onChange={(e) => setOperator(e.target.value as Operator)}>
              {Object.entries(OPERATORS).map(([op, sign]) => (
                <option key={op} value={op}>
                  {sign}
                </option>
              ))}
            </select>
          </label>
          {signalSelect(t.secondSignal, second, setSecondKey)}
        </>
      )}
      <label>
        <span>{t.name}</span>
        <input value={name} placeholder={suggestion} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="actions">
        <button type="submit" className="primary" disabled={!definition}>
          {t.addSignal}
        </button>
        <button type="button" onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  )
}
