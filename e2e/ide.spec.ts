/**
 * The extension inside a real Arduino IDE 2. Needs the path of the IDE's program in ARDUINO_IDE
 * and the packed extension (npm run build:ide). ARDUINO_IDE_HOME can name a prepared home folder.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, type ElectronApplication, expect, type FrameLocator, type Page, test } from '@playwright/test'

const home = process.env['ARDUINO_IDE_HOME'] ?? mkdtempSync(join(tmpdir(), 'fors-ide-'))
let app: ElectronApplication

async function start(): Promise<Page> {
  // Windows programs expect these to exist. Without Documents, the IDE restarts arduino-cli until memory runs out.
  const [roaming, local] = ['Roaming', 'Local'].map((name) => join(home, 'AppData', name)) as [string, string]
  for (const folder of [roaming, local, join(home, 'Documents')]) mkdirSync(folder, { recursive: true })
  app = await _electron.launch({
    executablePath: process.env['ARDUINO_IDE']!,
    args: ['--disable-gpu', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...(process.env as Record<string, string>), HOME: home, USERPROFILE: home, APPDATA: roaming, LOCALAPPDATA: local },
    timeout: 60_000
  })
  // The IDE shows its splash screen until it knows whether it is online.
  await app.context().route(/ipify|icanhazip/, (r) =>
    r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '127.0.0.1' })
  )
  app.context().setDefaultTimeout(15_000)
  await expect.poll(() => mainWindow().then((w) => w !== null), { timeout: 60_000 }).toBe(true)
  return (await mainWindow())!
}

/** The programs that this program started, and those that they started. */
function startedBy(pid: number): number[] {
  const list =
    process.platform === 'win32'
      ? execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }'])
      : execFileSync('ps', ['-A', '-o', 'pid=,ppid='])
  const all = list.toString().trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number) as [number, number])
  const found = [pid]
  for (const parent of found) found.push(...all.filter(([id, by]) => by === parent && !found.includes(id)).map(([id]) => id))
  return found
}

/** The IDE can take its time to quit, and its helpers outlive it, which would keep the test waiting. */
async function stop(): Promise<void> {
  const programs = startedBy(app.process().pid!)
  await Promise.race([app.close().catch(() => {}), new Promise((done) => setTimeout(done, 5000))])
  for (const pid of programs) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // It had ended already.
    }
  }
}

async function mainWindow(): Promise<Page | null> {
  for (const w of app.windows()) {
    if (await w.locator('#theia-app-shell').count().catch(() => 0)) return w
  }
  return null
}

async function openPlotter(ide: Page): Promise<FrameLocator> {
  await ide.locator('#theia-statusBar').getByText('Fors Plotter', { exact: true }).click({ timeout: process.env['CI'] ? 180_000 : 30_000 })
  // The IDE shows an extension's page in a frame inside a frame.
  return ide.frameLocator('iframe.webview').frameLocator('iframe')
}

test('plots, exports and remembers settings in Arduino IDE', async () => {
  test.setTimeout(process.env['CI'] ? 480_000 : 60_000)
  const plugins = join(home, '.arduinoIDE', 'plugins')
  // Unpacked extensions and settings of earlier runs.
  for (const old of ['plugins', 'deployedPlugins', 'plugin-storage', 'globalStorage']) {
    rmSync(join(home, '.arduinoIDE', old), { recursive: true, force: true })
  }
  mkdirSync(plugins, { recursive: true })
  const vsix = readdirSync('dist').find((f) => f.endsWith('arduino-ide.vsix'))!
  cpSync(join('dist', vsix), join(plugins, vsix))

  let ide = await start()
  try {
    let plotter = await openPlotter(ide)
    await plotter.getByRole('button', { name: 'Try the demo' }).click()
    await expect(plotter.getByRole('button', { name: /Temperature/ })).toBeVisible()
    await expect(plotter.getByTestId('rate')).toHaveText(/^[2-6]\d lines\/s$/)

    for (const [button, name] of [
      ['Save data as CSV', 'plot.csv'],
      ['Save chart as image', 'plot.png']
    ] as const) {
      const file = join(home, name)
      await app.evaluate((_electron, filePath) => {
        const { dialog } = process.mainModule!.require('electron') as typeof import('electron')
        dialog.showSaveDialog = async () => ({ canceled: false, filePath })
      }, file)
      await plotter.getByRole('button', { name: button }).click()
      await expect(plotter.getByText(`Saved as ${name}.`)).toBeVisible()
      const start = readFileSync(file).subarray(0, 4).toString('latin1')
      expect(start).toBe(name.endsWith('png') ? '\x89PNG' : 'time')
    }

    await ide.screenshot({ path: 'test-results/arduino-ide.png' })
    await plotter.getByLabel('Language').selectOption('ca')
    await plotter.getByRole('button', { name: 'Desconnecta Demo' }).click()
    await expect(plotter.locator('.sources li')).toHaveCount(0)
    await ide.waitForTimeout(1000)
    await stop()

    ide = await start()
    plotter = await openPlotter(ide)
    await expect(plotter.getByRole('button', { name: 'Connecta', exact: true })).toBeVisible()
  } finally {
    await ide.screenshot({ path: 'test-results/arduino-ide-end.png' }).catch(() => {})
    await stop()
  }
})
