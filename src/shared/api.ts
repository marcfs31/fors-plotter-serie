/** Contract between the main process (hardware, files) and the window. */

import type { Language } from './i18n'

export type SourceConfig =
  | { type: 'serial'; path: string; baudRate: number }
  | { type: 'tcp'; host: string; port: number }
  | { type: 'demo' }

/** What went wrong, worded in the person's language by the window. */
export interface AppError {
  code:
    | 'busy'
    | 'permission'
    | 'missing'
    | 'speed'
    | 'open'
    | 'hostNotFound'
    | 'refused'
    | 'noAnswer'
    | 'unreachable'
    | 'unknown'
    | 'notConnected'
    | 'send'
    | 'tooLarge'
    | 'read'
    | 'save'
  /** The port, address or system message to name. */
  detail?: string
}

export type PortName =
  | { kind: 'product'; text: string }
  | { kind: 'board'; text: string }
  | { kind: 'adapter'; text: string }

export interface PortEntry {
  path: string
  /** Known from the USB ID. */
  name: PortName | null
  /** True when it looks like a development board. */
  likely: boolean
  /** Chosen in the IDE around the plotter. */
  selected?: boolean
}

export type Status =
  | { state: 'idle' }
  | { state: 'connecting' }
  | { state: 'connected' }
  /** The board went away; retrying until it returns. */
  | { state: 'reconnecting' }
  /** Another program has the port. Connects by itself when that program is done. */
  | { state: 'waiting'; program: string }
  /** Port handed over by hand, until the person takes it back. */
  | { state: 'released' }
  | { state: 'error'; error: AppError }

export interface Chunk {
  /** Milliseconds since the epoch. */
  t: number
  text: string
}

export interface ForsApi {
  listPorts(): Promise<PortEntry[]>
  /** Opens a source, or reopens it with other settings. `id` is sourceId(config). */
  connect(id: string, config: SourceConfig): Promise<void>
  disconnect(id: string): Promise<void>
  release(id: string): Promise<void>
  resume(id: string): Promise<void>
  /** Resolves to null when sent. */
  send(id: string, text: string): Promise<AppError | null>
  openRecording(): Promise<{ name: string; text: string } | { error: AppError } | null>
  /** Resolves to the saved file's name, or null when cancelled. */
  saveFile(name: string, data: string | Uint8Array): Promise<{ name: string } | { error: AppError } | null>
  /** Language of the menu and file dialogs. */
  setLanguage(language: Language): Promise<void>
  onStatus(listener: (id: string, status: Status) => void): () => void
  onData(listener: (id: string, chunks: Chunk[]) => void): () => void
  /** Where settings are kept, when that is not the page's own storage. */
  settings?: { get(key: string): string | null; set(key: string, value: string): void }
}

/** The same place always has the same id, so it can't be opened twice. */
export function sourceId(config: SourceConfig): string {
  switch (config.type) {
    case 'serial':
      // macOS has two names for each port.
      return config.path.replace(/^\/dev\/tty\./, '/dev/cu.')
    case 'tcp':
      return `${config.host}:${config.port}`
    case 'demo':
      return 'Demo'
  }
}

/** Short name of a source for people. */
export function sourceLabel(id: string): string {
  return id.replace(/^\/dev\/(?:cu\.)?(?=.)/, '')
}

export function isSourceConfig(v: unknown): v is SourceConfig {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  const int = (n: unknown, max: number) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= max
  if (c.type === 'serial') return typeof c.path === 'string' && c.path !== '' && int(c.baudRate, 20_000_000)
  if (c.type === 'tcp') return typeof c.host === 'string' && c.host !== '' && int(c.port, 65_535)
  return c.type === 'demo'
}
