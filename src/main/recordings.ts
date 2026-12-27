import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import type { AppError } from '../shared/api'

const MAX_RECORDING_BYTES = 200 * 1024 * 1024
export const RECORDING_EXTENSIONS = ['csv', 'txt', 'log']

export async function readRecording(path: string): Promise<{ name: string; text: string } | { error: AppError }> {
  try {
    if ((await stat(path)).size > MAX_RECORDING_BYTES) return { error: { code: 'tooLarge' } }
    return { name: basename(path), text: await readFile(path, 'utf8') }
  } catch (e) {
    return { error: { code: 'read', detail: (e as Error).message } }
  }
}

export async function writeExport(
  path: string,
  data: string | Uint8Array
): Promise<{ name: string } | { error: AppError }> {
  try {
    await writeFile(path, data)
    return { name: basename(path) }
  } catch (e) {
    return { error: { code: 'save', detail: (e as Error).message } }
  }
}
