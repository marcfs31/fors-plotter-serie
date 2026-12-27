import type { PortEntry } from '../shared/api'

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

const VENDORS: Record<string, string> = {
  '2341': 'Arduino board',
  '2a03': 'Arduino board',
  '303a': 'Espressif board',
  '239a': 'Adafruit board',
  '2e8a': 'Raspberry Pi Pico',
  '1a86': 'USB serial adapter (CH340)',
  '10c4': 'USB serial adapter (CP210x)',
  '0403': 'USB serial adapter (FTDI)',
  '067b': 'USB serial adapter (Prolific)'
}

export function describePort(port: RawPort): PortEntry {
  const vid = port.vendorId?.toLowerCase().padStart(4, '0')
  const pid = port.productId?.toLowerCase().padStart(4, '0')
  const known = vid ? (PRODUCTS[`${vid}:${pid}`] ?? VENDORS[vid]) : undefined
  return {
    path: devicePath(port.path),
    name: known ?? (vid ? (port.manufacturer ?? null) : null),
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
