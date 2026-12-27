/**
 * Turns board output into data rows.
 *
 * Compatible with the Arduino Serial Plotter protocol
 * (https://github.com/arduino/Arduino/blob/master/build/shared/ArduinoSerialPlotterProtocol.md),
 * plus `label=value`, one JSON object per line, units after a value, and `#` comments.
 */

/** The series is not mentioned in this row. The line is drawn across it. */
export const ABSENT = Number.NaN
/** The series has no valid value here (nan, inf, empty field). The line breaks. */
export const GAP = Number.POSITIVE_INFINITY

export type Field = readonly [name: string, value: number]

export type ParsedLine =
  | { kind: 'data'; raw: string; fields: Field[] }
  /** Sets the names of unlabelled values. */
  | { kind: 'header'; raw: string }
  /** Shown in the monitor, never plotted. */
  | { kind: 'text'; raw: string }

/** A line this long is noise (wrong baud rate or binary data). */
export const MAX_LINE_LENGTH = 4096

const NUMBER = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?'
const INVALID = '[+-]?(?:nan|inf(?:inity)?|ovf)'
const UNIT = '[a-zA-Z%°µμΩ/²³]{0,6}'
const VALUE = new RegExp(`^(?:(${INVALID})|(${NUMBER})${UNIT})$`, 'i')
const LABELLED_VALUE = new RegExp(`\\s*(?:(${INVALID})|(${NUMBER})${UNIT})(?=$|[\\s,;])`, 'iy')

/** Units printed apart from their value, as in `temp: 21.5 C hum: 40 %`. */
const LOOSE_UNIT =
  /^(?:°?[CFK]|%|[mkµu]?[VAWgsmlL]|cm|km|[hkM]?Pa|bar|m?bar|[kM]?Hz|lux|lx|ppm|ppb|dBm?|rpm|deg|°|Ω|ohms?|m\/s²?)\s+(?=\S)/

/** `12:34:56.789 -> ` as added by the Arduino IDE's "show timestamp". */
const IDE_TIMESTAMP = /^\s*\d{1,2}:\d{2}:\d{2}(?:\.\d+)?(?:\s*->\s*|\s+)/

function toNumber(invalid: string | undefined, digits: string | undefined): number {
  if (invalid !== undefined || digits === undefined) return GAP
  const n = Number(digits)
  return Number.isFinite(n) ? n : GAP
}

function parseValue(token: string): number | null {
  if (token === '') return GAP
  const m = VALUE.exec(token)
  return m ? toNumber(m[1], m[2]) : null
}

function parseLabelled(line: string): Field[] {
  const fields = new Map<string, number>()
  let start = 0
  let followsValue = false
  let i = 0
  while (i < line.length) {
    const c = line[i]
    if (c === ',' || c === ';' || c === '\t') {
      start = ++i
      followsValue = false
      continue
    }
    if (c !== ':' && c !== '=') {
      i++
      continue
    }
    let label = line.slice(start, i).trim()
    LABELLED_VALUE.lastIndex = i + 1
    const m = LABELLED_VALUE.exec(line)
    if (m) {
      if (followsValue) label = label.replace(LOOSE_UNIT, '')
      label = label.replace(/^(?:[+-]?[\d.]+\s+)+/, '')
      if (/\D/.test(label)) {
        fields.set(label, toNumber(m[1], m[2]))
        i = start = LABELLED_VALUE.lastIndex
        followsValue = true
        continue
      }
    }
    start = ++i
    followsValue = false
  }
  return [...fields]
}

function parseJson(line: string): Field[] | null {
  let root: unknown
  try {
    root = JSON.parse(line)
  } catch {
    return null
  }
  const fields: Field[] = []
  const visit = (value: unknown, path: string, depth: number): void => {
    if (typeof value === 'number') fields.push([path, value])
    else if (typeof value === 'boolean') fields.push([path, value ? 1 : 0])
    else if (value === null) fields.push([path, GAP])
    else if (typeof value === 'object' && depth < 5) {
      for (const [key, child] of Object.entries(value)) {
        visit(child, path ? `${path}.${key}` : key, depth + 1)
      }
    }
  }
  visit(root, '', 0)
  return fields
}

function splitFields(line: string): string[] {
  const parts = /[,;\t]/.test(line)
    ? line.split(/[,;\t]/).map((p) => p.trim())
    : line.trim().split(/\s+/)
  while (parts.length > 1 && parts.at(-1) === '') parts.pop()
  return parts
}

export class LineParser {
  private names: string[] = []
  /** `explicit` headers use colons, so they can't be mistaken for a message. */
  private pending: { names: string[]; explicit: boolean } | null = null

  parse(raw: string): ParsedLine {
    const line = raw.replace(IDE_TIMESTAMP, '').trim()
    if (line === '' || line.startsWith('#') || line.startsWith('//')) return { kind: 'text', raw }

    if (line.startsWith('{')) {
      const fields = parseJson(line)
      if (fields) return fields.length ? { kind: 'data', raw, fields } : { kind: 'text', raw }
    }

    const labelled = parseLabelled(line)
    if (labelled.length) return { kind: 'data', raw, fields: labelled }

    const parts = splitFields(line)
    const values = this.parseValues(line, parts)
    if (values) return { kind: 'data', raw, fields: this.name(values) }

    // `Label 1:` has a space in the name, so the colons are what separates the names.
    const byColon = line.endsWith(':') && !/[,;\t]/.test(line)
    return this.readHeader(raw, byColon ? (line.match(/[^:]+:/g) ?? []) : parts)
  }

  private parseValues(line: string, parts: string[]): number[] | null {
    const strict = parts.map(parseValue)
    const values = strict.includes(null) ? line.split(/[\s,;]+/).map(parseValue) : strict
    const complete = values.filter((v): v is number => v !== null)
    if (complete.length !== values.length) return null
    // A line of separators only carries nothing.
    return parts.some((p) => p !== '') ? complete : null
  }

  private name(values: number[]): Field[] {
    if (this.pending) {
      if (this.pending.names.length === values.length) this.names = this.pending.names
      this.pending = null
    }
    const names = this.names.length === values.length ? this.names : []
    return values.map((v, i) => [names[i] ?? `Value ${i + 1}`, v])
  }

  private readHeader(raw: string, parts: string[]): ParsedLine {
    const names = parts.map((p) => p.replace(/\s*[:=]$/, '').trim())
    const usable = names.every((n) => n !== '' && parseValue(n) === null)
    const explicit = parts.some((p) => /[:=]$/.test(p))
    const unique = new Set(names).size === names.length
    if (usable && unique && (explicit || names.length > 1)) {
      this.pending = { names, explicit }
      return { kind: 'header', raw }
    }
    // A plain message between names and values means they weren't names after all.
    if (this.pending && !this.pending.explicit) this.pending = null
    return { kind: 'text', raw }
  }
}

/** Joins chunks into lines. */
export class LineSplitter {
  private buffer = ''

  push(chunk: string): string[] {
    const lines = (this.buffer + chunk).split(/\r?\n/)
    this.buffer = lines.pop() ?? ''
    if (this.buffer.length > MAX_LINE_LENGTH) this.buffer = this.buffer.slice(-MAX_LINE_LENGTH)
    return lines.map((l) => l.slice(0, MAX_LINE_LENGTH))
  }

  flush(): string | null {
    const rest = this.buffer
    this.buffer = ''
    return rest || null
  }
}
