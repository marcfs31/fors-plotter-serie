/** Messages between the extension and its page. They must survive JSON, so files travel as base64. */

export type Method =
  | 'listPorts'
  | 'connect'
  | 'disconnect'
  | 'release'
  | 'resume'
  | 'send'
  | 'openRecording'
  | 'saveFile'
  | 'saveSetting'

export type FromPage = { call: number; method: Method; args: unknown[] }

export type ToPage =
  | { reply: number; result?: unknown; error?: string }
  | { event: 'status' | 'data'; args: unknown[] }
