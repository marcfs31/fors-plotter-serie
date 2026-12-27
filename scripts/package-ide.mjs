// Gathers the Arduino IDE extension in dist-ide/ and packs it into dist/*.vsix.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = 'dist-ide'
const { version, dependencies } = JSON.parse(readFileSync('package.json', 'utf8'))
const manifest = JSON.parse(readFileSync('ide/package.json', 'utf8'))
writeFileSync(join(OUT, 'package.json'), JSON.stringify({ ...manifest, version, dependencies }, null, 2))
for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.txt']) cpSync(file, join(OUT, file))
cpSync('ide/README.md', join(OUT, 'README.md'))
cpSync('build/icon.png', join(OUT, 'icon.png'))

// The serial library brings ready-made binaries for every platform; its sources are not needed.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const unused = /[\\/]@serialport[\\/]bindings-cpp[\\/](src|build|test)([\\/]|$)/
for (const path of Object.keys(lock)) {
  if (path && !lock[path].dev && !lock[path].devOptional && existsSync(path)) {
    cpSync(path, join(OUT, path), { recursive: true, filter: (from) => !unused.test(from) })
  }
}
mkdirSync('dist', { recursive: true })
execFileSync(
  process.execPath,
  [join('..', 'node_modules', '@vscode', 'vsce', 'vsce'), 'package', '--out', join('..', 'dist', `Fors-Plotter-Serie-${version}-arduino-ide.vsix`)],
  { cwd: OUT, stdio: 'inherit' }
)
