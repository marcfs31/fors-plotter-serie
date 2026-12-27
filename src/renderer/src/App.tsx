import { FileChartLine } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { type Calculation, isCalculation, withDependents } from '../../core/calculations'
import { Engine } from '../../core/engine'
import { toCsv } from '../../core/recording'
import { type SeriesInfo, seriesKey } from '../../core/store'
import { type AppError, type SourceConfig, sourceLabel } from '../../shared/api'
import { describeError, isLanguage, type Language, pickLanguage } from '../../shared/i18n'
import lockup from '../assets/fors_lockup_white.svg'
import { ChartArea, type ChartHandle } from './ChartArea'
import { signalLabel, textsFor, TextsContext, useTexts } from './i18n'
import { Monitor } from './Monitor'
import { useSetting } from './settings'
import { SignalGrid } from './SignalGrid'
import { SignalList } from './SignalList'
import { SourceBar } from './SourceBar'
import { SourceStrip } from './SourceStrip'
import { Splitter } from './Splitter'
import { useTheme, type ThemeChoice } from './theme'
import { Toolbar } from './Toolbar'

/** Numbers are redrawn this often; the chart itself follows the screen. */
const PANEL_MS = 100
/** Long recordings make statistics slower, so they refresh less. */
const PANEL_MS_LONG = 500
const LONG_ROWS = 200_000
/** In less than this, as in a small IDE window, the chart needs the monitor's place. */
const ROOMY_HEIGHT = 560

interface Toast {
  text: string
  undo?: () => void
}

export function App() {
  const [stored, setLanguage] = useSetting<Language>('language', pickLanguage(navigator.languages))
  const language = isLanguage(stored) ? stored : 'en'
  const texts = useMemo(() => textsFor(language), [language])
  useEffect(() => {
    document.documentElement.lang = language
    void window.fors.setLanguage(language)
  }, [language])
  return (
    <TextsContext value={texts}>
      <Plotter onLanguage={setLanguage} />
    </TextsContext>
  )
}

function Plotter({ onLanguage }: { onLanguage(language: Language): void }) {
  const { t, format } = useTexts()
  const [engine] = useState(() => new Engine())
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [cursor, setCursor] = useState<number | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [storedCalculations, setCalculations] = useSetting<unknown[]>('calculations', [])
  const calculations = useMemo<Calculation[]>(
    () => (Array.isArray(storedCalculations) ? storedCalculations.filter(isCalculation) : []),
    [storedCalculations]
  )
  const [sourceType, setSourceType] = useSetting<SourceConfig['type']>('source', 'serial')
  const [themeChoice, setThemeChoice] = useSetting<ThemeChoice>('theme', 'system')
  const [split, setSplit] = useSetting('split', false)
  const [fixedY, setFixedY] = useSetting('fixedY', false)
  const [yText, setYText] = useSetting<[string, string]>('yRange', ['0', '1023'])
  const [smooth, setSmooth] = useSetting('smooth', false)
  const [monitorOpen, setMonitorOpen] = useSetting('monitor', innerHeight >= ROOMY_HEIGHT)
  const [sideWidth, setSideWidth] = useSetting('sideWidth', 264)
  const [monitorHeight, setMonitorHeight] = useSetting('monitorHeight', 180)
  const theme = useTheme(themeChoice)
  const chart = useRef<ChartHandle | null>(null)

  useEffect(() => {
    const offStatus = window.fors.onStatus((id, status) => {
      engine.setStatus(id, status)
      redraw()
    })
    const offData = window.fors.onData((id, chunks) => engine.receive(id, chunks))
    let seen = -1
    let last = 0
    const timer = setInterval(() => {
      const now = Date.now()
      const live = engine.connected.length > 0
      if (seen === engine.version && !live) return
      if (engine.store.length > LONG_ROWS && now - last < PANEL_MS_LONG) return
      seen = engine.version
      last = now
      redraw()
    }, PANEL_MS)
    return () => {
      offStatus()
      offData()
      clearInterval(timer)
    }
  }, [engine])

  const connected = engine.connected
  const live = connected.length > 0
  const names = [...engine.sources.keys()].map(sourceLabel).join(', ')
  useEffect(() => {
    const suffix = live ? '' : ` (${t.disconnectedTitle})`
    document.title = names ? `${names}${suffix} · Fors Plotter Serie` : 'Fors Plotter Serie'
  }, [names, live, t])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.undo ? 10_000 : 5000)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    engine.setCalculations(calculations)
    redraw()
  }, [engine, calculations])

  const undoClear = useCallback(() => {
    engine.undoClear()
    setToast(null)
    redraw()
  }, [engine])

  const clear = useCallback(() => {
    if (engine.clear()) setToast({ text: t.cleared, undo: undoClear })
    setCursor(null)
    redraw()
  }, [engine, undoClear, t])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Space' || e.metaKey || e.ctrlKey) return
      if ((e.target as HTMLElement).closest('input, select, button, [tabindex]')) return
      e.preventDefault()
      if (engine.frozen) engine.goLive()
      else engine.pause()
      redraw()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [engine])

  const connect = (config: SourceConfig): void => {
    const { id, replaced } = engine.connect(config)
    if (replaced) setToast({ text: t.newRecording, undo: undoClear })
    redraw()
    void window.fors.connect(id, config)
  }

  const openFile = async (): Promise<void> => {
    const file = await window.fors.openRecording()
    if (!file) return
    if ('error' in file) {
      setToast({ text: describeError(t, file.error) })
      return
    }
    await Promise.all([...engine.sources.keys()].map((id) => window.fors.disconnect(id)))
    const hadData = engine.store.length > 0
    if (!engine.load(file.name, file.text)) {
      setToast({ text: t.noValues(file.name) })
      return
    }
    if (hadData) setToast({ text: t.opened(file.name), undo: undoClear })
    redraw()
  }

  const report = (result: { name: string } | { error: AppError } | null): void => {
    if (result) setToast({ text: 'error' in result ? describeError(t, result.error) : t.saved(result.name) })
  }
  const stamp = (): string => {
    const d = new Date()
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `fors-plot-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  }
  const exportPng = async (): Promise<void> => {
    const png = await chart.current?.toPng()
    if (png) report(await window.fors.saveFile(`${stamp()}.png`, png))
  }

  const removeCalculation = (id: string): void => {
    const gone = withDependents(calculations, id)
    const name = calculations.find((c) => c.id === id)?.name ?? ''
    setCalculations(calculations.filter((c) => !gone.has(c.id)))
    setToast({
      text: t.removed(name),
      undo: () => {
        setCalculations(calculations)
        setToast(null)
      }
    })
  }

  const send = async (source: string, text: string, ending: string): Promise<void> => {
    const error = await window.fors.send(source, text + ending)
    if (error) setToast({ text: describeError(t, error) })
    else engine.log('sent', text, Date.now(), source)
    redraw()
  }

  const yRange = useMemo<[number, number] | null>(() => {
    const [min, max] = yText.map((t) => (t.trim() === '' ? NaN : Number(t))) as [number, number]
    return min < max ? [min, max] : null
  }, [yText])

  const several = engine.store.sources.size > 1
  const labelOf = (s: SeriesInfo): string => signalLabel(t, s, several)
  const visible = engine.store.series
    .filter((s) => !hidden.has(seriesKey(s)))
    .map((s) => ({ id: s.id, label: labelOf(s) }))
  const hasData = engine.store.length > 0 && engine.store.series.length > 0
  const quiet = live && connected.every((s) => s.isQuiet())

  return (
    <div className="app">
      <header className="top" data-theme="dark">
        <img src={lockup} alt="Fors Corp" className="lockup" />
        <h1>Plotter Serie</h1>
        <SourceBar
          type={sourceType}
          onType={setSourceType}
          open={new Set(engine.sources.keys())}
          onConnect={connect}
          onOpenFile={() => void openFile()}
        />
        <span className="spacer" />
        <div className="rate" title={t.rateHint}>
          <SignalGrid rate={engine.rate()} />
          <span className="figure" data-testid="rate">
            {live ? t.rate(format.count(engine.rate())) : t.notConnected}
          </span>
        </div>
      </header>

      <SourceStrip sources={[...engine.sources.values()]} onConnect={connect} />

      <Toolbar
        engine={engine}
        split={split}
        fixedY={fixedY}
        yText={yText}
        yValid={yRange !== null}
        smooth={smooth}
        onSmooth={setSmooth}
        monitorOpen={monitorOpen}
        theme={themeChoice}
        hasData={hasData}
        onSplit={setSplit}
        onFixedY={setFixedY}
        onYText={setYText}
        onMonitor={setMonitorOpen}
        onTheme={setThemeChoice}
        onLanguage={onLanguage}
        onView={() => {
          setCursor(null)
          redraw()
        }}
        onClear={clear}
        onExportCsv={() => void window.fors.saveFile(`${stamp()}.csv`, toCsv(engine.store)).then(report)}
        onExportPng={() => void exportPng()}
      />

      <main>
        <div className="stage">
          <div className="plot">
            {hasData && visible.length > 0 ? (
              <ChartArea
                engine={engine}
                series={visible}
                theme={theme}
                split={split}
                yRange={fixedY ? yRange : null}
                onCursor={setCursor}
                onView={redraw}
                handleRef={chart}
                smooth={smooth}
              />
            ) : (
              <Empty
                allHidden={hasData}
                connected={live}
                quiet={quiet}
                heard={engine.monitor.length > 0}
                onDemo={() => {
                  setSourceType('demo')
                  connect({ type: 'demo' })
                }}
              />
            )}
            <footer className="figure" data-testid="summary">
              {engine.recordingName && <span>{engine.recordingName}</span>}
              <span>{t.sampleCount(format.count(engine.store.received))}</span>
              {engine.store.dropped > 0 && <span>{t.showingLatest(format.count(engine.store.length))}</span>}
              {engine.frozen && <span>{live ? t.pausedRecording : t.zoomed}</span>}
              {hasData && <span className="tip">{t.tips}</span>}
            </footer>
          </div>
          {monitorOpen && (
            <>
              <Splitter label={t.resizeMonitor} axis="y" size={monitorHeight} min={96} max={480} onResize={setMonitorHeight} />
              <div className="dock" style={{ height: monitorHeight }}>
                <Monitor lines={engine.monitor} targets={connected.map((s) => s.id)} onSend={(s, t, e) => void send(s, t, e)} />
              </div>
            </>
          )}
        </div>
        <Splitter label={t.resizeSignals} axis="x" size={sideWidth} min={200} max={480} onResize={setSideWidth} />
        <div className="side" style={{ width: sideWidth }}>
          <SignalList
            engine={engine}
            hidden={hidden}
            cursor={cursor}
            theme={theme}
            calculations={calculations}
            labelOf={labelOf}
            onAddCalculation={(c) => setCalculations([...calculations, c])}
            onRemoveCalculation={removeCalculation}
            onToggle={(key) => {
              const next = new Set(hidden)
              if (!next.delete(key)) next.add(key)
              setHidden(next)
            }}
          />
        </div>
      </main>

      <div className="toast-area" role="status">
        {toast && (
          <div className="toast" data-theme="dark">
            {toast.text}
            {toast.undo && (
              <button type="button" onClick={toast.undo}>
                {t.undo}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface EmptyProps {
  allHidden: boolean
  connected: boolean
  quiet: boolean
  heard: boolean
  onDemo(): void
}

function Empty({ allHidden, connected, quiet, heard, onDemo }: EmptyProps) {
  const { t } = useTexts()
  const [title, text] = allHidden
    ? [t.allHiddenTitle, t.allHiddenText]
    : !connected
      ? [t.emptyTitle, t.emptyText]
      : !quiet
        ? [t.listeningTitle, t.listeningText]
        : heard
          ? [t.noNumbersTitle, t.noNumbersText]
          : [t.nothingTitle, t.nothingText]
  return (
    <div className="empty">
      <FileChartLine aria-hidden />
      <h2>{title}</h2>
      <p>{text}</p>
      {!connected && !allHidden && (
        <button type="button" onClick={onDemo}>
          {t.tryDemo}
        </button>
      )}
    </div>
  )
}
