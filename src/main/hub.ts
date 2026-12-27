import { type AppError, type Chunk, isSourceConfig, sourceId, type Status } from '../shared/api'
import { findPortUser } from './portUsers'
import { Session } from './session'
import { createOpener } from './sources'

export interface HubEvents {
  onStatus(id: string, status: Status): void
  onData(id: string, chunks: Chunk[]): void
}

/** All open sources, for whichever program hosts the window. */
export class Hub {
  private sessions = new Map<string, Session>()
  private readonly events: HubEvents

  constructor(events: HubEvents) {
    this.events = events
  }

  /** Arguments come from the window, so they are checked. */
  async connect(id: unknown, config: unknown): Promise<void> {
    if (!isSourceConfig(config) || id !== sourceId(config)) throw new Error('Invalid source')
    let session = this.sessions.get(id)
    if (!session) {
      session = new Session(
        createOpener(),
        {
          onStatus: (s) => this.events.onStatus(id, s),
          onData: (c) => this.events.onData(id, c)
        },
        findPortUser
      )
      this.sessions.set(id, session)
    }
    await session.connect(config)
  }

  async disconnect(id: string): Promise<void> {
    const session = this.sessions.get(id)
    this.sessions.delete(id)
    await session?.disconnect()
  }

  async disconnectAll(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.disconnect(id)))
  }

  async release(id: string): Promise<void> {
    await this.sessions.get(id)?.release()
  }

  async resume(id: string): Promise<void> {
    await this.sessions.get(id)?.resume()
  }

  async send(id: string, text: unknown): Promise<AppError | null> {
    return this.sessions.get(id)?.send(String(text)) ?? { code: 'notConnected' }
  }

  /** Hands every serial port to `program` for as long as it needs it. */
  async standAside(program: string): Promise<void> {
    await Promise.all([...this.sessions.values()].map((s) => s.standAside(program)))
  }
}
