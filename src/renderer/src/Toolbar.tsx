import { Download, Image, Monitor as Screen, Moon, Pause, Play, Sun, Terminal, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Engine } from '../../core/engine'
import type { XMode } from '../../core/store'
import { isLanguage, LANGUAGES, type Language } from '../../shared/i18n'
import { type Texts, useTexts } from './i18n'
import type { ThemeChoice } from './theme'

const SPANS: Record<XMode, number[]> = {
  samples: [100, 500, 1000, 5000, 10_000],
  time: [5, 10, 30, 60, 300]
}
const CUSTOM = 'custom'

function spanLabel({ t, format }: Texts, span: number, mode: XMode): string {
  if (mode === 'samples') return t.lastSamples(format.count(span))
  return span < 60 ? t.lastSeconds(format.count(span)) : t.lastMinutes(format.count(span / 60))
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
  onLanguage(language: Language): void
  onView(): void
  onClear(): void
  onExportCsv(): void
  onExportPng(): void
}

export function Toolbar(p: Props) {
  const { engine } = p
  const texts = useTexts()
  const { t } = texts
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
    <div className="toolbar" role="toolbar" aria-label={t.chart}>
      <button
        type="button"
        className={frozen ? 'primary' : ''}
        disabled={!p.hasData}
        title={t.space}
        onClick={view(() => (frozen ? engine.goLive() : engine.pause()))}
      >
        {frozen ? <Play aria-hidden /> : <Pause aria-hidden />}
        {frozen ? (engine.recordingName ? t.showAll : t.goLive) : t.pause}
      </button>

      <label>
        <span>{t.show}</span>
        <select
          aria-label={t.visibleRange}
          value={isCustom ? CUSTOM : (engine.span ?? 'fit')}
          onChange={(e) => {
            const v = e.target.value
            setCustom(v === CUSTOM)
            if (v !== CUSTOM) view(() => engine.setSpan(v === 'fit' ? null : Number(v)))()
          }}
        >
          <option value="fit">{t.allData}</option>
          {presets.map((s) => (
            <option key={s} value={s}>
              {spanLabel(texts, s, engine.xMode)}
            </option>
          ))}
          <option value={CUSTOM}>{t.custom}</option>
        </select>
        {isCustom && (
          <input
            className="short"
            type="number"
            min={1}
            aria-label={engine.xMode === 'samples' ? t.samplesToShow : t.secondsToShow}
            placeholder={engine.xMode === 'samples' ? t.samplesUnit : t.secondsUnit}
            defaultValue={engine.span ?? ''}
            onChange={(e) => {
              const n = e.target.valueAsNumber
              if (n > 0) view(() => engine.setSpan(n))()
            }}
          />
        )}
      </label>

      <label>
        <span>{t.by}</span>
        <select
          aria-label={t.horizontalAxis}
          value={engine.xMode}
          disabled={!engine.hasTime}
          title={engine.hasTime ? undefined : t.noTimes}
          onChange={(e) => {
            setCustom(false)
            view(() => engine.setXMode(e.target.value as XMode))()
          }}
        >
          <option value="samples">{t.bySample}</option>
          <option value="time">{t.byTime}</option>
        </select>
      </label>

      <label>
        <span>{t.panels}</span>
        <select aria-label={t.panels} value={p.split ? 'split' : 'one'} onChange={(e) => p.onSplit(e.target.value === 'split')}>
          <option value="one">{t.together}</option>
          <option value="split">{t.onePerSignal}</option>
        </select>
      </label>

      <label title={p.split ? t.ownScale : undefined}>
        <span>{t.scale}</span>
        <select
          aria-label={t.verticalScale}
          value={p.fixedY && !p.split ? 'fixed' : 'auto'}
          disabled={p.split}
          onChange={(e) => p.onFixedY(e.target.value === 'fixed')}
        >
          <option value="auto">{t.fitValues}</option>
          <option value="fixed">{t.fixed}</option>
        </select>
        {p.fixedY && !p.split && (
          <>
            {[t.lowest, t.highest].map((label, i) => (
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

      <label title={t.interpolateHint}>
        <input type="checkbox" checked={p.smooth} onChange={(e) => p.onSmooth(e.target.checked)} />
        {t.interpolate}
      </label>

      <span className="spacer" />

      <button type="button" className="icon" title={t.clear} disabled={!p.hasData} onClick={p.onClear}>
        <Trash2 aria-label={t.clear} />
      </button>
      <button type="button" className="icon" title={t.saveCsv} disabled={!p.hasData} onClick={p.onExportCsv}>
        <Download aria-label={t.saveCsv} />
      </button>
      <button type="button" className="icon" title={t.saveImage} disabled={!p.hasData} onClick={p.onExportPng}>
        <Image aria-label={t.saveImage} />
      </button>
      <button
        type="button"
        className="icon"
        title={p.monitorOpen ? t.hideMonitor : t.showMonitor}
        aria-pressed={p.monitorOpen}
        onClick={() => p.onMonitor(!p.monitorOpen)}
      >
        <Terminal aria-label={t.monitor} />
      </button>
      <button
        type="button"
        className="icon"
        title={t.theme[p.theme]}
        onClick={() => p.onTheme(themes[(themes.indexOf(p.theme) + 1) % themes.length]!)}
      >
        <NextTheme aria-label={t.theme[p.theme]} />
      </button>
      <select
        className="language"
        aria-label={t.language}
        title={t.language}
        value={texts.language}
        onChange={(e) => isLanguage(e.target.value) && p.onLanguage(e.target.value)}
      >
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
    </div>
  )
}
