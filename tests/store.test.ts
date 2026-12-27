import { describe, expect, it } from 'vitest'
import { GAP } from '../src/core/parser'
import { fromText, toCsv } from '../src/core/recording'
import { DataStore, MAX_SERIES } from '../src/core/store'

describe('DataStore', () => {
  it('tells apart a missing label and an invalid value', () => {
    const s = new DataStore()
    s.append(0, [['a', 1]])
    s.append(1, [['b', 2]])
    s.append(2, [['a', GAP], ['b', 3]])
    expect(s.plotData([0, 1], 0, 2, 'time', 100)).toEqual([
      [0, 1, 2],
      [1, undefined, null],
      [undefined, 2, 3]
    ])
  })

  it('drops the oldest rows when full and keeps counting', () => {
    const s = new DataStore(5000)
    for (let i = 0; i < 12_345; i++) s.append(i, [['a', i]])
    expect(s.length).toBeLessThanOrEqual(5000)
    expect(s.length + s.dropped).toBe(12_345)
    expect(s.extent('samples')![1]).toBe(12_344)
    expect(s.latest(0)).toBe(12_344)
    expect(s.valueAt(0, 12_000, 'samples')).toBe(12_000)
  })

  it('keeps spikes when thinning', () => {
    const s = new DataStore()
    for (let i = 0; i < 100_000; i++) s.append(i, [['a', i === 54_321 ? 999 : i === 70_001 ? -999 : 0]])
    const [xs, ys] = s.plotData([0], 0, 1e5, 'time', 1000)
    expect(xs.length).toBeLessThanOrEqual(1010)
    expect(ys!.length).toBe(xs.length)
    expect(ys).toContain(999)
    expect(ys).toContain(-999)
    expect(xs.every((x, i) => !i || x >= xs[i - 1]!)).toBe(true)
  })

  it('computes statistics over a range only', () => {
    const s = new DataStore()
    for (let i = 0; i < 10; i++) s.append(i, [['a', i]])
    s.appendGap(10)
    expect(s.stats(0, 2, 4, 'time')).toEqual({ last: 4, min: 2, max: 4, mean: 3 })
    expect(s.stats(0, 20, 30, 'time').min).toBeNull()
    expect(s.latest(0)).toBeNull()
  })

  it('limits the number of series', () => {
    const s = new DataStore()
    for (let i = 0; i < 100; i++) s.append(i, [[`s${i}`, i]])
    expect(s.series).toHaveLength(MAX_SERIES)
    expect(s.refusedSeries).toBe(100 - MAX_SERIES)
  })
})

describe('recordings', () => {
  it('round-trips through CSV', () => {
    const s = new DataStore()
    s.append(0.5, [['a "x", y', 1.25]])
    s.append(1, [['=b', -3]])
    s.appendGap(2)
    const { store, hasTime } = fromText(toCsv(s))
    expect(hasTime).toBe(true)
    expect(store.series.map((x) => x.name)).toEqual(['a "x", y', '=b'])
    expect(toCsv(store)).toBe(toCsv(s))
  })
  it('reads a plain serial log', () => {
    const { store, hasTime } = fromText('Booting\r\ntemp:1\r\ntemp:2')
    expect(hasTime).toBe(false)
    expect(store.length).toBe(2)
    expect(store.latest(0)).toBe(2)
  })
})
