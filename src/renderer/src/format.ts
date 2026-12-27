/** Four significant digits or so, without jumping between notations. */
export function formatValue(v: number | null): string {
  if (v === null) return '–'
  const size = Math.abs(v)
  if (size !== 0 && (size >= 1e7 || size < 1e-3)) return v.toExponential(2)
  if (Number.isInteger(v)) return String(v)
  return v.toFixed(size >= 1000 ? 1 : size >= 1 ? 2 : 4)
}

export function formatX(x: number, mode: 'time' | 'samples', width = 1): string {
  if (mode === 'samples') return Number.isInteger(x) ? x.toLocaleString('en') : ''
  const digits = width < 0.1 ? 3 : width < 1 ? 2 : width < 10 ? 1 : 0
  if (Math.abs(x) < 60) return `${x.toFixed(digits)} s`
  const minutes = Math.floor(x / 60)
  return `${minutes}:${(x - minutes * 60).toFixed(digits).padStart(digits ? digits + 3 : 2, '0')}`
}
