import { Plug, Plus, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Messages } from '../../shared/i18n'
import { type PortEntry, type PortName, type SourceConfig, sourceId, sourceLabel } from '../../shared/api'
import { useTexts } from './i18n'
import { useSetting } from './settings'

export const BAUD_RATES = [
  300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000,
  2000000
]
const OTHER = 'other'

interface Props {
  type: SourceConfig['type']
  onType(type: SourceConfig['type']): void
  /** Ids of the sources already open. */
  open: ReadonlySet<string>
  onConnect(config: SourceConfig): void
  onOpenFile(): void
}

export function SourceBar({ type, onType, open, onConnect, onOpenFile }: Props) {
  const { t } = useTexts()
  const [ports, setPorts] = useState<PortEntry[]>([])
  const [path, setPath] = useSetting('port', '')
  /** The IDE's port is only a suggestion; a choice made here wins. */
  const [picked, setPicked] = useState(false)
  const [customPath, setCustomPath] = useSetting('customPort', '')
  const [baud, setBaud] = useSetting('baud', 9600)
  const [host, setHost] = useSetting('host', '')
  const [tcpPort, setTcpPort] = useSetting('tcpPort', 23)

  const refresh = useCallback(async () => {
    setPorts(await window.fors.listPorts().catch(() => []))
  }, [])

  useEffect(() => {
    if (type !== 'serial') return
    const first = setTimeout(() => void refresh(), 0)
    const timer = setInterval(() => void refresh(), 2000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [type, refresh])

  const free = ports.filter((p) => !open.has(p.path))
  const ideChoice = picked ? undefined : free.find((p) => p.selected)?.path
  const known = path === OTHER || free.some((p) => p.path === path)
  // Without a usable earlier choice, suggest the first thing that looks like a board.
  const selected = ideChoice ?? (known ? path : (free.find((p) => p.likely)?.path ?? ''))
  const serialPath = selected === OTHER ? customPath.trim() : selected

  const config: SourceConfig | null =
    type === 'demo'
      ? { type }
      : type === 'tcp'
        ? host.trim() && tcpPort > 0 && tcpPort < 65536
          ? { type, host: host.trim(), port: tcpPort }
          : null
        : serialPath
          ? { type, path: serialPath, baudRate: baud }
          : null

  const taken = config !== null && open.has(sourceId(config))

  return (
    <form
      className="source"
      onSubmit={(e) => {
        e.preventDefault()
        if (config && !taken) onConnect(config)
      }}
    >
      <select
        aria-label={t.source}
        value={type}
        onChange={(e) => {
          if (e.target.value === 'file') onOpenFile()
          else onType(e.target.value as SourceConfig['type'])
        }}
      >
        <option value="serial">{t.serialPort}</option>
        <option value="tcp">{t.network}</option>
        <option value="demo">{t.demo}</option>
        <option value="file">{t.openFile}</option>
      </select>

      {type === 'serial' && (
        <>
          <select
            aria-label={t.port}
            className="port"
            value={selected}
            onChange={(e) => {
              setPicked(true)
              setPath(e.target.value)
            }}
          >
            {!selected && <option value="">{free.length ? t.choosePort : t.noPorts}</option>}
            {free.map((p) => (
              <option key={p.path} value={p.path}>
                {p.name ? `${portName(t, p.name)} (${sourceLabel(p.path)})` : sourceLabel(p.path)}
              </option>
            ))}
            <option value={OTHER}>{t.otherPort}</option>
          </select>
          {selected === OTHER && (
            <input
              aria-label={t.portPath}
              placeholder="/dev/cu.usbmodem101"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
            />
          )}
          <button type="button" className="icon" title={t.refreshPorts} onClick={() => void refresh()}>
            <RefreshCw aria-label={t.refreshPorts} />
          </button>
          <select
            aria-label={t.speed}
            title={t.speedHint}
            value={baud}
            onChange={(e) => setBaud(Number(e.target.value))}
          >
            {BAUD_RATES.map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>
        </>
      )}
      {type === 'tcp' && (
        <>
          <input
            aria-label={t.address}
            placeholder="192.168.1.50"
            value={host}
            onChange={(e) => setHost(e.target.value)}
          />
          <input
            aria-label={t.networkPort}
            type="number"
            min={1}
            max={65535}
            value={tcpPort || ''}
            onChange={(e) => setTcpPort(e.target.valueAsNumber || 0)}
          />
        </>
      )}
      <button
        type="submit"
        className={open.size ? '' : 'primary'}
        disabled={!config || taken}
        title={taken ? t.alreadyOpen : undefined}
      >
        {open.size ? <Plus aria-hidden /> : <Plug aria-hidden />}
        {open.size ? t.addSource : t.connect}
      </button>
    </form>
  )
}

function portName(t: Messages, name: PortName): string {
  return name.kind === 'product' ? name.text : t[name.kind](name.text)
}
