import { useEffect, useState } from 'react'

const PREFIX = 'fors-plotter:'

/** useState that survives restarts. Falls back when the stored value has another shape. */
export function useSetting<T>(key: string, fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null')
      return typeof stored === typeof fallback && stored !== null ? (stored as T) : fallback
    } catch {
      return fallback
    }
  })
  useEffect(() => localStorage.setItem(PREFIX + key, JSON.stringify(value)), [key, value])
  return [value, setValue]
}
