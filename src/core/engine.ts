import { type Chunk, type SourceConfig, sourceId, type Status } from '../shared/api'
import type { Calculation } from './calculations'
import type { ParsedLine } from './parser'
import { fromText } from './recording'
import { Source } from './source'
import { DataStore, type Stats, type XMode } from './store'

const MONITOR_LINES = 1000
/** Closest zoom, in samples or seconds. */
const MIN_SPAN = { samples: 4, time: 0.001 }

export interface MonitorLine {
  id: number
  kind: ParsedLine['kind'] | 'sent'
  text: string
  source: string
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
  /** Sources in use, in the order they were added. */
  readonly sources = new Map<string, Source>()
  monitor: MonitorLine[] = []
  /** Bumped whenever the picture may have changed. */
  version = 0

  private calculations: readonly Calculation[] = []
  private startedAt: number | null = null
  private lineId = 0
  private previous: Recording | null = null

  /**
   * Adds a source, or updates its settings. Returns true when the earlier recording, from
   * something else, was set aside and can be restored.
   */
  connect(config: SourceConfig): { id: string; replaced: boolean } {
    const id = sourceId(config)
    const continues = !this.recordingName && (this.sources.size > 0 || this.store.sources.has(id))
    const replaced = !continues && this.clear()
    const source = this.sources.get(id)
    if (source) source.config = config
    else this.sources.set(id, new Source(id, config))
    this.version++
    return { id, replaced }
  }

  setStatus(id: string, status: Status, now = Date.now()): void {
    const source = this.sources.get(id)
    if (!source) return
    if (status.state === 'idle') this.sources.delete(id)
    source.setStatus(status, now)
    this.version++
  }

  receive(id: string, chunks: readonly Chunk[]): void {
    const source = this.sources.get(id)
    if (!source) return
    for (const chunk of chunks) {
      for (const { t, text, parsed } of source.read(chunk)) {
        if (text.trim()) this.log(parsed.kind, text, t, id)
        if (parsed.kind !== 'data') continue
        if (source.lostAt !== null) this.store.appendGap(this.seconds(source.lostAt), id)
        source.lostAt = null
        this.store.append(this.seconds(t), parsed.fields, id)
      }
    }
    this.version++
  }

  setCalculations(calculations: readonly Calculation[]): void {
    this.calculations = calculations
    this.store.setCalculations(calculations)
    this.version++
  }

  get connected(): Source[] {
    return [...this.sources.values()].filter((s) => s.status.state === 'connected')
  }

  log(kind: MonitorLine['kind'], text: string, t: number, source: string): void {
    this.monitor.push({ id: this.lineId++, kind, text, t, source })
    if (this.monitor.length > MONITOR_LINES * 1.5) this.monitor = this.monitor.slice(-MONITOR_LINES)
  }

  private seconds(t: number): number {
    this.startedAt ??= t
    return (t - this.startedAt) / 1000
  }

  /** Lines per second from every source. */
  rate(now = Date.now()): number {
    return this.connected.reduce((sum, s) => sum + s.rate(now), 0)
  }

  /** Returns true when there was data, which undoClear() brings back. */
  clear(): boolean {
    const had = this.store.length > 0
    if (had) {
      const { store, recordingName: name, xMode, hasTime } = this
      this.previous = { store, name, xMode, hasTime }
    }
    this.store = new DataStore()
    this.store.setCalculations(this.calculations)
    this.startedAt = null
    for (const source of this.sources.values()) source.lostAt = null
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
    store.setCalculations(this.calculations)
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
    store.setCalculations(this.calculations)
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
