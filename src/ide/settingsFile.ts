import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const SAVE_DELAY_MS = 200

/** Settings in a file of our own: Arduino IDE writes what extensions store only once a minute. */
export class SettingsFile {
  readonly values: Record<string, string>
  private timer: NodeJS.Timeout | undefined
  private readonly path: string

  constructor(path: string) {
    this.path = path
    this.values = read(path)
  }

  set(key: string, value: string): void {
    this.values[key] = value
    this.timer ??= setTimeout(() => this.flush(), SAVE_DELAY_MS)
  }

  /** Writes what is still waiting to be saved. */
  flush(): void {
    if (!this.timer) return
    clearTimeout(this.timer)
    this.timer = undefined
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      writeFileSync(this.path, JSON.stringify(this.values))
    } catch (e) {
      console.error('Fors Plotter Serie could not save its settings', e)
    }
  }
}

function read(path: string): Record<string, string> {
  try {
    const stored: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(Object.entries(stored).filter(([, v]) => typeof v === 'string'))
  } catch {
    return {}
  }
}
