import { connect as connectTcp } from 'node:net'
import { SerialPort } from 'serialport'
import type { SourceConfig } from '../shared/api'
import { describePorts, devicePath, type RawPort } from './boards'
import { demoLine } from './demo'

export interface SourceHandlers {
  onData(bytes: Buffer): void
  /** The source ended by itself. Not called after close(). */
  onLost(): void
}

export interface OpenSource {
  write(text: string): Promise<void>
  close(): Promise<void>
}

/** Opens a source or rejects. `returning` is true when picking up a source that was open before. */
export type Opener = (config: SourceConfig, handlers: SourceHandlers, returning: boolean) => Promise<OpenSource>

export async function listPorts() {
  return describePorts(await SerialPort.list())
}

const TCP_TIMEOUT_MS = 5000
const DEMO_INTERVAL_MS = 20

export function createOpener(): Opener {
  /** Last board opened, to recognise it when it returns. */
  let board: RawPort | undefined

  async function openSerial(
    path: string,
    baudRate: number,
    h: SourceHandlers,
    returning: boolean
  ): Promise<OpenSource> {
    const ports: RawPort[] = await SerialPort.list().catch(() => [])
    let current = ports.find((p) => devicePath(p.path) === devicePath(path))
    if (!returning) {
      board = current && { ...current, path }
    } else if (board) {
      const { vendorId, productId, serialNumber } = board
      const same = (p: RawPort) => p.vendorId === vendorId && p.productId === productId
      if (current && !same(current)) {
        // Mid-upload, many boards appear as a bootloader with another product ID. Leave it alone.
        throw new Error('The board is in upload mode')
      }
      if (!current && serialNumber) current = ports.find((p) => same(p) && p.serialNumber === serialNumber)
    }
    const port = new SerialPort({
      path: current ? devicePath(current.path) : path,
      baudRate,
      autoOpen: false,
      // Never lock others out: Session steps aside when another program opens the port.
      lock: false
    })
    await new Promise<void>((resolve, reject) => port.open((e) => (e ? reject(e) : resolve())))
    let closing = false
    port.on('data', (b: Buffer) => h.onData(b))
    port.on('error', () => {
      if (!closing && port.isOpen) port.close(() => {})
    })
    port.on('close', () => {
      if (!closing) h.onLost()
    })
    return {
      write: (text) =>
        new Promise((resolve, reject) => port.write(text, (e) => (e ? reject(e) : resolve()))),
      close: () => {
        closing = true
        return new Promise((resolve) => (port.isOpen ? port.close(() => resolve()) : resolve()))
      }
    }
  }

  function openTcp(host: string, portNumber: number, h: SourceHandlers): Promise<OpenSource> {
    return new Promise((resolve, reject) => {
      let state: 'opening' | 'open' | 'closed' = 'opening'
      const socket = connectTcp({ host, port: portNumber })
      socket.setTimeout(TCP_TIMEOUT_MS, () => {
        if (state === 'opening') socket.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
      })
      socket.on('connect', () => {
        state = 'open'
        socket.setTimeout(0)
        socket.setKeepAlive(true, 5000)
        resolve({
          write: (text) =>
            new Promise((done, fail) => socket.write(text, (e) => (e ? fail(e) : done()))),
          close: async () => {
            state = 'closed'
            socket.destroy()
          }
        })
      })
      socket.on('data', (b) => {
        if (state === 'open') h.onData(b)
      })
      socket.on('error', (e) => {
        if (state === 'opening') {
          state = 'closed'
          reject(e)
        }
      })
      socket.on('close', () => {
        if (state !== 'open') return
        state = 'closed'
        h.onLost()
      })
    })
  }

  async function openDemo(h: SourceHandlers): Promise<OpenSource> {
    const started = Date.now()
    h.onData(Buffer.from('# Demo board ready\r\n'))
    const timer = setInterval(() => {
      h.onData(Buffer.from(demoLine((Date.now() - started) / 1000) + '\r\n'))
    }, DEMO_INTERVAL_MS)
    return {
      write: async (text) => h.onData(Buffer.from(`# Received: ${text.trim()}\r\n`)),
      close: async () => clearInterval(timer)
    }
  }

  return (config, handlers, returning) => {
    switch (config.type) {
      case 'serial':
        return openSerial(config.path, config.baudRate, handlers, returning)
      case 'tcp':
        return openTcp(config.host, config.port, handlers)
      case 'demo':
        return openDemo(handlers)
    }
  }
}

/** Says what happened and what to do next. */
export function explain(error: unknown, config: SourceConfig): string {
  const e = error as { message?: string; code?: string }
  const text = `${e.code ?? ''} ${e.message ?? ''}`
  if (config.type === 'serial') {
    if (/busy|cannot lock|access denied/i.test(text)) {
      return 'Another program is using this port. Close the Serial Monitor or Plotter in the Arduino IDE, then connect again.'
    }
    if (/permission denied/i.test(text)) {
      return 'This account can’t open the port. On Linux, add it to the dialout group and sign in again.'
    }
    if (/no such file|file not found|ENOENT|cannot find/i.test(text)) {
      return `${config.path} isn’t connected. Check the USB cable, then refresh the port list.`
    }
    if (/baud|invalid argument/i.test(text)) {
      return `This port doesn’t support ${config.baudRate} baud. Choose another speed.`
    }
    return `The port couldn’t be opened: ${e.message ?? 'unknown error'}`
  }
  if (config.type === 'tcp') {
    const target = `${config.host}:${config.port}`
    if (/ENOTFOUND|EAI_AGAIN/.test(text)) return `No device named ${config.host} was found on the network.`
    if (/ECONNREFUSED/.test(text)) return `${config.host} is on the network, but nothing is listening on port ${config.port}.`
    if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/.test(text)) return `${target} didn’t answer. Check that the board is on the same network.`
    return `${target} couldn’t be reached: ${e.message ?? 'unknown error'}`
  }
  return e.message ?? 'Unknown error'
}
