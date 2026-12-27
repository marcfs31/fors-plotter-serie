import { describe, expect, it } from 'vitest'
import {
  type Calculation,
  type CalculationKind,
  createEvaluator,
  isCalculation,
  withDependents
} from '../src/core/calculations'
import { ABSENT, GAP } from '../src/core/parser'
import { DataStore } from '../src/core/store'

const input = { source: '', name: 'a' }
const second = { source: '', name: 'b' }
const run = (c: CalculationKind, rows: number[][]) => {
  const e = createEvaluator(c)
  return rows.map(([a, b], t) => e(t / 2, a!, b ?? ABSENT))
}
const one = (values: number[]) => values.map((v) => [v])

describe('calculations', () => {
  it('averages over the window, restarting after a break', () => {
    expect(run({ kind: 'average', input, window: 3 }, one([3, 6, 9, 12, ABSENT, 15, GAP, 100]))).toEqual([
      3, 4.5, 6, 9, ABSENT, 12, GAP, 100
    ])
  })

  it('matches a plain average over a long run', () => {
    const values = Array.from({ length: 5000 }, (_, i) => Math.sin(i) * 1e6 + 0.1)
    const out = run({ kind: 'average', input, window: 7 }, one(values))
    const expected = values.slice(-7).reduce((a, b) => a + b) / 7
    expect(out.at(-1)).toBeCloseTo(expected, 6)
  })

  it('takes the median, ignoring a spike', () => {
    expect(run({ kind: 'median', input, window: 3 }, one([1, 1, 999, 1, 2, 2]))).toEqual([1, 1, 1, 1, 2, 2])
  })

  it('works out change per second and scales', () => {
    expect(run({ kind: 'rate', input }, one([1, 2, 2, 0]))).toEqual([ABSENT, 2, 0, -4])
    expect(run({ kind: 'scale', input, factor: 2, offset: -1 }, one([1, GAP, 3]))).toEqual([1, GAP, 5])
  })

  it('combines signals that arrive in different rows', () => {
    const c: CalculationKind = { kind: 'combine', input, operator: '/', second }
    expect(
      run(c, [
        [6, ABSENT],
        [ABSENT, 2],
        [8, 4],
        [ABSENT, 0],
        [ABSENT, GAP],
        [9, ABSENT],
        [ABSENT, 3]
      ])
    ).toEqual([ABSENT, 3, 2, GAP, GAP, ABSENT, 3])
  })
})

describe('in a recording', () => {
  const avg: Calculation = { id: '1', name: 'avg', kind: 'average', input, window: 2 }
  const twice: Calculation = { id: '2', name: 'twice', kind: 'scale', input: { calculation: '1' }, factor: 2, offset: 0 }

  it('gives the same result before, during and after the data', () => {
    const results = [0, 5000, 10_000].map((at) => {
      const s = new DataStore(6000)
      for (let i = 0; i <= 10_000; i++) {
        if (i === at) s.setCalculations([avg, twice])
        if (i < 10_000) s.append(i, [['a', i]])
      }
      const id = s.series.find((x) => x.name === 'twice')!.id
      return [s.latest(id), s.valueAt(id, 9000, 'time')]
    })
    expect(results).toEqual([[19_997, 17_999], [19_997, 17_999], [19_997, 17_999]])
  })

  it('removes a calculation and keeps the others going', () => {
    const s = new DataStore()
    s.setCalculations([avg, twice])
    s.append(0, [['a', 1]])
    s.setCalculations([avg])
    for (let i = 1; i < 9000; i++) s.append(i, [['a', 1]])
    expect(s.series.map((x) => x.name)).toEqual(['a', 'avg'])
    s.setCalculations([avg, twice])
    expect(s.latest(s.series.at(-1)!.id)).toBe(2)
    expect([...withDependents([avg, twice], '1')]).toEqual(['1', '2'])
  })

  it('refuses damaged settings', () => {
    expect(isCalculation(avg)).toBe(true)
    expect(isCalculation({ ...avg, window: 0 })).toBe(false)
    expect(isCalculation({ ...twice, factor: null })).toBe(false)
    expect(isCalculation(null)).toBe(false)
  })
})
