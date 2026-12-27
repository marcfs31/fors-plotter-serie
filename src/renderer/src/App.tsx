import { CircleAlert, FileChartLine, LoaderCircle, Pause, Unplug } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Engine } from '../../core/engine'
import { toCsv } from '../../core/recording'
import type { SourceConfig, Status } from '../../shared/api'
import lockup from '../assets/fors_lockup_white.svg'
import { ChartArea, type ChartHandle } from './ChartArea'
import { Monitor } from './Monitor'
import { useSetting } from './settings'
import { SignalGrid } from './SignalGrid'
import { SignalList } from './SignalList'
import { SourceBar } from './SourceBar'
import { Splitter } from './Splitter'
import { useTheme, type ThemeChoice } from './theme'
import { Toolbar } from './Toolbar'

/** Numbers are redrawn this often; the chart itself follows the screen. */
const PANEL_MS = 100
/** Long recordings make statistics slower, so they refresh less. */
const PANEL_MS_LONG = 500
const LONG_ROWS = 200_000
const QUIET_MS = 3000

interface Toast {
  text: string
  undo?: () => void
}

export function App() {
  const [engine] = useState(() => new Engine())
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const [quiet, setQuiet] = useState(false)
  const [source, setSource] = useState<SourceConfig | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [sourceType, setSourceType] = useSetting<SourceConfig['type']>('source', 'serial')
  const [themeChoice, setThemeChoice] = useSetting<ThemeChoice>('theme', 'system')
  const [split, setSplit] = useSetting('split', false)
  const [fixedY, setFixedY] = useSetting('fixedY', false)
  const [yText, setYText] = useSetting<[string, string]>('yRange', ['0', '1023'])
  const [smooth, setSmooth] = useSetting('smooth', false)
  const [monitorOpen, setMonitorOpen] = useSetting('monitor', true)
  const [sideWidth, setSideWidth] = useSetting('sideWidth', 264)
  const [monitorHeight, setMonitorHeight] = useSetting('monitorHeight', 180)
  const theme = useTheme(themeChoice)
  const chart = useRef<ChartHandle | null>(null)

  useEffect(() => {
    const offStatus = window.fors.onStatus((s) => {
      engine.setStatus(s)
      setStatus(s)
    })
    const offData = window.fors.onData((chunks) => engine.receive(chunks))
    let seen = -1
    let last = 0
    const timer = setInterval(() => {
      const now = Date.now()
      const live = engine.status.state === 'connected'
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

  useEffect(() => {
    if (status.state !== 'connected') return
    const timer = setTimeout(() => setQuiet(true), QUIET_MS)
    return () => {
      clearTimeout(timer)
      setQuiet(false)
    }
  }, [status.state])

  useEffect(() => {
    const name =
      source?.type === 'serial' ? source.path : source?.type === 'tcp' ? `${source.host}:${source.port}` : source && 'Demo'
    const suffix = status.state === 'connected' ? '' : ' (disconnected)'
    document.title = name ? `${name}${suffix} · Fors Plotter Serie` : 'Fors Plotter Serie'
  }, [source, status.state])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.undo ? 10_000 : 5000)
    return () => clearTimeout(timer)
  }, [toast])

  const undoClear = useCallback(() => {
    engine.undoClear()
    setToast(null)
    redraw()
  }, [engine])

  const clear = useCallback(() => {
    if (engine.clear()) setToast({ text: 'Data cleared.', undo: undoClear })
    setCursor(null)
    redraw()
  }, [engine, undoClear])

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
    if (engine.prepare(config)) setToast({ text: 'New source, new recording.', undo: undoClear })
    setSource(config)
    void window.fors.connect(config)
  }

  const openFile = async (): Promise<void> => {
    const file = await window.fors.openRecording()
    if (!file) return
    if ('error' in file) {
      setToast({ text: file.error })
      return
    }
    await window.fors.disconnect()
    const hadData = engine.store.length > 0
    if (!engine.load(file.name, file.text)) {
      setToast({ text: `${file.name} has no values to plot. Choose a CSV file or a saved serial log.` })
      return
    }
    if (hadData) setToast({ text: `${file.name} opened.`, undo: undoClear })
    redraw()
  }

  const report = (result: { name: string } | { error: string } | null): void => {
    if (result) setToast({ text: 'error' in result ? result.error : `Saved as ${result.name}.` })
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

  const send = async (text: string, ending: string): Promise<void> => {
    const error = await window.fors.send(text + ending)
    if (error) setToast({ text: error })
    else engine.log('sent', text)
    redraw()
  }

  const yRange = useMemo<[number, number] | null>(() => {
    const [min, max] = yText.map((t) => (t.trim() === '' ? NaN : Number(t))) as [number, number]
    return min < max ? [min, max] : null
  }, [yText])

  const visible = engine.store.series.filter((s) => !hidden.has(s.name))
  const hasData = engine.store.length > 0 && engine.store.series.length > 0
  const connected = status.state === 'connected'

  return (
    <div className="app">
      <header className="top" data-theme="dark">
        <img src={lockup} alt="Fors Corp" className="lockup" />
        <h1>Plotter Serie</h1>
        <SourceBar
          type={sourceType}
          onType={setSourceType}
          status={status}
          onConnect={connect}
          onDisconnect={() => void window.fors.disconnect()}
          onOpenFile={() => void openFile()}
        />
        {connected && source?.type === 'serial' && (
          <button
            type="button"
            title="Let another program use the port. You can take it back at any time."
            onClick={() => void window.fors.release()}
          >
            Free port
          </button>
        )}
        <span className="spacer" />
        <div className="rate" title="Lines received per second">
          <SignalGrid rate={connected ? engine.rate() : 0} />
          <span className="figure" data-testid="rate">
            {connected ? `${engine.rate()} lines/s` : 'Not connected'}
          </span>
        </div>
      </header>

      <Notice status={status} />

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
                connected={connected}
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
              <span>{engine.store.received.toLocaleString('en')} samples</span>
              {engine.store.dropped > 0 && <span>showing the latest {engine.store.length.toLocaleString('en')}</span>}
              {engine.frozen && <span>{connected ? 'Paused, still recording' : 'Zoomed'}</span>}
              {hasData && <span className="tip">Drag to zoom · Scroll to zoom · Shift-scroll to move · Double-click to reset</span>}
            </footer>
          </div>
          {monitorOpen && (
            <>
              <Splitter label="monitor" axis="y" size={monitorHeight} min={96} max={480} onResize={setMonitorHeight} />
              <div className="dock" style={{ height: monitorHeight }}>
                <Monitor lines={engine.monitor} connected={connected} onSend={(t, e) => void send(t, e)} />
              </div>
            </>
          )}
        </div>
        <Splitter label="signal list" axis="x" size={sideWidth} min={200} max={480} onResize={setSideWidth} />
        <div className="side" style={{ width: sideWidth }}>
          <SignalList
            engine={engine}
            hidden={hidden}
            cursor={cursor}
            theme={theme}
            onToggle={(name) => {
              const next = new Set(hidden)
              if (!next.delete(name)) next.add(name)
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
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Notice({ status }: { status: Status }) {
  switch (status.state) {
    case 'error':
      return (
        <div className="notice fail" role="alert">
          <CircleAlert aria-hidden />
          <strong>Not connected.</strong> {status.message}
        </div>
      )
    case 'waiting':
      return (
        <div className="notice warn" role="status">
          <Pause aria-hidden />
          <strong>{status.program} is using the port.</strong> Plotting starts again by itself when it’s done.
        </div>
      )
    case 'reconnecting':
      return (
        <div className="notice warn" role="status">
          <LoaderCircle aria-hidden className="spin" />
          <strong>The board went away.</strong> Reconnecting as soon as it’s back.
        </div>
      )
    case 'released':
      return (
        <div className="notice warn" role="status">
          <Unplug aria-hidden />
          <strong>Port free.</strong> Upload your sketch, then take the port back.
          <button type="button" onClick={() => void window.fors.resume()}>
            Reconnect
          </button>
        </div>
      )
    default:
      return null
  }
}

interface EmptyProps {
  allHidden: boolean
  connected: boolean
  quiet: boolean
  heard: boolean
  onDemo(): void
}

function Empty({ allHidden, connected, quiet, heard, onDemo }: EmptyProps) {
  const [title, text] = allHidden
    ? ['All signals are hidden', 'Choose a signal in the list to show it.']
    : !connected
      ? ['Connect a board to start plotting', 'Any sketch that prints numbers with Serial.println() works as it is.']
      : !quiet
        ? ['Listening…', 'The chart starts with the first number.']
        : heard
          ? ['Text is arriving, but no numbers', 'If the monitor shows odd characters, choose the same speed as Serial.begin() in your sketch.']
          : ['Nothing has arrived yet', 'Check that the sketch prints with Serial.println(), and that the speed matches Serial.begin().']
  return (
    <div className="empty">
      <FileChartLine aria-hidden />
      <h2>{title}</h2>
      <p>{text}</p>
      {!connected && !allHidden && (
        <button type="button" onClick={onDemo}>
          Try the demo
        </button>
      )}
    </div>
  )
}
