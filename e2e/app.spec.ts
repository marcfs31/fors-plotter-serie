import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, type ElectronApplication, expect, type Page, test } from '@playwright/test'

let app: ElectronApplication
let page: Page
let dir: string
const errors: string[] = []

test.beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'fors-'))
  errors.length = 0
  app = await _electron.launch({
    args: ['.', `--user-data-dir=${dir}`, ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
  })
  page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
})

test.afterEach(async () => {
  await app.close()
  expect(errors).toEqual([])
})

const summary = () => page.getByTestId('summary')
const chartEdge = async () => (await page.getByTestId('chart').boundingBox())!

/** Answers the next save or open dialog. */
async function answerDialog(kind: 'save' | 'open', path: string) {
  await app.evaluate(
    ({ dialog }, [kind, path]) => {
      if (kind === 'save') dialog.showSaveDialog = async () => ({ canceled: false, filePath: path! })
      else dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path!] })
    },
    [kind, path]
  )
}

test('demo: plot, pause, zoom, split, save and reopen', async () => {
  await expect(page.getByText('Connect a board to start plotting')).toBeVisible()
  await page.getByRole('button', { name: 'Try the demo' }).click()
  await expect(page.getByRole('button', { name: /Temperature/ })).toBeVisible()
  await expect(page.getByTestId('rate')).toHaveText(/^[3-6]\d lines\/s$/)

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(summary()).toContainText('Paused, still recording')
  await page.getByRole('button', { name: 'Go live' }).click()

  const box = await chartEdge()
  await page.mouse.move(box.x + 200, box.y + 100)
  await expect(page.locator('.tip-box')).toContainText('Temperature')
  await page.mouse.down()
  await page.mouse.move(box.x + 400, box.y + 100, { steps: 5 })
  await page.mouse.up()
  await expect(summary()).toContainText('Paused')
  await page.mouse.dblclick(box.x + 300, box.y + 100)
  await expect(summary()).not.toContainText('Paused')

  await page.getByLabel('Panels').selectOption('split')
  await expect(page.locator('.panel')).toHaveCount(4)
  await page.getByLabel('Horizontal axis').selectOption('time')
  await expect(page.locator('.signals header')).toContainText('Latest')
  await page.getByLabel('Interpolate').check()
  await page.getByRole('button', { name: /Light/ }).click()
  await expect(page.locator('.panel')).toHaveCount(3)

  await page.getByRole('button', { name: 'Disconnect Demo' }).click()
  const csv = join(dir, 'run.csv')
  await answerDialog('save', csv)
  await page.getByRole('button', { name: 'Save data as CSV' }).click()
  await expect(page.getByText('Saved as run.csv.')).toBeVisible()
  expect(readFileSync(csv, 'utf8')).toMatch(/^time_s,Temperature,Humidity,Light,Fan\n0\.0000,2\d[\d.]*,/)

  const png = join(dir, 'run.png')
  await answerDialog('save', png)
  await page.getByRole('button', { name: 'Save chart as image' }).click()
  await expect(page.getByText('Saved as run.png.')).toBeVisible()
  expect(readFileSync(png).subarray(1, 4).toString()).toBe('PNG')

  const before = await summary().locator('span').first().textContent()
  await page.getByRole('button', { name: 'Clear data' }).click()
  await expect(summary()).toContainText('0 samples')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(summary()).toContainText(before!)

  await answerDialog('open', csv)
  await page.getByLabel('Source', { exact: true }).selectOption('file')
  await expect(summary()).toContainText('run.csv')
  await expect(summary()).toContainText(before!)
})

test('network: reads, sends and reconnects', async () => {
  const sockets: Socket[] = []
  const received: string[] = []
  const server = createServer((s) => {
    sockets.push(s)
    s.on('data', (d) => received.push(d.toString()))
    s.on('error', () => {})
    setTimeout(() => s.write('Booting\n# comment 5\nvolts=3.3\n'), 200)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as { port: number }

  await page.getByLabel('Source', { exact: true }).selectOption('tcp')
  await page.getByLabel('Address').fill('127.0.0.1')
  await page.getByLabel('Network port').fill(String(port))
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.locator('.signals .value')).toHaveText('3.30')
  await expect(page.locator('.signals li')).toHaveCount(1)

  await page.getByLabel('Message to the board').fill('led on')
  await page.keyboard.press('Enter')
  await expect.poll(() => received.join('')).toBe('led on\n')

  sockets[0]!.destroy()
  await expect(page.getByText('The board went away.')).toBeVisible()
  await expect.poll(() => sockets.length, { timeout: 5000 }).toBe(2)
  await expect(page.getByText('The board went away.')).toBeHidden()

  await page.getByRole('button', { name: /^Disconnect/ }).click()
  server.close()
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('nothing is listening')
  sockets.forEach((s) => s.destroy())
})

test.describe('serial', () => {
  test.skip(process.platform === 'win32', 'needs pseudo-terminals')

  let board: ChildProcess
  let path: string
  let output = ''

  test.beforeEach(async () => {
    output = ''
    board = spawn('python3', [join(import.meta.dirname, 'board.py')])
    board.stdout!.on('data', (d: Buffer) => (output += d.toString()))
    await expect.poll(() => output).toContain('\n')
    path = output.trim()
    await page.getByLabel('Port', { exact: true }).selectOption('other')
    await page.getByLabel('Port path').fill(path)
    await page.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Free port' })).toBeVisible()
    await page.waitForTimeout(200)
  })
  test.afterEach(() => void board.kill())

  const tell = (command: string) => board.stdin!.write(`${command}\n`)

  test('500 packets at once all arrive, the chart fits them, and it can be resized', async () => {
    tell('send 500')
    await expect(summary()).toContainText('500 samples')
    const first = page.locator('.signals li').first()
    await expect(first).toContainText('499')
    await expect(first.locator('dd').first()).toHaveText('0')

    const box = await chartEdge()
    await page.mouse.move(box.x + box.width - 18, box.y + 60)
    await expect(page.locator('.signals header')).toContainText(/Sample 49\d/)
    await page.mouse.move(0, 0)

    tell('send 500')
    await expect(summary()).toContainText('1,000 samples')
    await expect(first).toContainText('999')

    await page.getByLabel('Visible range').selectOption('100')
    await expect(first.locator('dd').first()).toHaveText('899')
    await page.getByLabel('Visible range').selectOption('fit')
    await expect(first.locator('dd').first()).toHaveText('0')

    const edge = await page.getByRole('separator', { name: 'Resize monitor' }).boundingBox()
    await page.mouse.move(edge!.x + 300, edge!.y)
    await page.mouse.down()
    await page.mouse.move(edge!.x + 300, edge!.y + 60)
    await page.mouse.up()
    expect((await chartEdge()).height).toBeCloseTo(box.height + 60, -1)
    const canvas = page.locator('.panel canvas')
    await expect.poll(async () => (await canvas.boundingBox())!.height).toBeCloseTo(box.height + 60, -1)
  })

  test('a fast stream loses nothing', async () => {
    for (let i = 0; i < 20; i++) tell('send 1000')
    await expect(summary()).toContainText('20,000 samples', { timeout: 20_000 })
    await expect(page.locator('.signals .value').first()).toHaveText('19999')
  })

  test('steps aside for another program and comes back', async () => {
    tell('send 10')
    await expect(summary()).toContainText('10 samples')
    // Another program can open the port while the app has it.
    const uploader = spawn('python3', ['-c', `import sys; f = open(${JSON.stringify(path)}, 'r+b', buffering=0); sys.stdin.read()`])
    await expect(page.getByText(/is using the port/)).toBeVisible()
    uploader.kill()
    await expect(page.getByText(/is using the port/)).toBeHidden()
    await page.waitForTimeout(200)
    tell('send 5')
    await expect(summary()).toContainText('15 samples')
  })

  test('changes speed while connected, sends, frees the port', async () => {
    await page.getByLabel(/^Speed of/).selectOption('115200')
    await expect(page.getByRole('button', { name: 'Free port' })).toBeVisible()
    await page.getByLabel('Message to the board').fill('hi')
    await page.getByLabel('Line ending').selectOption('crlf')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect.poll(() => output).toContain(String.raw`got b'hi\r\n'`)
    await page.getByRole('button', { name: 'Free port' }).click()
    await expect(page.getByText('Port free.')).toBeVisible()
    await page.getByRole('button', { name: 'Reconnect' }).click()
    await expect(page.getByRole('button', { name: 'Free port' })).toBeVisible()
  })
})

test('explains a file without values', async () => {
  const file = join(dir, 'notes.txt')
  writeFileSync(file, 'hello\nworld\n')
  await answerDialog('open', file)
  await page.getByLabel('Source', { exact: true }).selectOption('file')
  await expect(page.getByText('notes.txt has no values to plot.')).toBeVisible()
})

test('speaks English, Spanish and Catalan, and remembers the choice', async () => {
  await page.getByLabel('Language').selectOption('es')
  await expect(page.getByText('Conecta una placa para empezar')).toBeVisible()
  await page.getByRole('button', { name: 'Prueba la demo' }).click()
  await expect(page.locator('.signals .value').first()).toHaveText(/^\d+,\d\d$/)
  await page.getByLabel('Idioma').selectOption('ca')
  await expect(page.getByRole('heading', { name: 'Senyals' })).toBeVisible()
  await expect(page.getByTestId('rate')).toContainText('línies/s')
  const menu = () => app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.map((i) => i.label))
  await expect.poll(menu).toContain('Fitxer')
  await page.reload()
  await expect(page.getByText('Connecta una placa per començar')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ca')
})

test('several sources with calculated signals', async () => {
  const boards = await Promise.all(
    [0, 1].map(async () => {
      let socket: Socket | undefined
      const server = createServer((s) => {
        s.on('error', () => {})
        socket = s
      })
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
      const { port } = server.address() as { port: number }
      return { server, port, send: (text: string) => socket!.write(text) }
    })
  )
  const [a, b] = boards as [(typeof boards)[0], (typeof boards)[0]]
  await page.getByLabel('Source', { exact: true }).selectOption('tcp')
  await page.getByLabel('Address').fill('127.0.0.1')
  await page.getByLabel('Network port').fill(String(a.port))
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Add source' })).toBeDisabled()
  await page.getByLabel('Network port').fill(String(b.port))
  await page.getByRole('button', { name: 'Add source' }).click()
  await expect(page.locator('.sources li')).toHaveCount(2)
  await expect(page.locator('.sources .dot')).toHaveCount(2)
  // The first line just after connecting could be half a line, so it is not plotted.
  await page.waitForTimeout(200)

  const signals = page.locator('.signals li')
  a.send('temp:10\ntemp:20\n')
  await expect(signals).toHaveCount(1)
  b.send('temp:5\n')
  await expect(signals).toHaveCount(2)
  await expect(signals.nth(1)).toContainText(`temp · 127.0.0.1:${b.port}`)

  // An average also covers the data already there.
  await page.getByRole('button', { name: 'Add calculated signal' }).click()
  await page.getByLabel('Over how many samples').fill('2')
  await page.getByRole('button', { name: 'Add signal' }).click()
  await expect(signals.nth(2).locator('.value')).toHaveText('15')

  // The difference between two boards.
  await page.getByRole('button', { name: 'Add calculated signal' }).click()
  await page.getByRole('combobox', { name: 'Calculation' }).selectOption('combine')
  await page.getByLabel('Name', { exact: true }).fill('gap')
  await page.getByRole('button', { name: 'Add signal' }).click()
  await expect(signals.nth(3).locator('.value')).toHaveText('15')
  b.send('temp:8\n')
  await expect(signals.nth(3).locator('.value')).toHaveText('12')

  await page.getByRole('button', { name: 'Remove gap' }).click()
  await expect(signals).toHaveCount(3)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(signals).toHaveCount(4)

  // One board leaving does not disturb the other.
  await page.getByRole('button', { name: `Disconnect 127.0.0.1:${b.port}` }).click()
  await expect(page.locator('.sources li')).toHaveCount(1)
  a.send('temp:30\n')
  await expect(signals.nth(0).locator('.value')).toHaveText('30')
  await page.getByRole('button', { name: /^Disconnect/ }).click()
  for (const { server } of boards) server.close()
})
