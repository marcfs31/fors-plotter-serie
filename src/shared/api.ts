/** Contract between the main process (hardware, files) and the window. */

export type SourceConfig =
  | { type: 'serial'; path: string; baudRate: number }
  | { type: 'tcp'; host: string; port: number }
  | { type: 'demo' }

export interface PortEntry {
  path: string
  /** Board or adapter name, when the USB ID is known. */
  name: string | null
  /** True when it looks like a development board. */
  likely: boolean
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
  | { state: 'error'; message: string }

export interface Chunk {
  /** Milliseconds since the epoch. */
  t: number
  text: string
}

export interface ForsApi {
  listPorts(): Promise<PortEntry[]>
  connect(config: SourceConfig): Promise<void>
  disconnect(): Promise<void>
  release(): Promise<void>
  resume(): Promise<void>
  /** Resolves to an error message, or null when sent. */
  send(text: string): Promise<string | null>
  openRecording(): Promise<{ name: string; text: string } | { error: string } | null>
  /** Resolves to the saved file's name, or null when cancelled. */
  saveFile(name: string, data: string | Uint8Array): Promise<{ name: string } | { error: string } | null>
  onStatus(listener: (status: Status) => void): () => void
  onData(listener: (chunks: Chunk[]) => void): () => void
}

export function isSourceConfig(v: unknown): v is SourceConfig {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  const int = (n: unknown, max: number) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= max
  if (c.type === 'serial') return typeof c.path === 'string' && c.path !== '' && int(c.baudRate, 20_000_000)
  if (c.type === 'tcp') return typeof c.host === 'string' && c.host !== '' && int(c.port, 65_535)
  return c.type === 'demo'
}
