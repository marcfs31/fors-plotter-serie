import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chunk, SourceConfig, Status } from '../src/shared/api'
import { describePorts } from '../src/main/boards'
import { parseLsof } from '../src/main/portUsers'
import { Session } from '../src/main/session'
import { explain, type SourceHandlers } from '../src/main/sources'

vi.mock('serialport', () => ({ SerialPort: vi.fn() }))

const config: SourceConfig = { type: 'serial', path: '/dev/x', baudRate: 9600 }

function setup() {
  const states: Status['state'][] = []
  const data: Chunk[] = []
  const opened: SourceHandlers[] = []
  const close = vi.fn(async () => {})
  let fail = false
  let user: string | null = null
  const session = new Session(
    async (_c, h) => {
      if (fail) throw new Error('Error Resource busy, cannot open /dev/x')
      opened.push(h)
      return { write: async () => {}, close }
    },
    { onStatus: (s) => states.push(s.state), onData: (c) => data.push(...c) },
    async () => user
  )
  return { session, states, data, opened, close, setFail: (f: boolean) => (fail = f), setUser: (u: string | null) => (user = u) }
}

describe('Session', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('reconnects when the board returns', async () => {
    const t = setup()
    await t.session.connect(config)
    t.setFail(true)
    t.opened[0]!.onLost()
    await vi.advanceTimersByTimeAsync(3500)
    expect(t.states).toEqual(['connecting', 'connected', 'reconnecting'])
    t.setFail(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(t.states.at(-1)).toBe('connected')
  })

  it('hands the port to an upload it cannot see, and takes it back', async () => {
    const t = setup()
    await t.session.connect(config)
    await t.session.standAside('Arduino IDE')
    expect(t.close).toHaveBeenCalledOnce()
    t.setFail(true)
    await vi.advanceTimersByTimeAsync(9000)
    expect(t.states).toEqual(['connecting', 'connected', 'waiting'])
    t.setFail(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(t.states.at(-1)).toBe('connected')
  })

  it('does not take back a port that was freed by hand', async () => {
    const t = setup()
    await t.session.connect(config)
    await t.session.release()
    await t.session.standAside('Arduino IDE')
    await vi.advanceTimersByTimeAsync(9000)
    expect(t.states.at(-1)).toBe('released')
  })

  it('stops retrying after disconnect', async () => {
    const t = setup()
    await t.session.connect(config)
    t.opened[0]!.onLost()
    await t.session.disconnect()
    await vi.advanceTimersByTimeAsync(5000)
    expect(t.opened).toHaveLength(1)
    expect(t.states.at(-1)).toBe('idle')
  })

  it('frees the port and takes it back', async () => {
    const t = setup()
    await t.session.connect(config)
    await t.session.release()
    expect(t.close).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5000)
    expect(t.states.at(-1)).toBe('released')
    await t.session.resume()
    expect(t.states.at(-1)).toBe('connected')
  })

  it('steps aside while another program uses the port, then returns', async () => {
    const t = setup()
    await t.session.connect(config)
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.states.at(-1)).toBe('connected')
    t.setUser('avrdude')
    await vi.advanceTimersByTimeAsync(800)
    expect(t.close).toHaveBeenCalledOnce()
    expect(t.states.at(-1)).toBe('waiting')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(t.opened).toHaveLength(1)
    t.setUser(null)
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.states.at(-1)).toBe('connected')
    expect(t.opened).toHaveLength(2)
  })

  it('never opens a port that is already in use', async () => {
    const t = setup()
    t.setUser('Arduino IDE')
    await t.session.connect(config)
    expect(t.opened).toHaveLength(0)
    expect(t.states).toEqual(['connecting', 'waiting'])
    await t.session.disconnect()
    t.setUser(null)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(t.opened).toHaveLength(0)
  })

  it('reports a port that is in use, without retrying', async () => {
    const t = setup()
    t.setFail(true)
    await t.session.connect(config)
    expect(t.states).toEqual(['connecting', 'error'])
  })

  it('only keeps the last of two quick connects', async () => {
    const t = setup()
    await Promise.all([t.session.connect(config), t.session.connect(config)])
    expect(t.states.filter((s) => s === 'connected')).toHaveLength(1)
  })

  it('joins characters split between chunks and ignores a closed source', async () => {
    const t = setup()
    await t.session.connect(config)
    const [a, b] = [Buffer.from([0xc2]), Buffer.from([0xb0])]
    t.opened[0]!.onData(a)
    t.opened[0]!.onData(b)
    await t.session.disconnect()
    t.opened[0]!.onData(Buffer.from('late'))
    await vi.advanceTimersByTimeAsync(100)
    expect(t.data.map((c) => c.text).join('')).toBe('°')
  })
})

it('lists boards first, under the macOS call-out name', () => {
  expect(
    describePorts([
      { path: '/dev/tty.Bluetooth-Incoming-Port' },
      { path: '/dev/tty.debug-console' },
      { path: '/dev/tty.usbmodem101', vendorId: '2341', productId: '0043' }
    ])
  ).toEqual([
    { path: '/dev/cu.usbmodem101', name: { kind: 'product', text: 'Arduino Uno' }, likely: true },
    { path: '/dev/cu.Bluetooth-Incoming-Port', name: null, likely: false }
  ])
})

it('explains a busy port', () => {
  expect(explain(new Error('Error: Error Resource temporarily unavailable Cannot lock port'), config)).toEqual({ code: 'busy' })
})

it('reads lsof output, ignoring this app', () => {
  expect(parseLsof('p10\ncFors Plotter\nf12\np22\ncavrdude\nf3\n', 10)).toBe('avrdude')
  expect(parseLsof('p10\ncFors Plotter\nf12\n', 10)).toBeNull()
  expect(parseLsof('', 10)).toBeNull()
})
