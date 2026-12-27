import type { Chunk, ForsApi, Status } from '../shared/api'
import type { FromPage, Method, ToPage } from './protocol'

declare function acquireVsCodeApi(): { postMessage(message: FromPage): void }

const host = acquireVsCodeApi()
const calls = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
const listeners = { status: new Set<(...args: never[]) => void>(), data: new Set<(...args: never[]) => void>() }
let lastCall = 0

window.addEventListener('message', (e: MessageEvent<ToPage>) => {
  const m = e.data
  if ('event' in m) {
    for (const listener of listeners[m.event]) listener(...(m.args as never[]))
  } else if ('reply' in m) {
    const call = calls.get(m.reply)
    calls.delete(m.reply)
    if (m.error === undefined) call?.resolve(m.result)
    else call?.reject(new Error(m.error))
  }
})

function call<T>(method: Method, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    calls.set(++lastCall, { resolve: resolve as (value: unknown) => void, reject })
    host.postMessage({ call: lastCall, method, args })
  })
}

function subscribe(event: 'status' | 'data', listener: (...args: never[]) => void): () => void {
  listeners[event].add(listener)
  return () => listeners[event].delete(listener)
}

function toBase64(bytes: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('Could not read the image'))
    reader.readAsDataURL(new Blob([bytes as Uint8Array<ArrayBuffer>]))
  })
}

const settings = JSON.parse(document.body.dataset['settings'] ?? '{}') as Record<string, string>

const api: ForsApi = {
  listPorts: () => call('listPorts'),
  connect: (id, config) => call('connect', id, config),
  disconnect: (id) => call('disconnect', id),
  release: (id) => call('release', id),
  resume: (id) => call('resume', id),
  send: (id, text) => call('send', id, text),
  // The IDE's own menus keep the IDE's language.
  setLanguage: async () => {},
  openRecording: () => call('openRecording'),
  saveFile: async (name, data) =>
    typeof data === 'string' ? call('saveFile', name, data) : call('saveFile', name, await toBase64(data), 'base64'),
  onStatus: (listener: (id: string, status: Status) => void) => subscribe('status', listener),
  onData: (listener: (id: string, chunks: Chunk[]) => void) => subscribe('data', listener),
  // The page's own storage does not outlive the IDE.
  settings: {
    get: (key) => settings[key] ?? null,
    set: (key, value) => {
      if (settings[key] === value) return
      settings[key] = value
      void call('saveSetting', key, value)
    }
  }
}

window.fors = api
