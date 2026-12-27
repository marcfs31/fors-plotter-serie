import { join } from 'node:path'
import { homedir } from 'node:os'
import * as vscode from 'vscode'
import { devicePath } from '../main/boards'
import { Hub } from '../main/hub'
import { readRecording, RECORDING_EXTENSIONS, writeExport } from '../main/recordings'
import { listPorts } from '../main/sources'
import type { PortEntry } from '../shared/api'
import type { FromPage, Method, ToPage } from './protocol'
import { SettingsFile } from './settingsFile'

const NAME = 'Fors Plotter Serie'
const OPEN = 'forsPlotter.open'

/** The parts used of the API that Arduino IDE offers to extensions (vscode-arduino-api 0.1). */
interface ArduinoContext {
  port: { address: string; protocol: string } | undefined
  onDidChange(property: 'compileSummary'): vscode.Event<unknown>
}

/** Windows gives a port to one program at a time, so an upload can't be noticed, only announced. */
const exclusivePorts = process.platform === 'win32' || process.env['FORS_EXCLUSIVE_PORTS'] === '1'

let hub: Hub | undefined

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Absent in editors other than Arduino IDE, where the plotter works without it.
  const arduino = await vscode.extensions.getExtension<ArduinoContext>('dankeboy36.vscode-arduino-api')?.activate()
  let panel: vscode.WebviewPanel | undefined
  const post = (message: ToPage): void => void panel?.webview.postMessage(message)
  const sources = new Hub({
    onStatus: (id, status) => post({ event: 'status', args: [id, status] }),
    onData: (id, chunks) => post({ event: 'data', args: [id, chunks] })
  })
  hub = sources

  const portsWithIdeChoice = async (): Promise<PortEntry[]> => {
    // The IDE's own port is worth offering even when the system can't list any.
    const ports: PortEntry[] = await listPorts().catch(() => [])
    const chosen = arduino?.port?.protocol === 'serial' ? devicePath(arduino.port.address) : null
    if (!chosen) return ports
    if (!ports.some((p) => p.path === chosen)) ports.push({ path: chosen, name: null, likely: true })
    return ports.map((p) => (p.path === chosen ? { ...p, selected: true } : p))
  }

  const openRecording = async () => {
    const files = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { CSV: RECORDING_EXTENSIONS, '*': ['*'] }
    })
    return files?.[0] ? readRecording(files[0].fsPath) : null
  }

  const saveFile = async (name: string, data: string, encoding?: 'base64') => {
    const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(join(homedir(), name)) })
    return target ? writeExport(target.fsPath, encoding ? Buffer.from(data, encoding) : data) : null
  }

  const settings = new SettingsFile(join(context.globalStorageUri.fsPath, 'settings.json'))

  const methods: Record<Method, (...args: never[]) => unknown> = {
    listPorts: portsWithIdeChoice,
    connect: (id: string, config: unknown) => sources.connect(id, config),
    disconnect: (id: string) => sources.disconnect(id),
    release: (id: string) => sources.release(id),
    resume: (id: string) => sources.resume(id),
    send: (id: string, text: string) => sources.send(id, text),
    openRecording,
    saveFile,
    saveSetting: (key: string, value: string) => settings.set(key, value)
  }

  const answer = async ({ call, method, args }: FromPage): Promise<void> => {
    try {
      if (!Object.hasOwn(methods, method)) throw new Error('Unknown request')
      post({ reply: call, result: await methods[method](...(args as never[])) })
    } catch (e) {
      post({ reply: call, error: (e as Error).message })
    }
  }

  const open = (): void => {
    if (panel) {
      panel.reveal()
      return
    }
    const media = vscode.Uri.joinPath(context.extensionUri, 'media')
    panel = vscode.window.createWebviewPanel(OPEN, NAME, vscode.ViewColumn.Active, {
      enableScripts: true,
      // Keep recording while the sketch is in front.
      retainContextWhenHidden: true,
      localResourceRoots: [media]
    })
    panel.onDidDispose(() => {
      panel = undefined
      settings.flush()
      void sources.disconnectAll()
    })
    panel.webview.onDidReceiveMessage((m: FromPage) => void answer(m))
    panel.webview.html = pageHtml(panel.webview, media, settings.values)
  }

  const button = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 1000)
  button.text = '$(pulse) Fors Plotter'
  button.tooltip = NAME
  button.command = OPEN
  button.show()
  context.subscriptions.push(button, { dispose: () => settings.flush() }, vscode.commands.registerCommand(OPEN, open))

  if (arduino && exclusivePorts) {
    // The sketch has just compiled, so an upload may be about to open the port.
    context.subscriptions.push(arduino.onDidChange('compileSummary')(() => void sources.standAside('Arduino IDE')))
  }
}

export async function deactivate(): Promise<void> {
  await hub?.disconnectAll()
}

function pageHtml(webview: vscode.Webview, media: vscode.Uri, settings: Record<string, string>): string {
  const file = (name: string): string => webview.asWebviewUri(vscode.Uri.joinPath(media, name)).toString()
  const own = webview.cspSource
  const csp = `default-src 'none'; script-src ${own}; style-src ${own} 'unsafe-inline'; font-src ${own} data:; img-src ${own} data: blob:`
  const state = JSON.stringify(settings).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <link rel="stylesheet" href="${file('page.css')}" />
    <title>${NAME}</title>
  </head>
  <body data-settings="${state}">
    <div id="root"></div>
    <script src="${file('page.js')}"></script>
  </body>
</html>`
}
