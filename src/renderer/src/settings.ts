import { useEffect, useState } from 'react'

const PREFIX = 'fors-plotter:'

const storage = window.fors.settings ?? {
  get: (key: string) => localStorage.getItem(PREFIX + key),
  set: (key: string, value: string) => localStorage.setItem(PREFIX + key, value)
}

/** useState that survives restarts. Falls back when the stored value has another shape. */
export function useSetting<T>(key: string, fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(storage.get(key) ?? 'null')
      return typeof stored === typeof fallback && stored !== null ? (stored as T) : fallback
    } catch {
      return fallback
    }
  })
  useEffect(() => storage.set(key, JSON.stringify(value)), [key, value])
  return [value, setValue]
}
