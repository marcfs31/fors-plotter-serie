import type { PortEntry, PortName } from '../shared/api'

export interface RawPort {
  path: string
  manufacturer?: string | undefined
  vendorId?: string | undefined
  productId?: string | undefined
  serialNumber?: string | undefined
}

const PRODUCTS: Record<string, string> = {
  '2341:0001': 'Arduino Uno',
  '2341:0043': 'Arduino Uno',
  '2a03:0043': 'Arduino Uno',
  '2341:0010': 'Arduino Mega 2560',
  '2341:0042': 'Arduino Mega 2560',
  '2341:8036': 'Arduino Leonardo',
  '2341:8037': 'Arduino Micro',
  '2341:0069': 'Arduino Uno R4 Minima',
  '2341:1002': 'Arduino Uno R4 WiFi',
  '2341:0070': 'Arduino Nano ESP32',
  '303a:1001': 'ESP32',
  '16c0:0483': 'Teensy'
}

const VENDORS: Record<string, PortName> = {
  '2341': { kind: 'board', text: 'Arduino' },
  '2a03': { kind: 'board', text: 'Arduino' },
  '303a': { kind: 'board', text: 'Espressif' },
  '239a': { kind: 'board', text: 'Adafruit' },
  '2e8a': { kind: 'product', text: 'Raspberry Pi Pico' },
  '1a86': { kind: 'adapter', text: 'CH340' },
  '10c4': { kind: 'adapter', text: 'CP210x' },
  '0403': { kind: 'adapter', text: 'FTDI' },
  '067b': { kind: 'adapter', text: 'Prolific' }
}

export function describePort(port: RawPort): PortEntry {
  const vid = port.vendorId?.toLowerCase().padStart(4, '0')
  const pid = port.productId?.toLowerCase().padStart(4, '0')
  const product = PRODUCTS[`${vid}:${pid}`] ?? (vid && !VENDORS[vid] ? port.manufacturer : undefined)
  return {
    path: devicePath(port.path),
    name: product ? { kind: 'product', text: product } : ((vid && VENDORS[vid]) || null),
    likely: vid !== undefined
  }
}

/** macOS lists /dev/tty.*, which waits for a carrier signal; /dev/cu.* opens at once. */
export function devicePath(path: string): string {
  return path.replace(/^\/dev\/tty\./, '/dev/cu.')
}

export function describePorts(ports: RawPort[]): PortEntry[] {
  return ports
    .filter((p) => !/debug-console|wlan-debug/i.test(p.path))
    .map(describePort)
    .sort((a, b) => Number(b.likely) - Number(a.likely) || a.path.localeCompare(b.path))
}
