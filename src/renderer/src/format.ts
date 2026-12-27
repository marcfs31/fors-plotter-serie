import type { Language } from '../../shared/i18n'

/** Numbers as written in one language. */
export class Formatter {
  private readonly cache = new Map<string, Intl.NumberFormat>()
  private readonly language: Language

  constructor(language: Language) {
    this.language = language
  }

  private fixed(n: number, digits: number, options: Intl.NumberFormatOptions = {}): string {
    const key = `${digits}${JSON.stringify(options)}`
    let f = this.cache.get(key)
    if (!f) {
      f = new Intl.NumberFormat(this.language, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        useGrouping: false,
        ...options
      })
      this.cache.set(key, f)
    }
    return f.format(n)
  }

  count(n: number): string {
    return this.fixed(n, 0, { useGrouping: true })
  }

  /** Four significant digits or so, without jumping between notations. */
  value(v: number | null): string {
    if (v === null) return '–'
    const size = Math.abs(v)
    if (size !== 0 && (size >= 1e7 || size < 1e-3)) return this.scientific(v, 2)
    if (Number.isInteger(v)) return this.fixed(v, 0)
    return this.fixed(v, size >= 1000 ? 1 : size >= 1 ? 2 : 4)
  }

  private scientific(v: number, digits: number): string {
    return this.fixed(v, digits, { notation: 'scientific' }).replace('E', 'e')
  }

  /** `width` is the visible range, which sets the precision. */
  time(x: number, width: number): string {
    const digits = width < 0.1 ? 3 : width < 1 ? 2 : width < 10 ? 1 : 0
    if (Math.abs(x) < 60) return `${this.fixed(x, digits)} s`
    const minutes = Math.floor(x / 60)
    return `${minutes}:${this.fixed(x - minutes * 60, digits, { minimumIntegerDigits: 2 })}`
  }

  /** Same number of decimals on every tick, taken from their spacing. */
  axis(ticks: number[]): string[] {
    if (ticks.length < 2) return ticks.map((t) => this.value(t))
    const step = Math.abs(ticks[1]! - ticks[0]!)
    const top = Math.max(...ticks.map(Math.abs))
    if (top >= 1e6 || step < 1e-4) return ticks.map((t) => (t === 0 ? '0' : this.scientific(t, 1)))
    const decimals = Math.min(4, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)))
    return ticks.map((t) => this.fixed(t, decimals))
  }
}
