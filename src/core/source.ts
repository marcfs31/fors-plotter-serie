import type { Chunk, SourceConfig, Status } from '../shared/api'
import { LineParser, LineSplitter, type ParsedLine } from './parser'

/** Bytes this soon after connecting may start in the middle of a line. */
const MID_LINE_MS = 100
/** Lines that arrive together are spread over at most this long. */
const MAX_SPREAD_MS = 50
const RATE_WINDOW_MS = 1000
const QUIET_MS = 3000

export interface ReadLine {
  t: number
  text: string
  parsed: ParsedLine
}

/** One board, address or demo, and how far its text has been read. */
export class Source {
  readonly id: string
  config: SourceConfig
  status: Status = { state: 'connecting' }
  /** When the connection ended; the break is drawn once data continues. */
  lostAt: number | null = null

  private splitter = new LineSplitter()
  private parser = new LineParser()
  private lastChunkAt = 0
  private connectedAt = 0
  private atFirstLine = false
  private rates: { t: number; lines: number }[] = []

  constructor(id: string, config: SourceConfig) {
    this.id = id
    this.config = config
  }

  setStatus(status: Status, now: number): void {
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
  }

  read({ t, text }: Chunk): ReadLine[] {
    const lines = this.splitter.push(text)
    if (this.atFirstLine && t - this.connectedAt >= MID_LINE_MS) this.atFirstLine = false
    const spread = Math.min(t - this.lastChunkAt, MAX_SPREAD_MS)
    this.lastChunkAt = t
    if (lines.length) this.rates.push({ t, lines: lines.length })
    return lines.map((line, i) => ({
      t: t - (spread * (lines.length - 1 - i)) / lines.length,
      text: line,
      parsed: this.parse(line)
    }))
  }

  private parse(line: string): ParsedLine {
    const parsed = this.parser.parse(line)
    const partial = this.atFirstLine && parsed.kind === 'data'
    this.atFirstLine = false
    return partial ? { kind: 'text', raw: line } : parsed
  }

  /** Connected for a while, so numbers should have arrived by now. */
  isQuiet(now = Date.now()): boolean {
    return now - this.connectedAt > QUIET_MS
  }

  /** Lines per second. */
  rate(now = Date.now()): number {
    this.rates = this.rates.filter((r) => now - r.t < RATE_WINDOW_MS)
    return this.rates.reduce((sum, r) => sum + r.lines, 0)
  }
}
