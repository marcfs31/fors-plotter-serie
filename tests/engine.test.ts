import { describe, expect, it } from 'vitest'
import { Engine } from '../src/core/engine'

const lines = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `v:${from + i}\r\n`).join('')

function connected(at = 1000) {
  const e = new Engine()
  e.prepare({ type: 'demo' })
  e.setStatus({ state: 'connected' }, at)
  return e
}

describe('Engine', () => {
  it('fits the view to a burst of 500 packets, and again when more arrive', () => {
    const e = connected()
    e.receive([{ t: 2000, text: lines(500) }])
    expect(e.store.length).toBe(500)
    expect(e.range()).toEqual([0, 499])
    e.receive([{ t: 2100, text: lines(250, 500) }])
    expect(e.range()).toEqual([0, 749])
    e.setXMode('time')
    const [a, b] = e.range()!
    expect(a).toBe(0)
    expect(b).toBeGreaterThan(0.1)
    e.setXMode('samples')
    e.setSpan(100)
    expect(e.range()).toEqual([649, 749])
  })

  it('counts packets the same however they are cut into chunks', () => {
    const e = connected()
    const text = lines(500)
    for (let i = 0; i < text.length; i += 7) e.receive([{ t: 2000 + i, text: text.slice(i, i + 7) }])
    expect(e.store.length).toBe(500)
    expect(e.store.stats(0, 0, 499, 'samples')).toMatchObject({ min: 0, max: 499 })
  })

  it('distrusts a first value cut in half, but keeps a first name line', () => {
    const e = connected()
    e.receive([{ t: 1010, text: '37\r\n1024\r\n' }])
    expect(e.store.length).toBe(1)
    const f = connected()
    f.receive([{ t: 1010, text: 'temp,hum\r\n1,2\r\n' }])
    expect(f.store.series.map((s) => s.name)).toEqual(['temp', 'hum'])
  })

  it('keeps recording while paused, and zooms out to live', () => {
    const e = connected()
    e.receive([{ t: 2000, text: lines(100) }])
    e.pause()
    e.receive([{ t: 2100, text: lines(100) }])
    expect(e.range()).toEqual([0, 99])
    expect(e.store.length).toBe(200)
    e.zoomTo(50, 60)
    e.panBy(-100)
    expect(e.range()).toEqual([0, 10])
    e.zoomBy(1000, 5)
    expect(e.frozen).toBeNull()
    expect(e.range()).toEqual([0, 199])
  })

  it('continues the same recording after a reconnect, and starts anew for another source', () => {
    const e = connected()
    e.receive([{ t: 2000, text: lines(10) }])
    e.setStatus({ state: 'reconnecting' }, 3000)
    e.setStatus({ state: 'connected' }, 9000)
    e.receive([{ t: 9500, text: lines(10) }])
    expect(e.store.length).toBe(21)
    expect(e.store.received).toBe(20)
    expect(e.prepare({ type: 'demo' })).toBe(false)
    expect(e.prepare({ type: 'tcp', host: 'x', port: 1 })).toBe(true)
    expect(e.store.length).toBe(0)
    e.undoClear()
    expect(e.store.length).toBe(21)
  })
})
