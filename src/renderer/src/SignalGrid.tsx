const COLUMNS = 12
const ROWS = 4
/** Rate that lights every column. */
const FULL = 1000

/** The brand's square grid as a data-rate meter: more columns light up as lines arrive faster. */
export function SignalGrid({ rate }: { rate: number }) {
  const lit = rate > 0 ? Math.max(1, Math.round((Math.log10(rate + 1) / Math.log10(FULL + 1)) * COLUMNS)) : 0
  return (
    <svg className="signal-grid" viewBox={`0 0 ${COLUMNS * 6 - 2} ${ROWS * 6 - 2}`} aria-hidden="true">
      {Array.from({ length: COLUMNS * ROWS }, (_, i) => {
        const column = i % COLUMNS
        return (
          <rect
            key={i}
            x={column * 6}
            y={Math.floor(i / COLUMNS) * 6}
            width="4"
            height="4"
            rx="0.5"
            opacity={column < lit ? 1 - (column / COLUMNS) * 0.6 : 0.14}
          />
        )
      })}
    </svg>
  )
}
