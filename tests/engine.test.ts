import { describe, expect, it } from 'vitest'
import { Engine } from '../src/core/engine'
import { toCsv } from '../src/core/recording'

const lines = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `v:${from + i}\r\n`).join('')

function connected(at = 1000) {
  const e = new Engine()
  e.connect({ type: 'demo' })
  e.setStatus('Demo', { state: 'connected' }, at)
  return e
}

describe('Engine', () => {
  it('fits the view to a burst of 500 packets, and again when more arrive', () => {
    const e = connected()
    e.receive('Demo', [{ t: 2000, text: lines(500) }])
    expect(e.store.length).toBe(500)
    expect(e.range()).toEqual([0, 499])
    e.receive('Demo', [{ t: 2100, text: lines(250, 500) }])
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
    for (let i = 0; i < text.length; i += 7) e.receive('Demo', [{ t: 2000 + i, text: text.slice(i, i + 7) }])
    expect(e.store.length).toBe(500)
    expect(e.store.stats(0, 0, 499, 'samples')).toMatchObject({ min: 0, max: 499 })
  })

  it('distrusts a first value cut in half, but keeps a first name line', () => {
    const e = connected()
    e.receive('Demo', [{ t: 1010, text: '37\r\n1024\r\n' }])
    expect(e.store.length).toBe(1)
    const f = connected()
    f.receive('Demo', [{ t: 1010, text: 'temp,hum\r\n1,2\r\n' }])
    expect(f.store.series.map((s) => s.name)).toEqual(['temp', 'hum'])
  })

  it('keeps recording while paused, and zooms out to live', () => {
    const e = connected()
    e.receive('Demo', [{ t: 2000, text: lines(100) }])
    e.pause()
    e.receive('Demo', [{ t: 2100, text: lines(100) }])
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
    e.receive('Demo', [{ t: 2000, text: lines(10) }])
    e.setStatus('Demo', { state: 'reconnecting' }, 3000)
    e.setStatus('Demo', { state: 'connected' }, 9000)
    e.receive('Demo', [{ t: 9500, text: lines(10) }])
    expect(e.store.length).toBe(21)
    expect(e.store.received).toBe(20)
    expect(e.connect({ type: 'demo' }).replaced).toBe(false)
    e.setStatus('Demo', { state: 'idle' }, 10_000)
    expect(e.connect({ type: 'tcp', host: 'x', port: 1 }).replaced).toBe(true)
    expect(e.store.length).toBe(0)
    e.undoClear()
    expect(e.store.length).toBe(21)
  })

  it('records several sources together, with equal names kept apart', () => {
    const e = connected()
    const { id, replaced } = e.connect({ type: 'serial', path: '/dev/cu.b', baudRate: 9600 })
    expect(replaced).toBe(false)
    e.setStatus(id, { state: 'connected' }, 1000)
    e.receive('Demo', [{ t: 2000, text: 'v:1\n' }])
    e.receive(id, [{ t: 2010, text: 'v:100\nv:2' }])
    e.receive('Demo', [{ t: 2020, text: 'v:2\n' }])
    e.receive(id, [{ t: 2030, text: '00\n' }])
    expect(e.store.series.map((s) => [s.source, s.name, e.store.latest(s.id)])).toEqual([
      ['Demo', 'v', 2],
      ['/dev/cu.b', 'v', 200]
    ])
    expect(toCsv(e.store).split('\n')[0]).toBe('time_s,v (Demo),v (b)')

    // Losing one board breaks only its own lines.
    e.setStatus(id, { state: 'reconnecting' }, 2040)
    e.receive('Demo', [{ t: 2050, text: 'v:3\n' }])
    e.setStatus(id, { state: 'connected' }, 3000)
    e.receive(id, [{ t: 4000, text: 'v:300\n' }])
    const [, demo, serial] = e.store.plotData([0, 1], 0, 100, 'samples', 1000)
    expect(demo).not.toContain(null)
    expect(serial!.filter((v) => v === null)).toHaveLength(1)
  })
})
