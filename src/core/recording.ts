import { ABSENT, GAP, LineParser, LineSplitter, type Field } from './parser'
import { sourceLabel } from '../shared/api'
import { DataStore } from './store'

export const TIME_COLUMN = 'time_s'

function csvCell(text: string): string {
  // The apostrophe stops spreadsheets from running a label such as =CMD() as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Signal names, told apart by source and number where they repeat. */
export function columnNames(store: DataStore): string[] {
  const several = store.sources.size > 1
  const used = new Set<string>()
  return store.series.map((s) => {
    const base = several && s.source ? `${s.name} (${sourceLabel(s.source)})` : s.name
    let name = base
    for (let n = 2; used.has(name); n++) name = `${base} ${n}`
    used.add(name)
    return name
  })
}

/** One row per sample. Empty = not sent in this row, `nan` = no valid value. */
export function toCsv(store: DataStore, range?: [number, number]): string {
  const [from, to] = range ?? [0, store.length]
  const out = [[TIME_COLUMN, ...columnNames(store).map(csvCell)].join(',')]
  for (let row = from; row < to; row++) {
    const cells = [store.x(row, 'time').toFixed(4)]
    for (const s of store.series) {
      const v = store.value(s.id, row)
      cells.push(v === GAP ? 'nan' : v !== v ? '' : String(v))
    }
    out.push(cells.join(','))
  }
  return out.join('\n') + '\n'
}

function splitCsv(line: string): string[] {
  const cells: string[] = []
  const cell = /(?:"((?:[^"]|"")*)"|([^,]*))(,|$)/y
  for (;;) {
    const m = cell.exec(line)
    if (!m) return cells
    cells.push(m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]!.trim())
    if (m[3] === '') return cells
  }
}

export interface Imported {
  store: DataStore
  /** False for plain logs, which are plotted by sample number. */
  hasTime: boolean
}

/** Reads a CSV saved by this app, or any text the live plotter would understand. */
export function fromText(text: string): Imported {
  const store = new DataStore()
  const body = text.replace(/^\uFEFF/, '')
  const headerEnd = body.search(/\r?\n/)
  const header = splitCsv(headerEnd < 0 ? body : body.slice(0, headerEnd))

  if (header[0] === TIME_COLUMN) {
    const names = header.slice(1).map((n) => n.replace(/^'(?=[=+\-@])/, ''))
    for (const line of body.slice(headerEnd).split(/\r?\n/)) {
      if (!line) continue
      const cells = line.split(',')
      const time = Number(cells[0])
      if (cells[0] === '' || !Number.isFinite(time)) continue
      const fields: Field[] = names.map((name, i) => {
        const cell = cells[i + 1]?.trim() ?? ''
        if (cell === '') return [name, ABSENT]
        const n = Number(cell)
        return [name, Number.isFinite(n) ? n : GAP]
      })
      store.append(time, fields)
    }
    return { store, hasTime: true }
  }

  const parser = new LineParser()
  const splitter = new LineSplitter()
  const lines = splitter.push(body)
  const rest = splitter.flush()
  if (rest) lines.push(rest)
  let row = 0
  for (const line of lines) {
    const parsed = parser.parse(line)
    if (parsed.kind === 'data') store.append(row++, parsed.fields)
  }
  return { store, hasTime: false }
}
