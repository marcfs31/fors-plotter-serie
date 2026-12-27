import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ForsApi } from '../shared/api'

function subscribe<T extends unknown[]>(channel: string, listener: (...payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, ...payload: unknown[]): void => listener(...(payload as T))
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.off(channel, handler)
}

const api: ForsApi = {
  listPorts: () => ipcRenderer.invoke('listPorts'),
  connect: (id, config) => ipcRenderer.invoke('connect', id, config),
  disconnect: (id) => ipcRenderer.invoke('disconnect', id),
  release: (id) => ipcRenderer.invoke('release', id),
  resume: (id) => ipcRenderer.invoke('resume', id),
  send: (id, text) => ipcRenderer.invoke('send', id, text),
  setLanguage: (language) => ipcRenderer.invoke('setLanguage', language),
  openRecording: () => ipcRenderer.invoke('openRecording'),
  saveFile: (name, data) => ipcRenderer.invoke('saveFile', name, data),
  onStatus: (listener) => subscribe('status', listener),
  onData: (listener) => subscribe('data', listener)
}

contextBridge.exposeInMainWorld('fors', api)
