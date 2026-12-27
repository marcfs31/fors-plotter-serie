import { Plug, RefreshCw, Unplug } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { PortEntry, SourceConfig, Status } from '../../shared/api'
import { useSetting } from './settings'

export const BAUD_RATES = [
  300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000,
  2000000
]
const OTHER = 'other'

interface Props {
  type: SourceConfig['type']
  onType(type: SourceConfig['type']): void
  status: Status
  onConnect(config: SourceConfig): void
  onDisconnect(): void
  onOpenFile(): void
}

export function SourceBar({ type, onType, status, onConnect, onDisconnect, onOpenFile }: Props) {
  const [ports, setPorts] = useState<PortEntry[]>([])
  const [path, setPath] = useSetting('port', '')
  const [customPath, setCustomPath] = useSetting('customPort', '')
  const [baud, setBaud] = useSetting('baud', 9600)
  const [host, setHost] = useSetting('host', '')
  const [tcpPort, setTcpPort] = useSetting('tcpPort', 23)
  const idle = status.state === 'idle' || status.state === 'error'

  const refresh = useCallback(async () => {
    setPorts(await window.fors.listPorts().catch(() => []))
  }, [])

  useEffect(() => {
    if (!idle || type !== 'serial') return
    const first = setTimeout(() => void refresh(), 0)
    const timer = setInterval(() => void refresh(), 2000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [idle, type, refresh])

  const known = path === OTHER || ports.some((p) => p.path === path)
  // Without a usable earlier choice, suggest the first thing that looks like a board.
  const selected = known ? path : (ports.find((p) => p.likely)?.path ?? (idle ? '' : path))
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

  return (
    <form
      className="source"
      onSubmit={(e) => {
        e.preventDefault()
        if (idle && config) onConnect(config)
        else if (!idle) onDisconnect()
      }}
    >
      <select
        aria-label="Source"
        value={type}
        disabled={!idle}
        onChange={(e) => {
          if (e.target.value === 'file') onOpenFile()
          else onType(e.target.value as SourceConfig['type'])
        }}
      >
        <option value="serial">Serial port</option>
        <option value="tcp">Network</option>
        <option value="demo">Demo</option>
        <option value="file">Open a file…</option>
      </select>

      {type === 'serial' && (
        <>
          <select
            aria-label="Port"
            className="port"
            value={selected}
            disabled={!idle}
            onChange={(e) => setPath(e.target.value)}
          >
            {!selected && <option value="">{ports.length ? 'Choose a port' : 'No ports found'}</option>}
            {ports.map((p) => (
              <option key={p.path} value={p.path}>
                {p.name ? `${p.name} (${shortPath(p.path)})` : shortPath(p.path)}
              </option>
            ))}
            {selected && selected !== OTHER && !ports.some((p) => p.path === selected) && (
              <option value={selected}>{shortPath(selected)}</option>
            )}
            <option value={OTHER}>Other…</option>
          </select>
          {selected === OTHER && (
            <input
              aria-label="Port path"
              placeholder="/dev/cu.usbmodem101"
              value={customPath}
              disabled={!idle}
              onChange={(e) => setCustomPath(e.target.value)}
            />
          )}
          <button type="button" className="icon" title="Refresh ports" disabled={!idle} onClick={() => void refresh()}>
            <RefreshCw aria-label="Refresh ports" />
          </button>
          <select
            aria-label="Speed"
            title="Must match Serial.begin() in your sketch"
            value={baud}
            onChange={(e) => {
              const baudRate = Number(e.target.value)
              setBaud(baudRate)
              if (!idle && config?.type === 'serial') onConnect({ ...config, baudRate })
            }}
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
            aria-label="Address"
            placeholder="192.168.1.50"
            value={host}
            disabled={!idle}
            onChange={(e) => setHost(e.target.value)}
          />
          <input
            aria-label="Network port"
            type="number"
            min={1}
            max={65535}
            value={tcpPort || ''}
            disabled={!idle}
            onChange={(e) => setTcpPort(e.target.valueAsNumber || 0)}
          />
        </>
      )}
      <button type="submit" className={idle ? 'primary' : ''} disabled={idle && !config}>
        {idle ? <Plug aria-hidden /> : <Unplug aria-hidden />}
        {idle ? 'Connect' : 'Disconnect'}
      </button>
    </form>
  )
}

function shortPath(path: string): string {
  return path.replace(/^\/dev\//, '')
}
