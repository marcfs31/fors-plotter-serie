import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ForsApi } from '../shared/api'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.off(channel, handler)
}

const api: ForsApi = {
  listPorts: () => ipcRenderer.invoke('listPorts'),
  connect: (config) => ipcRenderer.invoke('connect', config),
  disconnect: () => ipcRenderer.invoke('disconnect'),
  release: () => ipcRenderer.invoke('release'),
  resume: () => ipcRenderer.invoke('resume'),
  send: (text) => ipcRenderer.invoke('send', text),
  setLanguage: (language) => ipcRenderer.invoke('setLanguage', language),
  openRecording: () => ipcRenderer.invoke('openRecording'),
  saveFile: (name, data) => ipcRenderer.invoke('saveFile', name, data),
  onStatus: (listener) => subscribe('status', listener),
  onData: (listener) => subscribe('data', listener)
}

contextBridge.exposeInMainWorld('fors', api)
