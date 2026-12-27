// Writes THIRD_PARTY_NOTICES.txt: the licences of everything that ships inside the app.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Bundled into the window, so npm only knows them as development packages.
const BUNDLED = [
  'electron',
  'react',
  'react-dom',
  'scheduler',
  'uplot',
  'lucide-react',
  '@fontsource-variable/archivo',
  '@fontsource-variable/jetbrains-mono'
]

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const shipped = Object.keys(lock).filter((path) => path && !lock[path].dev && existsSync(path))
const paths = [...new Set([...BUNDLED.map((name) => `node_modules/${name}`), ...shipped])].sort()

const sections = paths.map((path) => {
  const { name, version, license } = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
  const file = readdirSync(path).find((f) => /^(licen[cs]e|copying)/i.test(f))
  if (!file) console.warn(`No licence file in ${path} (${license})`)
  const text = file ? readFileSync(join(path, file), 'utf8').trim() : `Licence: ${license}`
  return `${name} ${version} (${license})\n\n${text}`
})
writeFileSync('THIRD_PARTY_NOTICES.txt', `Fors Plotter Serie includes the following software and fonts.\n\n${sections.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`)
console.log(`${sections.length} packages`)
