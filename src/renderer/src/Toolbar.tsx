import { Download, Image, Monitor as Screen, Moon, Pause, Play, Sun, Terminal, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Engine } from '../../core/engine'
import type { XMode } from '../../core/store'
import type { ThemeChoice } from './theme'

const SPANS: Record<XMode, number[]> = {
  samples: [100, 500, 1000, 5000, 10_000],
  time: [5, 10, 30, 60, 300]
}
const CUSTOM = 'custom'

function spanLabel(span: number, mode: XMode): string {
  if (mode === 'samples') return `Last ${span.toLocaleString('en')} samples`
  return span < 60 ? `Last ${span} s` : `Last ${span / 60} min`
}

interface Props {
  engine: Engine
  split: boolean
  smooth: boolean
  fixedY: boolean
  yText: [string, string]
  yValid: boolean
  monitorOpen: boolean
  theme: ThemeChoice
  hasData: boolean
  onSplit(split: boolean): void
  onSmooth(smooth: boolean): void
  onFixedY(fixed: boolean): void
  onYText(text: [string, string]): void
  onMonitor(open: boolean): void
  onTheme(theme: ThemeChoice): void
  onView(): void
  onClear(): void
  onExportCsv(): void
  onExportPng(): void
}

export function Toolbar(p: Props) {
  const { engine } = p
  const [custom, setCustom] = useState(false)
  const frozen = engine.frozen !== null
  const presets = SPANS[engine.xMode]
  const isCustom = custom || (engine.span !== null && !presets.includes(engine.span))
  const view = (change: () => void) => (): void => {
    change()
    p.onView()
  }
  const NextTheme = { system: Screen, light: Sun, dark: Moon }[p.theme]
  const themes: ThemeChoice[] = ['system', 'light', 'dark']

  return (
    <div className="toolbar" role="toolbar" aria-label="Chart">
      <button
        type="button"
        className={frozen ? 'primary' : ''}
        disabled={!p.hasData}
        title="Space"
        onClick={view(() => (frozen ? engine.goLive() : engine.pause()))}
      >
        {frozen ? <Play aria-hidden /> : <Pause aria-hidden />}
        {frozen ? (engine.recordingName ? 'Show all' : 'Go live') : 'Pause'}
      </button>

      <label>
        <span>Show</span>
        <select
          aria-label="Visible range"
          value={isCustom ? CUSTOM : (engine.span ?? 'fit')}
          onChange={(e) => {
            const v = e.target.value
            setCustom(v === CUSTOM)
            if (v !== CUSTOM) view(() => engine.setSpan(v === 'fit' ? null : Number(v)))()
          }}
        >
          <option value="fit">All data</option>
          {presets.map((s) => (
            <option key={s} value={s}>
              {spanLabel(s, engine.xMode)}
            </option>
          ))}
          <option value={CUSTOM}>Custom…</option>
        </select>
        {isCustom && (
          <input
            className="short"
            type="number"
            min={1}
            aria-label={engine.xMode === 'samples' ? 'Samples to show' : 'Seconds to show'}
            placeholder={engine.xMode === 'samples' ? 'samples' : 'seconds'}
            defaultValue={engine.span ?? ''}
            onChange={(e) => {
              const n = e.target.valueAsNumber
              if (n > 0) view(() => engine.setSpan(n))()
            }}
          />
        )}
      </label>

      <label>
        <span>By</span>
        <select
          aria-label="Horizontal axis"
          value={engine.xMode}
          disabled={!engine.hasTime}
          title={engine.hasTime ? undefined : 'This file has no times'}
          onChange={(e) => {
            setCustom(false)
            view(() => engine.setXMode(e.target.value as XMode))()
          }}
        >
          <option value="samples">Sample</option>
          <option value="time">Time</option>
        </select>
      </label>

      <label>
        <span>Panels</span>
        <select aria-label="Panels" value={p.split ? 'split' : 'one'} onChange={(e) => p.onSplit(e.target.value === 'split')}>
          <option value="one">Together</option>
          <option value="split">One per signal</option>
        </select>
      </label>

      <label title={p.split ? 'Each panel has its own scale' : undefined}>
        <span>Height</span>
        <select
          aria-label="Vertical scale"
          value={p.fixedY && !p.split ? 'fixed' : 'auto'}
          disabled={p.split}
          onChange={(e) => p.onFixedY(e.target.value === 'fixed')}
        >
          <option value="auto">Fit values</option>
          <option value="fixed">Fixed</option>
        </select>
        {p.fixedY && !p.split && (
          <>
            {(['Lowest value', 'Highest value'] as const).map((label, i) => (
              <input
                key={label}
                className="short"
                type="number"
                step="any"
                aria-label={label}
                aria-invalid={!p.yValid}
                value={p.yText[i]}
                onChange={(e) => p.onYText(i ? [p.yText[0], e.target.value] : [e.target.value, p.yText[1]])}
              />
            ))}
          </>
        )}
      </label>

      <label title="Draw curves between samples. Turn off to see the exact measured shape.">
        <input type="checkbox" checked={p.smooth} onChange={(e) => p.onSmooth(e.target.checked)} />
        Interpolate
      </label>

      <span className="spacer" />

      <button type="button" className="icon" title="Clear data" disabled={!p.hasData} onClick={p.onClear}>
        <Trash2 aria-label="Clear data" />
      </button>
      <button type="button" className="icon" title="Save data as CSV" disabled={!p.hasData} onClick={p.onExportCsv}>
        <Download aria-label="Save data as CSV" />
      </button>
      <button type="button" className="icon" title="Save chart as image" disabled={!p.hasData} onClick={p.onExportPng}>
        <Image aria-label="Save chart as image" />
      </button>
      <button
        type="button"
        className="icon"
        title={p.monitorOpen ? 'Hide monitor' : 'Show monitor'}
        aria-pressed={p.monitorOpen}
        onClick={() => p.onMonitor(!p.monitorOpen)}
      >
        <Terminal aria-label="Monitor" />
      </button>
      <button
        type="button"
        className="icon"
        title={`Theme: ${p.theme}`}
        onClick={() => p.onTheme(themes[(themes.indexOf(p.theme) + 1) % themes.length]!)}
      >
        <NextTheme aria-label={`Theme: ${p.theme}`} />
      </button>
    </div>
  )
}
