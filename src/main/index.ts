import { basename, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, type MenuItemConstructorOptions, nativeTheme, shell } from 'electron'
import { isLanguage, type Language, MESSAGES, pickLanguage } from '../shared/i18n'
import { Hub } from './hub'
import { readRecording, RECORDING_EXTENSIONS, writeExport } from './recordings'
import { listPorts } from './sources'

let window: BrowserWindow | null = null
let language: Language = 'en'

const emit = (channel: string, ...payload: unknown[]): void => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...payload)
}

const hub = new Hub({
  onStatus: (id, s) => emit('status', id, s),
  onData: (id, c) => emit('data', id, c)
})

function createWindow(): void {
  window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 880,
    minHeight: 560,
    show: false,
    title: 'Fors Plotter Serie',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#10131C' : '#F7F8FB',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Keep drawing and recording while another window is in front.
      backgroundThrottling: false
    }
  })
  window.once('ready-to-show', () => window?.show())
  window.on('closed', () => {
    window = null
    void hub.disconnectAll()
  })
  // A fresh page knows nothing of sources opened before it.
  window.webContents.on('did-start-loading', () => void hub.disconnectAll())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (e) => e.preventDefault())

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

function buildMenu(): void {
  const mac = process.platform === 'darwin'
  const t = MESSAGES[language].menu
  const line = { type: 'separator' } as const
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [
            {
              label: app.name,
              submenu: [
                { role: 'about', label: t.about },
                line,
                { role: 'services', label: t.services },
                line,
                { role: 'hide', label: t.hide },
                { role: 'hideOthers', label: t.hideOthers },
                { role: 'unhide', label: t.unhide },
                line,
                { role: 'quit', label: t.quit }
              ]
            } satisfies MenuItemConstructorOptions
          ]
        : []),
      { label: t.file, submenu: [mac ? { role: 'close', label: t.close } : { role: 'quit', label: t.quit }] },
      {
        label: t.edit,
        submenu: [
          { role: 'undo', label: t.undo },
          { role: 'redo', label: t.redo },
          line,
          { role: 'cut', label: t.cut },
          { role: 'copy', label: t.copy },
          { role: 'paste', label: t.paste },
          { role: 'selectAll', label: t.selectAll }
        ]
      },
      {
        label: t.view,
        submenu: [
          { role: 'resetZoom', label: t.resetZoom },
          { role: 'zoomIn', label: t.zoomIn },
          { role: 'zoomOut', label: t.zoomOut },
          line,
          { role: 'togglefullscreen', label: t.fullScreen }
        ]
      },
      { role: 'window', label: t.window, submenu: [{ role: 'minimize', label: t.minimize }] },
      {
        role: 'help',
        label: t.help,
        submenu: [{ label: 'forscorp.es', click: () => void shell.openExternal('https://forscorp.es') }]
      }
    ])
  )
}

ipcMain.handle('listPorts', () => listPorts())
ipcMain.handle('connect', (_e, id: unknown, config: unknown) => hub.connect(id, config))
ipcMain.handle('disconnect', (_e, id: string) => hub.disconnect(id))
ipcMain.handle('release', (_e, id: string) => hub.release(id))
ipcMain.handle('resume', (_e, id: string) => hub.resume(id))
ipcMain.handle('send', (_e, id: string, text: unknown) => hub.send(id, text))
ipcMain.handle('setLanguage', (_e, choice: unknown) => {
  if (!isLanguage(choice) || choice === language) return
  language = choice
  buildMenu()
})

ipcMain.handle('openRecording', async () => {
  if (!window) return null
  const { filePaths } = await dialog.showOpenDialog(window, {
    properties: ['openFile'],
    filters: [
      { name: MESSAGES[language].recordings, extensions: RECORDING_EXTENSIONS },
      { name: MESSAGES[language].allFiles, extensions: ['*'] }
    ]
  })
  return filePaths[0] ? readRecording(filePaths[0]) : null
})

ipcMain.handle('saveFile', async (_e, name: unknown, data: unknown) => {
  if (!window || typeof name !== 'string') return null
  if (typeof data !== 'string' && !(data instanceof Uint8Array)) return null
  const { filePath } = await dialog.showSaveDialog(window, {
    defaultPath: join(app.getPath('documents'), basename(name))
  })
  return filePath ? writeExport(filePath, data) : null
})

void app.whenReady().then(() => {
  language = pickLanguage(app.getPreferredSystemLanguages())
  buildMenu()
  createWindow()
  app.on('activate', () => {
    if (!window) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
