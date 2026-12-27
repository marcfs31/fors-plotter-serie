import { ABSENT, GAP } from './parser'

/** Points at a received signal (`source` + `name`) or at another calculation (`calculation`). */
export type SignalRef = { source: string; name: string } | { calculation: string }

export type Operator = '+' | '-' | '*' | '/'

export type CalculationKind =
  /** Mean of the last `window` samples. */
  | { kind: 'average'; input: SignalRef; window: number }
  /** Middle value of the last `window` samples, which ignores single spikes. */
  | { kind: 'median'; input: SignalRef; window: number }
  /** Change per second. */
  | { kind: 'rate'; input: SignalRef }
  /** input × factor + offset */
  | { kind: 'scale'; input: SignalRef; factor: number; offset: number }
  | { kind: 'combine'; input: SignalRef; operator: Operator; second: SignalRef }

export type Calculation = CalculationKind & { id: string; name: string }

export const MIN_WINDOW = 2
export const MAX_WINDOW = 10_000

export function refKey(ref: SignalRef): string {
  return JSON.stringify('calculation' in ref ? [ref.calculation] : [ref.source, ref.name])
}

export function inputsOf(c: CalculationKind): SignalRef[] {
  return c.kind === 'combine' ? [c.input, c.second] : [c.input]
}

/** The calculation and everything that is built on it. */
export function withDependents(all: readonly Calculation[], id: string): Set<string> {
  const found = new Set([id])
  for (let size = 0; size !== found.size; ) {
    size = found.size
    for (const c of all) {
      if (inputsOf(c).some((r) => 'calculation' in r && found.has(r.calculation))) found.add(c.id)
    }
  }
  return found
}

function isRef(v: unknown): v is SignalRef {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  return typeof r.calculation === 'string' || (typeof r.source === 'string' && typeof r.name === 'string')
}

/** Checks definitions read back from settings. */
export function isCalculation(v: unknown): v is Calculation {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  if (typeof c.id !== 'string' || typeof c.name !== 'string' || !isRef(c.input)) return false
  switch (c.kind) {
    case 'average':
    case 'median':
      return isWindow(c.window)
    case 'rate':
      return true
    case 'scale':
      return Number.isFinite(c.factor) && Number.isFinite(c.offset)
    case 'combine':
      return isRef(c.second) && typeof c.operator === 'string' && ['+', '-', '*', '/'].includes(c.operator)
    default:
      return false
  }
}

export function isWindow(n: unknown): n is number {
  return Number.isInteger(n) && (n as number) >= MIN_WINDOW && (n as number) <= MAX_WINDOW
}

/** Takes the inputs of each row in order and returns the value for that row. */
export type Evaluator = (time: number, a: number, b: number) => number

/** Handles rows without input and breaks, so each calculation only sees real values. */
function onValues(reset: () => void, next: (value: number, time: number) => number): Evaluator {
  return (time, a) => {
    if (a !== a) return ABSENT
    if (a === GAP) {
      reset()
      return GAP
    }
    return finite(next(a, time))
  }
}

function finite(v: number): number {
  return v !== v || Number.isFinite(v) ? v : GAP
}

export function createEvaluator(c: CalculationKind): Evaluator {
  switch (c.kind) {
    case 'average':
      return average(c.window)
    case 'median':
      return median(c.window)
    case 'rate':
      return rate()
    case 'scale':
      return onValues(
        () => {},
        (v) => v * c.factor + c.offset
      )
    case 'combine':
      return combine(c.operator)
  }
}

function average(window: number): Evaluator {
  const recent = new Float64Array(window)
  let count = 0
  let sum = 0
  return onValues(
    () => {
      count = 0
      sum = 0
    },
    (v) => {
      const at = count % window
      if (count >= window) sum -= recent[at]!
      recent[at] = v
      sum += v
      count++
      // Adding up afresh once per round keeps rounding errors from building up.
      if (at === window - 1) sum = recent.reduce((total, x) => total + x, 0)
      return sum / Math.min(count, window)
    }
  )
}

function median(window: number): Evaluator {
  const recent: number[] = []
  let at = 0
  const sorted: number[] = []
  const position = (v: number): number => {
    let lo = 0
    let hi = sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (sorted[mid]! < v) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  return onValues(
    () => {
      recent.length = sorted.length = at = 0
    },
    (v) => {
      if (recent.length === window) sorted.splice(position(recent[at]!), 1)
      recent[at] = v
      at = (at + 1) % window
      sorted.splice(position(v), 0, v)
      const half = sorted.length >> 1
      return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2
    }
  )
}

function rate(): Evaluator {
  let last: { value: number; time: number } | null = null
  return onValues(
    () => {
      last = null
    },
    (value, time) => {
      const before = last
      // Two samples at the same instant have no rate; the next one is compared with the first.
      if (before && time <= before.time) return ABSENT
      last = { value, time }
      return before ? (value - before.value) / (time - before.time) : ABSENT
    }
  )
}

/** Signals from different sources never share a row, so each keeps its latest value. */
function combine(operator: Operator): Evaluator {
  let left = ABSENT
  let right = ABSENT
  return (_time, a, b) => {
    if (a !== a && b !== b) return ABSENT
    if (a === a) left = a
    if (b === b) right = b
    if (left === GAP || right === GAP) {
      const value = a === GAP || b === GAP ? GAP : ABSENT
      if (left === GAP) left = ABSENT
      if (right === GAP) right = ABSENT
      return value
    }
    if (left !== left || right !== right) return ABSENT
    switch (operator) {
      case '+':
        return finite(left + right)
      case '-':
        return finite(left - right)
      case '*':
        return finite(left * right)
      case '/':
        return right === 0 ? GAP : finite(left / right)
    }
  }
}
