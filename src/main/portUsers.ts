import { execFile } from 'node:child_process'
import { readdir, readFile, readlink } from 'node:fs/promises'

/**
 * Name of another program that has the serial port open, or null.
 * Windows gives a port to one program at a time, so there is nothing to detect there.
 */
export async function findPortUser(path: string): Promise<string | null> {
  if (process.platform === 'darwin') return fromLsof(path)
  if (process.platform === 'linux') return fromProc(path)
  return null
}

function fromLsof(path: string): Promise<string | null> {
  // The same port has two names on macOS, and programs may use either.
  const names = [path, path.replace(/^\/dev\/cu\./, '/dev/tty.')]
  return new Promise((resolve) => {
    execFile('/usr/sbin/lsof', ['-w', '-n', '-P', '-Fpc', '--', ...new Set(names)], { timeout: 5000 }, (_e, stdout) =>
      // lsof exits with 1 when nothing has the file open, so only its output counts.
      resolve(parseLsof(stdout, process.pid))
    )
  })
}

export function parseLsof(output: string, ownPid: number): string | null {
  let pid = 0
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('c') && pid !== ownPid) return line.slice(1)
  }
  return null
}

async function fromProc(path: string): Promise<string | null> {
  const target = await readlink(path).then(
    (link) => (link.startsWith('/') ? link : null),
    () => null
  )
  const pids = (await readdir('/proc')).filter((d) => /^\d+$/.test(d) && Number(d) !== process.pid)
  const users = await Promise.all(
    pids.map(async (pid) => {
      try {
        const dir = `/proc/${pid}/fd`
        const files = await Promise.all((await readdir(dir)).map((fd) => readlink(`${dir}/${fd}`).catch(() => '')))
        if (!files.some((f) => f === path || f === target)) return null
        return (await readFile(`/proc/${pid}/comm`, 'utf8')).trim()
      } catch {
        return null // Ended meanwhile, or belongs to another account.
      }
    })
  )
  return users.find((u) => u !== null) ?? null
}
