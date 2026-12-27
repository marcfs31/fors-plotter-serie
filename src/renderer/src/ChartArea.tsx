import { useEffect, useRef } from 'react'
import uPlot from 'uplot'
import type { Engine } from '../../core/engine'
import type { SeriesInfo } from '../../core/store'
import { formatValue, formatX } from './format'
import { CHART_INK, seriesStyle, type Theme } from './theme'

export interface ChartHandle {
  toPng(): Promise<Uint8Array | null>
}

interface Props {
  engine: Engine
  series: SeriesInfo[]
  theme: Theme
  split: boolean
  yRange: [number, number] | null
  onCursor(x: number | null): void
  onView(): void
  smooth: boolean
  handleRef: React.RefObject<ChartHandle | null>
}

const MIN_PANEL_HEIGHT = 96
const TITLE_HEIGHT = 28
const MAX_TIP_ROWS = 12
const FONT = '500 12px "JetBrains Mono Variable", monospace'
const WHEEL_ZOOM = 0.0015
/** Leave time for input when a long recording is slow to draw. */
const MAX_DRAW_SHARE = 0.5

export function ChartArea(props: Props) {
  const { engine, series, theme, split, smooth, handleRef } = props
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })
  const [yMin, yMax] = props.yRange ?? [null, null]
  const seriesKey = series.map((s) => s.id).join()

  useEffect(() => {
    const el = host.current
    if (!el || !seriesKey) return
    const ids = seriesKey.split(',').map(Number)
    const panels = split ? ids.map((id) => [id]) : [ids]
    const ink = CHART_INK[theme]
    const syncKey = 'fors'
    const spline = smooth ? uPlot.paths.spline?.() : undefined
    const tip = document.createElement('div')
    tip.className = 'tip-box'
    tip.hidden = true
    let drawing = false

    const names = new Map(latest.current.series.map((s) => [s.id, s.name]))
    const makePanel = (panelIds: number[], last: boolean): { plot: uPlot; ids: number[] } => {
      const wrap = document.createElement('div')
      wrap.className = 'panel'
      if (split) {
        const title = document.createElement('div')
        title.className = 'panel-title'
        const swatch = document.createElement('span')
        swatch.style.background = seriesStyle(panelIds[0]!, theme).color
        title.append(swatch, names.get(panelIds[0]!) ?? '')
        wrap.append(title)
      }
      el.append(wrap)
      const axis: uPlot.Axis = {
        stroke: ink.text,
        font: FONT,
        grid: { stroke: ink.line, width: 1 },
        ticks: { show: false }
      }
      const plot = new uPlot(
        {
          width: 100,
          height: 100,
          legend: { show: false },
          padding: [split ? TITLE_HEIGHT : 12, 16, 0, 0],
          cursor: {
            sync: { key: syncKey },
            drag: { x: true, y: false, setScale: false },
            points: { size: 9 },
            bind: { dblclick: () => () => null }
          },
          scales: {
            x: { time: false, range: () => engine.range() ?? [0, 1] },
            y: {
              range:
                yMin !== null && yMax !== null && !split
                  ? [yMin, yMax]
                  : (_u, min, max) => autoRange(min, max)
            }
          },
          axes: [
            {
              ...axis,
              space: 90,
              size: last ? 34 : 8,
              values: (_u, ticks) => {
                if (!last) return ticks.map(() => '')
                const r = engine.range()
                return ticks.map((t) => formatX(t, engine.xMode, r ? r[1] - r[0] : 1))
              }
            },
            {
              ...axis,
              space: 32,
              size: 68,
              values: (_u, ticks) => axisLabels(ticks)
            }
          ],
          series: [
            {},
            ...panelIds.map((id): uPlot.Series => {
              const { color, dash } = seriesStyle(id, theme)
              return { stroke: color, width: 2, dash, ...(spline && { paths: spline }), points: { size: 6, fill: color } }
            })
          ],
          hooks: {
            setSelect: [
              (u) => {
                // Synced panels repeat the selection; only the one under the pointer acts.
                if (drawing || u.select.width < 4 || !u.over.matches(':hover')) return
                const from = u.posToVal(u.select.left, 'x')
                const to = u.posToVal(u.select.left + u.select.width, 'x')
                for (const p of built) p.plot.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
                engine.zoomTo(from, to)
                latest.current.onView()
              }
            ],
            setCursor: [
              (u) => {
                if (drawing || !u.over.matches(':hover')) return
                const left = u.cursor.left ?? -1
                const at = left < 0 ? null : u.posToVal(left, 'x')
                const x = at !== null && engine.xMode === 'samples' ? Math.round(at) : at
                latest.current.onCursor(x)
                showTip(u, x)
              }
            ]
          }
        },
        [[]],
        wrap
      )
      plot.over.addEventListener('mouseleave', () => {
        latest.current.onCursor(null)
        tip.hidden = true
      })
      plot.over.addEventListener('dblclick', () => {
        engine.goLive()
        latest.current.onView()
      })
      plot.over.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault()
          if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            engine.panBy((e.deltaX || e.deltaY) / plot.over.clientWidth)
          } else {
            engine.zoomBy(Math.exp(e.deltaY * WHEEL_ZOOM), plot.posToVal(e.offsetX, 'x'))
          }
          latest.current.onView()
        },
        { passive: false }
      )
      return { plot, ids: panelIds }
    }

    const showTip = (u: uPlot, x: number | null): void => {
      tip.hidden = x === null
      if (x === null) return
      const title = document.createElement('strong')
      title.textContent =
        engine.xMode === 'samples' ? `Sample ${x.toLocaleString('en')}` : formatX(x, 'time', 0.05)
      const rows = ids.slice(0, MAX_TIP_ROWS).map((id) => {
        const row = document.createElement('div')
        const swatch = document.createElement('span')
        swatch.style.background = seriesStyle(id, theme).color
        const value = document.createElement('b')
        value.textContent = formatValue(engine.store.valueAt(id, x, engine.xMode))
        row.append(swatch, names.get(id) ?? '', value)
        return row
      })
      tip.replaceChildren(title, ...rows)
      const box = el.getBoundingClientRect()
      const over = u.over.getBoundingClientRect()
      const px = over.left - box.left + (u.cursor.left ?? 0)
      const py = over.top - box.top + (u.cursor.top ?? 0) + el.scrollTop
      const flip = px + tip.offsetWidth + 24 > el.clientWidth
      const top = Math.min(py + 12, el.scrollTop + el.clientHeight - tip.offsetHeight - 8)
      tip.style.transform = `translate(${flip ? px - tip.offsetWidth - 12 : px + 12}px, ${Math.max(top, 0)}px)`
    }

    const built: { plot: uPlot; ids: number[] }[] = []
    panels.forEach((ids, i) => built.push(makePanel(ids, i === panels.length - 1)))
    el.append(tip)

    let drawn = -1
    let frame = 0
    let restUntil = 0

    const resize = (): void => {
      const width = el.clientWidth
      const height = Math.max(MIN_PANEL_HEIGHT, Math.floor(el.clientHeight / built.length))
      for (const { plot } of built) plot.setSize({ width, height })
      drawn = -1
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    const draw = (now: number): void => {
      frame = requestAnimationFrame(draw)
      if (drawn === engine.version || now < restUntil) return
      drawn = engine.version
      const range = engine.range()
      const started = performance.now()
      drawing = true
      for (const { plot, ids } of built) {
        const data = range
          ? engine.store.plotData(ids, range[0], range[1], engine.xMode, plot.over.clientWidth * 2)
          : [[], ...ids.map(() => [])]
        plot.setData(data as uPlot.AlignedData)
      }
      drawing = false
      const cost = performance.now() - started
      restUntil = cost > 8 ? now + cost / MAX_DRAW_SHARE : 0
    }
    frame = requestAnimationFrame(draw)

    handleRef.current = {
      toPng: () => renderPng(built, latest.current, theme)
    }

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      for (const { plot } of built) plot.destroy()
      el.replaceChildren()
      handleRef.current = null
      latest.current.onCursor(null)
    }
  }, [engine, seriesKey, split, theme, yMin, yMax, smooth, handleRef])

  return <div className="chart" ref={host} data-testid="chart" />
}

function autoRange(min: number | null, max: number | null): [number, number] {
  if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  const pad = max > min ? (max - min) * 0.08 : Math.abs(max) * 0.1 || 1
  return [min - pad, max + pad]
}

/** Same number of decimals on every tick, taken from their spacing. */
function axisLabels(ticks: number[]): string[] {
  if (ticks.length < 2) return ticks.map((t) => formatValue(t))
  const step = Math.abs(ticks[1]! - ticks[0]!)
  const top = Math.max(...ticks.map(Math.abs))
  if (top >= 1e6 || step < 1e-4) return ticks.map((t) => (t === 0 ? '0' : t.toExponential(1)))
  const decimals = Math.min(4, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)))
  return ticks.map((t) => t.toFixed(decimals))
}

/** The chart as seen, with the signal names, which are otherwise in the side panel. */
async function renderPng(
  built: { plot: uPlot }[],
  { series }: Props,
  theme: Theme
): Promise<Uint8Array | null> {
  const ink = CHART_INK[theme]
  const scale = devicePixelRatio
  const canvases = built.map((b) => b.plot.ctx.canvas)
  const width = Math.max(...canvases.map((c) => c.width))
  const out = document.createElement('canvas')
  const ctx = out.getContext('2d')
  if (!ctx) return null

  const font = `500 ${13 * scale}px "Archivo Variable", sans-serif`
  const pad = 16 * scale
  const rowHeight = 24 * scale
  ctx.font = font
  const keys: { x: number; row: number; s: SeriesInfo }[] = []
  let x = pad
  let row = 0
  for (const s of series) {
    const w = ctx.measureText(s.name).width + 44 * scale
    if (x + w > width - pad && x > pad) {
      x = pad
      row++
    }
    keys.push({ x, row, s })
    x += w
  }
  const legend = pad + (row + 1) * rowHeight
  out.width = width
  out.height = legend + canvases.reduce((sum, c) => sum + c.height, 0)

  ctx.fillStyle = ink.surface
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.font = font
  ctx.textBaseline = 'middle'
  for (const k of keys) {
    const { color, dash } = seriesStyle(k.s.id, theme)
    const y = pad / 2 + (k.row + 0.5) * rowHeight
    ctx.strokeStyle = color
    ctx.lineWidth = 3 * scale
    ctx.setLineDash(dash.map((d) => (d * scale) / 2))
    ctx.beginPath()
    ctx.moveTo(k.x, y)
    ctx.lineTo(k.x + 20 * scale, y)
    ctx.stroke()
    ctx.fillStyle = ink.ink
    ctx.fillText(k.s.name, k.x + 28 * scale, y)
  }
  let top = legend
  for (const c of canvases) {
    ctx.drawImage(c, 0, top)
    top += c.height
  }
  const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'))
  return blob && new Uint8Array(await blob.arrayBuffer())
}
