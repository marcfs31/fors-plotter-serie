import type { Chunk, SourceConfig, Status } from '../shared/api'
import { LineParser, LineSplitter, type ParsedLine } from './parser'
import { fromText } from './recording'
import { DataStore, type Stats, type XMode } from './store'

/** Bytes this soon after connecting may start in the middle of a line. */
const MID_LINE_MS = 100
/** Lines that arrive together are spread over at most this long. */
const MAX_SPREAD_MS = 50
const MONITOR_LINES = 1000
const RATE_WINDOW_MS = 1000
/** Closest zoom, in samples or seconds. */
const MIN_SPAN = { samples: 4, time: 0.001 }

export interface MonitorLine {
  id: number
  kind: ParsedLine['kind'] | 'sent'
  text: string
  /** Milliseconds since the epoch. */
  t: number
}

interface Recording {
  store: DataStore
  name: string | null
  xMode: XMode
  hasTime: boolean
}

/** Everything the window shows, independent of how it is drawn. */
export class Engine {
  store = new DataStore()
  /** File name when showing a saved recording. */
  recordingName: string | null = null
  hasTime = true
  xMode: XMode = 'samples'
  /** Width of the live view in samples or seconds; null fits all data. */
  span: number | null = null
  /** Set while paused or zoomed: the view stays put and recording continues. */
  frozen: [number, number] | null = null
  status: Status = { state: 'idle' }
  monitor: MonitorLine[] = []
  /** Bumped whenever the picture may have changed. */
  version = 0

  private splitter = new LineSplitter()
  private parser = new LineParser()
  private startedAt: number | null = null
  private lastChunkAt = 0
  private connectedAt = 0
  private atFirstLine = false
  /** When the connection ended; the break is drawn once data continues. */
  private lostAt: number | null = null
  private sourceKey = ''
  private lineId = 0
  private rates: { t: number; lines: number }[] = []
  private previous: Recording | null = null

  /** Call before connecting. Returns true when earlier data was set aside and can be restored. */
  prepare(config: SourceConfig): boolean {
    // Trying another speed on the same port continues the recording.
    const key = config.type === 'serial' ? config.path : JSON.stringify(config)
    const sameSource = key === this.sourceKey && !this.recordingName
    this.sourceKey = key
    return sameSource ? false : this.clear()
  }

  setStatus(status: Status, now = Date.now()): void {
    const was = this.status.state
    this.status = status
    if (status.state === 'connected') {
      this.connectedAt = now
      this.atFirstLine = true
      this.splitter = new LineSplitter()
      this.parser = new LineParser()
    } else if (was === 'connected') {
      this.lostAt = now
      this.rates = []
    }
    this.version++
  }

  receive(chunks: readonly Chunk[]): void {
    for (const { t, text } of chunks) {
      const lines = this.splitter.push(text)
      if (this.atFirstLine && t - this.connectedAt >= MID_LINE_MS) this.atFirstLine = false
      const spread = Math.min(t - this.lastChunkAt, MAX_SPREAD_MS)
      lines.forEach((line, i) => {
        this.addLine(line, t - (spread * (lines.length - 1 - i)) / lines.length)
      })
      if (lines.length) this.rates.push({ t, lines: lines.length })
      this.lastChunkAt = t
    }
    this.version++
  }

  private addLine(line: string, t: number): void {
    const parsed = this.parser.parse(line)
    const partial = this.atFirstLine && parsed.kind === 'data'
    this.atFirstLine = false
    if (line.trim()) this.log(partial ? 'text' : parsed.kind, line, t)
    if (parsed.kind !== 'data' || partial) return
    if (this.lostAt !== null && this.store.length) this.store.appendGap(this.seconds(this.lostAt))
    this.lostAt = null
    this.store.append(this.seconds(t), parsed.fields)
  }

  log(kind: MonitorLine['kind'], text: string, t = Date.now()): void {
    this.monitor.push({ id: this.lineId++, kind, text, t })
    if (this.monitor.length > MONITOR_LINES * 1.5) this.monitor = this.monitor.slice(-MONITOR_LINES)
  }

  private seconds(t: number): number {
    this.startedAt ??= t
    return (t - this.startedAt) / 1000
  }

  /** Lines per second. */
  rate(now = Date.now()): number {
    this.rates = this.rates.filter((r) => now - r.t < RATE_WINDOW_MS)
    return this.rates.reduce((sum, r) => sum + r.lines, 0)
  }

  /** Returns true when there was data, which undoClear() brings back. */
  clear(): boolean {
    const had = this.store.length > 0
    if (had) {
      const { store, recordingName: name, xMode, hasTime } = this
      this.previous = { store, name, xMode, hasTime }
    }
    this.store = new DataStore()
    this.startedAt = null
    this.lostAt = null
    this.recordingName = null
    this.hasTime = true
    this.frozen = null
    this.version++
    return had
  }

  undoClear(): void {
    if (!this.previous) return
    const { store, name, xMode, hasTime } = this.previous
    this.previous = null
    this.store = store
    this.recordingName = name
    this.hasTime = hasTime
    this.xMode = xMode
    this.frozen = null
    // Continue after the restored data instead of overlapping it.
    const end = store.extent('time')?.[1] ?? 0
    this.startedAt = Date.now() - end * 1000
    this.version++
  }

  /** Returns false when the file holds nothing to plot. */
  load(name: string, text: string): boolean {
    const { store, hasTime } = fromText(text)
    if (!store.length) return false
    this.clear()
    this.store = store
    this.recordingName = name
    this.hasTime = hasTime
    this.span = null
    if (!hasTime) this.xMode = 'samples'
    this.version++
    return true
  }

  // --- View ---------------------------------------------------------------

  /** Visible x range, or null without data. */
  range(): [number, number] | null {
    if (this.frozen) return this.frozen
    const extent = this.store.extent(this.xMode)
    if (!extent) return null
    const [first, last] = extent
    if (this.span !== null) return [last - this.span, last]
    return last > first ? [first, last] : [first - 0.5, first + 0.5]
  }

  pause(): void {
    this.frozen ??= this.range()
    this.version++
  }

  goLive(): void {
    this.frozen = null
    this.version++
  }

  setSpan(span: number | null): void {
    this.span = span
    this.goLive()
  }

  setXMode(mode: XMode): void {
    if (mode === this.xMode) return
    this.xMode = mode
    this.span = null
    this.goLive()
  }

  zoomTo(min: number, max: number): void {
    const least = MIN_SPAN[this.xMode]
    const pad = Math.max(0, least - (max - min)) / 2
    this.frozen = [min - pad, max + pad]
    this.version++
  }

  /** Zooms around x. Zooming out past all the data returns to the live view. */
  zoomBy(factor: number, x: number): void {
    const range = this.range()
    const extent = this.store.extent(this.xMode)
    if (!range || !extent) return
    const min = x - (x - range[0]) * factor
    const max = x + (range[1] - x) * factor
    if (factor > 1 && min <= extent[0] && max >= extent[1]) {
      this.setSpan(null)
      return
    }
    this.zoomTo(min, max)
  }

  /** Moves the view by a fraction of its width, staying on the data. */
  panBy(fraction: number): void {
    const range = this.range()
    const extent = this.store.extent(this.xMode)
    if (!range || !extent) return
    const width = range[1] - range[0]
    if (width >= extent[1] - extent[0]) return
    const min = Math.min(Math.max(range[0] + fraction * width, extent[0]), extent[1] - width)
    this.frozen = [min, min + width]
    this.version++
  }

  stats(id: number): Stats {
    const range = this.range()
    return range
      ? this.store.stats(id, range[0], range[1], this.xMode)
      : { last: null, min: null, max: null, mean: null }
  }
}
