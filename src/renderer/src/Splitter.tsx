interface Props {
  /** What the pane beside it is called. */
  label: string
  axis: 'x' | 'y'
  /** Size of the pane after the splitter, in pixels. */
  size: number
  min: number
  max: number
  onResize(size: number): void
}

/** Drag, or focus and use the arrow keys, to share space between the chart and a pane. */
export function Splitter({ label, axis, size, min, max, onResize }: Props) {
  const set = (value: number): void => onResize(Math.round(Math.min(Math.max(value, min), max)))
  return (
    <div
      className={`splitter ${axis}`}
      role="separator"
      tabIndex={0}
      aria-label={`Resize ${label}`}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={(e) => {
        e.preventDefault()
        const target = e.currentTarget
        const at = axis === 'x' ? 'clientX' : 'clientY'
        const start = e[at]
        const move = (m: PointerEvent): void => set(size + start - m[at])
        const stop = (): void => {
          target.removeEventListener('pointermove', move)
          target.removeEventListener('lostpointercapture', stop)
        }
        target.setPointerCapture(e.pointerId)
        target.addEventListener('pointermove', move)
        target.addEventListener('lostpointercapture', stop)
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: 16, ArrowUp: 16, ArrowRight: -16, ArrowDown: -16 }[e.key]
        if (!step) return
        e.preventDefault()
        set(size + step)
      }}
    />
  )
}
