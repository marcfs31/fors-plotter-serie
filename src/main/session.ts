import { StringDecoder } from 'node:string_decoder'
import type { AppError, Chunk, SourceConfig, Status } from '../shared/api'
import { explain, type Opener, type OpenSource } from './sources'

export interface SessionEvents {
  onStatus(status: Status): void
  onData(chunks: Chunk[]): void
}

const RETRY_MS = 1000
/** How often to look for another program on the port. */
const WATCH_MS = 750
/** Checks in a row that must find the port free. Uploads close and reopen it. */
const FREE_CHECKS = 3
/** Time for an upload to open the port, when it can't be seen doing so. */
const UPLOAD_START_MS = 5000
/** Chunks are sent to the window at most once per frame. */
const FLUSH_MS = 16

/** Finds another program using a serial port. */
export type PortUserFinder = (path: string) => Promise<string | null>

/** Owns the one open source and its lifecycle. */
export class Session {
  private config: SourceConfig | null = null
  private source: OpenSource | null = null
  /** Bumped by every user action, so late results of older ones are ignored. */
  private turn = 0
  private retry: NodeJS.Timeout | undefined
  private flushTimer: NodeJS.Timeout | undefined
  private chunks: Chunk[] = []
  private decoder = new StringDecoder('utf8')
  private readonly open: Opener
  private readonly events: SessionEvents
  private readonly findUser: PortUserFinder

  constructor(open: Opener, events: SessionEvents, findUser: PortUserFinder) {
    this.open = open
    this.events = events
    this.findUser = findUser
  }

  async connect(config: SourceConfig): Promise<void> {
    const turn = await this.stop()
    if (turn !== this.turn) return
    this.config = config
    this.events.onStatus({ state: 'connecting' })
    try {
      const program = await this.otherUser(config)
      if (turn !== this.turn) return
      if (program) this.waitForPort(config, turn, program, false)
      else await this.start(config, turn, false)
    } catch (e) {
      if (turn === this.turn) this.events.onStatus({ state: 'error', error: explain(e, config) })
    }
  }

  async disconnect(): Promise<void> {
    const turn = await this.stop()
    this.config = null
    if (turn === this.turn) this.events.onStatus({ state: 'idle' })
  }

  /** Closes the port but remembers it. */
  async release(): Promise<void> {
    if (!this.config) return
    const turn = await this.stop()
    if (turn === this.turn) this.events.onStatus({ state: 'released' })
  }

  async resume(): Promise<void> {
    if (this.config) await this.connect(this.config)
  }

  /**
   * Hands the port to `program` and takes it back once that is possible. For systems
   * where a port has one user at a time, so nobody can see who has it.
   */
  async standAside(program: string): Promise<void> {
    const config = this.config
    if (!this.source || config?.type !== 'serial') return
    const turn = await this.stop()
    if (turn !== this.turn) return
    this.events.onStatus({ state: 'waiting', program })
    const attempt = (ms: number): void =>
      this.later(ms, async () => {
        try {
          await this.start(config, turn, true)
        } catch {
          if (turn === this.turn) attempt(RETRY_MS)
        }
      })
    attempt(UPLOAD_START_MS)
  }

  async send(text: string): Promise<AppError | null> {
    if (!this.source) return { code: 'notConnected' }
    try {
      await this.source.write(text)
      return null
    } catch (e) {
      return { code: 'send', detail: (e as Error).message }
    }
  }

  private async stop(): Promise<number> {
    const turn = ++this.turn
    clearTimeout(this.retry)
    const source = this.source
    this.source = null
    await source?.close()
    this.flush()
    return turn
  }

  private async start(config: SourceConfig, turn: number, returning: boolean): Promise<void> {
    this.decoder = new StringDecoder('utf8')
    let lost = false
    const source = await this.open(config, {
      onData: (bytes) => {
        if (turn === this.turn) this.receive(bytes)
      },
      onLost: () => {
        lost = true
        if (turn !== this.turn || !this.source) return
        this.source = null
        this.flush()
        this.reconnect(config, turn)
      }
    }, returning)
    if (turn !== this.turn) {
      await source.close()
      return
    }
    if (lost) {
      this.reconnect(config, turn)
      return
    }
    this.source = source
    this.events.onStatus({ state: 'connected' })
    if (config.type === 'serial') this.watch(config, turn, source)
  }

  private otherUser(config: SourceConfig): Promise<string | null> {
    return config.type === 'serial' ? this.findUser(config.path) : Promise.resolve(null)
  }

  /** Steps aside as soon as another program, such as an uploader, opens the port. */
  private watch(config: SourceConfig, turn: number, source: OpenSource): void {
    this.later(WATCH_MS, async () => {
      const program = await this.otherUser(config)
      if (turn !== this.turn || this.source !== source) return
      if (!program) {
        this.watch(config, turn, source)
        return
      }
      this.source = null
      await source.close()
      this.flush()
      if (turn === this.turn) this.waitForPort(config, turn, program, true)
    })
  }

  private waitForPort(config: SourceConfig, turn: number, program: string, returning: boolean): void {
    this.events.onStatus({ state: 'waiting', program })
    let free = 0
    const check = (): void =>
      this.later(WATCH_MS, async () => {
        free = (await this.otherUser(config)) ? 0 : free + 1
        if (turn !== this.turn) return
        if (free < FREE_CHECKS) {
          check()
          return
        }
        try {
          await this.start(config, turn, returning)
        } catch {
          // An upload can end with the board restarting, so keep trying.
          if (turn === this.turn) this.reconnect(config, turn, returning)
        }
      })
    check()
  }

  private reconnect(config: SourceConfig, turn: number, returning = true): void {
    this.events.onStatus({ state: 'reconnecting' })
    const attempt = (): void =>
      this.later(RETRY_MS, async () => {
        const program = await this.otherUser(config)
        if (turn !== this.turn) return
        if (program) {
          this.waitForPort(config, turn, program, returning)
          return
        }
        try {
          await this.start(config, turn, returning)
        } catch {
          if (turn === this.turn) attempt()
        }
      })
    attempt()
  }

  private later(ms: number, task: () => Promise<void>): void {
    clearTimeout(this.retry)
    this.retry = setTimeout(() => void task(), ms)
  }

  private receive(bytes: Buffer): void {
    const text = this.decoder.write(bytes)
    if (!text) return
    this.chunks.push({ t: Date.now(), text })
    this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS)
  }

  private flush(): void {
    clearTimeout(this.flushTimer)
    this.flushTimer = undefined
    if (!this.chunks.length) return
    const chunks = this.chunks
    this.chunks = []
    this.events.onData(chunks)
  }
}
