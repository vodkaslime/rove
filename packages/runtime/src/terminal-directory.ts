import { accessSync, closeSync, constants, openSync, readFileSync, readlinkSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'

/** Directory retained for shell restart; PowerShell reports its filesystem location separately from process cwd. */
export interface TerminalDirectory {
  path: string
  capturedAt: string
  /** Omission denotes a process observation, including historical records. */
  source?: 'powershell'
}

/** Hold the Linux process directory open so an exited shell's PID cannot identify a later process. */
export function observeTerminalDirectory(pid: number) {
  let fd: number | undefined
  let targetStarted = false
  if (process.platform === 'linux') {
    try { fd = openSync(`/proc/${pid}`, constants.O_RDONLY | constants.O_DIRECTORY) }
    catch (error) { if (!unavailable(error)) throw error }
  }
  return {
    read(): TerminalDirectory | undefined {
      if (fd === undefined) return
      try {
        const processDirectory = `/proc/self/fd/${fd}`
        if (!targetStarted) {
          // Harness's Linux scope starts its bootstrap in the Host directory.
          // The kernel retains that launch environment until exec replaces it,
          // even after the bootstrap deletes this original private selector.
          const environment = readFileSync(`${processDirectory}/environ`, 'utf8')
          // During exec the process can temporarily expose no environment.
          // Absence of the selector then does not establish shell readiness.
          if (!environment || environment.split('\0').some(entry => entry.startsWith('DSH_SUBPROCESS_RUNNER='))) return
          targetStarted = true
        }
        const link = `${processDirectory}/cwd`
        const path = readlinkSync(link)
        // A deleted working directory has no pathname to restore. Keep the last
        // usable observation rather than recording Linux's " (deleted)" suffix.
        if (isAbsolute(path) && statSync(link).nlink > 0) return { path, capturedAt: new Date().toISOString() }
      } catch (error) { if (!unavailable(error)) throw error }
    },
    dispose() { if (fd !== undefined) { closeSync(fd); fd = undefined } },
  }
}

function unavailable(error: unknown) {
  return ['ENOENT', 'ESRCH', 'EACCES', 'EPERM', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')
}

/** Check a saved directory before process allocation; the original provider still owns startup and its failures. */
export function restoreTerminalDirectory(path: string | undefined, fallback: string) {
  if (path === undefined) return { cwd: fallback }
  try {
    if (!isAbsolute(path)) throw new Error('The saved directory is not an absolute path')
    if (!statSync(path).isDirectory()) throw new Error('The saved path is not a directory')
    accessSync(path, constants.X_OK)
    return { cwd: path }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    const reason = code === 'ENOENT' ? 'The directory no longer exists.'
      : code === 'EACCES' || code === 'EPERM' ? 'Access was denied.'
      : code === 'ENOTDIR' ? 'The saved path is not a directory.'
      : error instanceof Error ? error.message : String(error)
    return { cwd: fallback, directoryWarning: `Could not restore working directory ${JSON.stringify(path)}. ${reason} Started in ${JSON.stringify(fallback)}.` }
  }
}
