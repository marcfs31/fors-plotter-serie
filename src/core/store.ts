import { type Calculation, createEvaluator, type Evaluator, inputsOf, refKey, type SignalRef } from './calculations'
import { ABSENT, GAP, type Field } from './parser'

export interface SeriesInfo {
  /** Stable for the life of the recording. Colour follows it. */
  id: number
  name: string
  /** Where it was received from; empty for saved recordings and calculations. */
  source: string
  /** Set when the app works the values out itself. */
  calculation?: Calculation
}

interface ActiveCalculation {
  id: number
  inputs: number[]
  evaluate: Evaluator
}

/** Stands in for the values of a removed signal; writes to it are ignored. */
const REMOVED = new Float64Array(0)

/** Identifies a signal across recordings. */
export function seriesRef(s: SeriesInfo): SignalRef {
  return s.calculation ? { calculation: s.calculation.id } : { source: s.source, name: s.name }
}

export const seriesKey = (s: SeriesInfo): string => refKey(seriesRef(s))

export interface Stats {
  last: number | null
  min: number | null
  max: number | null
  mean: number | null
}

export type XMode = 'time' | 'samples'

const INITIAL_CAPACITY = 4096
export const DEFAULT_MAX_ROWS = 1_000_000
export const MAX_SERIES = 64
/** A slow source next to a fast one can be this many rows behind. */
const MAX_LOOK_BACK = 100_000

export type PlotColumn = (number | null | undefined)[]

/** Columnar recording. When full, the oldest tenth is dropped. */
export class DataStore {
  series: SeriesInfo[] = []
  /** Rows dropped from the front, so sample numbers keep counting up. */
  dropped = 0
  /** Labels refused because the recording already has MAX_SERIES signals. */
  refusedSeries = 0
  /** Rows that only break the lines. */
  private gaps = 0
  length = 0

  private capacity = INITIAL_CAPACITY
  private times = new Float64Array(INITIAL_CAPACITY)
  private columns: Float64Array<ArrayBuffer>[] = []
  private readonly byKey = new Map<string, number>()
  private calculations: readonly Calculation[] = []
  private active: ActiveCalculation[] = []
  private readonly maxRows: number

  constructor(maxRows = DEFAULT_MAX_ROWS) {
    this.maxRows = maxRows
  }

  append(time: number, fields: readonly Field[], source = ''): void {
    const row = this.newRow(time)
    const known = this.series.length
    for (const [name, value] of fields) {
      const column = this.columnFor(source, name)
      if (column) column[row] = value
    }
    if (this.series.length > known) this.startCalculations(row)
    this.calculate(row)
  }

  /** Breaks the lines of one source, for example where its board was unplugged. */
  appendGap(time: number, source = ''): void {
    const own = this.series.filter((s) => !s.calculation && s.source === source)
    if (!own.length) return
    this.gaps++
    const row = this.newRow(time)
    for (const s of own) this.columns[s.id]![row] = GAP
    this.calculate(row)
  }

  /**
   * Replaces the calculated signals. Those whose inputs exist are worked out for all the
   * data; the rest start once their inputs arrive.
   */
  setCalculations(calculations: readonly Calculation[]): void {
    const wanted = new Set(calculations)
    for (const s of this.series) {
      if (!s.calculation || wanted.has(s.calculation)) continue
      this.columns[s.id] = REMOVED
      this.byKey.delete(seriesKey(s))
      this.active = this.active.filter((a) => a.id !== s.id)
    }
    this.series = this.series.filter((s) => !s.calculation || wanted.has(s.calculation))
    this.calculations = calculations
    this.startCalculations(this.length)
  }

  /** Starts every calculation whose inputs exist, filling in the rows before `end`. */
  private startCalculations(end: number): void {
    // One calculation can feed the next, in the order they were made.
    for (const calculation of this.calculations) {
      const key = refKey({ calculation: calculation.id })
      if (this.byKey.has(key)) continue
      const inputs = inputsOf(calculation).map((r) => this.byKey.get(refKey(r)))
      if (!inputs.every((i) => i !== undefined)) continue
      const id = this.addSeries(key, { name: calculation.name, source: '', calculation })
      if (id === null) continue
      const active = { id, inputs, evaluate: createEvaluator(calculation) }
      this.active.push(active)
      for (let row = 0; row < end; row++) this.evaluate(active, row)
    }
  }

  private calculate(row: number): void {
    for (const a of this.active) this.evaluate(a, row)
  }

  private evaluate({ id, inputs, evaluate }: ActiveCalculation, row: number): void {
    const [a, b] = inputs
    this.columns[id]![row] = evaluate(
      this.times[row]!,
      this.columns[a!]![row]!,
      b === undefined ? ABSENT : this.columns[b]![row]!
    )
  }

  /** Sources that signals came from. */
  get sources(): Set<string> {
    return new Set(this.series.filter((s) => !s.calculation).map((s) => s.source))
  }

  /** Samples received, including those dropped since. */
  get received(): number {
    return this.length + this.dropped - this.gaps
  }

  private newRow(time: number): number {
    if (this.length === this.capacity) this.makeRoom()
    const row = this.length++
    // Time never runs backwards, which the binary search relies on.
    this.times[row] = row ? Math.max(time, this.times[row - 1]!) : time
    for (const column of this.columns) column[row] = ABSENT
    return row
  }

  private makeRoom(): void {
    if (this.capacity < this.maxRows) {
      this.capacity = Math.min(this.capacity * 2, this.maxRows)
      const grow = (old: Float64Array<ArrayBuffer>): Float64Array<ArrayBuffer> => {
        if (old === REMOVED) return old
        const next = new Float64Array(this.capacity)
        next.set(old)
        return next
      }
      this.times = grow(this.times)
      this.columns = this.columns.map(grow)
      return
    }
    const drop = Math.max(1, Math.floor(this.maxRows / 10))
    this.times.copyWithin(0, drop, this.length)
    for (const column of this.columns) column.copyWithin(0, drop, this.length)
    this.length -= drop
    this.dropped += drop
  }

  private columnFor(source: string, name: string): Float64Array | null {
    const key = refKey({ source, name })
    const id = this.byKey.get(key) ?? this.addSeries(key, { name, source })
    return id === null ? null : this.columns[id]!
  }

  private addSeries(key: string, info: Omit<SeriesInfo, 'id'>): number | null {
    if (this.series.length >= MAX_SERIES) {
      this.refusedSeries++
      return null
    }
    const id = this.columns.length
    this.series = [...this.series, { id, ...info }]
    this.byKey.set(key, id)
    this.columns.push(new Float64Array(this.capacity).fill(ABSENT, 0, this.length))
    return id
  }

  x(row: number, mode: XMode): number {
    return mode === 'time' ? this.times[row]! : row + this.dropped
  }

  value(id: number, row: number): number {
    return this.columns[id]![row]!
  }

  /** First and last x, or null when empty. */
  extent(mode: XMode): [number, number] | null {
    return this.length ? [this.x(0, mode), this.x(this.length - 1, mode)] : null
  }

  /** First row with x >= target (or length). */
  lowerBound(target: number, mode: XMode): number {
    if (mode === 'samples') {
      return Math.min(this.length, Math.max(0, Math.ceil(target - this.dropped)))
    }
    let lo = 0
    let hi = this.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (this.times[mid]! < target) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  /** Rows [from, to) covering the x range, plus one on each side so lines reach the edges. */
  rows(min: number, max: number, mode: XMode): [number, number] {
    const from = Math.max(0, this.lowerBound(min, mode) - 1)
    let to = this.lowerBound(max, mode)
    while (to < this.length && this.x(to, mode) <= max) to++
    return [from, Math.min(this.length, to + 1)]
  }

  /**
   * Columns for uPlot: `null` breaks the line, `undefined` is skipped over.
   * Long ranges keep the lowest and highest value of each bucket, so spikes survive.
   */
  plotData(
    ids: readonly number[],
    min: number,
    max: number,
    mode: XMode,
    maxPoints: number
  ): [number[], ...PlotColumn[]] {
    const [from, to] = this.rows(min, max, mode)
    const count = to - from
    if (count <= maxPoints) {
      const xs = new Array<number>(count)
      for (let i = 0; i < count; i++) xs[i] = this.x(from + i, mode)
      const cols = ids.map((id) => {
        const column = this.columns[id]!
        const out = new Array<number | null | undefined>(count)
        for (let i = 0; i < count; i++) out[i] = toPlot(column[from + i]!)
        return out
      })
      return [xs, ...cols]
    }

    const size = Math.ceil(count / (maxPoints / 2))
    // Buckets sit on fixed sample numbers, so the line doesn't shimmer as it scrolls.
    const first = from - ((from + this.dropped) % size)
    const xs: number[] = []
    const starts: number[] = []
    for (let b = first; b < to; b += size) {
      const lo = Math.max(b, from)
      starts.push(lo)
      xs.push(this.x(lo, mode), this.x(Math.min(lo + (size >> 1), to - 1), mode))
    }
    const cols = ids.map((id) => {
      const column = this.columns[id]!
      const out: PlotColumn = []
      for (let s = 0; s < starts.length; s++) {
        const end = starts[s + 1] ?? to
        let minAt = -1
        let maxAt = -1
        let gap = false
        for (let i = starts[s]!; i < end; i++) {
          const v = column[i]!
          if (v === GAP) gap = true
          else if (v === v) {
            if (minAt < 0 || v < column[minAt]!) minAt = i
            if (maxAt < 0 || v > column[maxAt]!) maxAt = i
          }
        }
        if (minAt < 0) {
          const empty = gap ? null : undefined
          out.push(empty, empty)
        } else {
          out.push(column[Math.min(minAt, maxAt)]!, column[Math.max(minAt, maxAt)]!)
        }
      }
      return out
    })
    return [xs, ...cols]
  }

  stats(id: number, min: number, max: number, mode: XMode): Stats {
    const column = this.columns[id]!
    const from = this.lowerBound(min, mode)
    let lo = Infinity
    let hi = -Infinity
    let sum = 0
    let n = 0
    let last: number | null = null
    for (let i = from; i < this.length && this.x(i, mode) <= max; i++) {
      const v = column[i]!
      if (!Number.isFinite(v)) continue
      if (v < lo) lo = v
      if (v > hi) hi = v
      sum += v
      n++
      last = v
    }
    return n ? { last, min: lo, max: hi, mean: sum / n } : { last: null, min: null, max: null, mean: null }
  }

  /** The value shown on the line at x: the latest one at or before it. */
  valueAt(id: number, x: number, mode: XMode): number | null {
    const column = this.columns[id]!
    let row = this.lowerBound(x, mode)
    if (row >= this.length || this.x(row, mode) > x) row--
    for (const stop = Math.max(0, row - MAX_LOOK_BACK); row >= stop; row--) {
      const v = column[row]!
      if (v === GAP) return null
      if (v === v) return v
    }
    return null
  }

  latest(id: number): number | null {
    return this.length ? this.valueAt(id, Infinity, 'time') : null
  }
}

function toPlot(v: number): number | null | undefined {
  if (v === GAP) return null
  return v === v ? v : undefined
}
