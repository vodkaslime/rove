import { spawn } from 'node:child_process'
import { access, mkdir, open, readFile, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { TransactionLock } from '@rove/harness-desktop/directory-transaction'
import { RemoteHostClient } from './remote-host-client.js'
import { desktopApplicationVersion, readRemoteHostInfo, type RemoteHostInfo } from './remote-host-info.js'

export interface ManagedRemoteHostOptions {
  workspace: string
  home: string
  profileDir?: string
}
export interface ManagedRemoteHostRecord extends ManagedRemoteHostOptions {
  schemaVersion: 1
  pid: number
  info: RemoteHostInfo
  /** Private remote rendezvous data. Never persist this in desktop preferences or diagnostics. */
  loginUrl: string
}

/** Process ownership held across one original installation or package transaction. */
export interface ManagedRemoteHostControl {
  options: ManagedRemoteHostOptions
  start(): Promise<ManagedRemoteHostRecord>
  status(): Promise<ManagedRemoteHostRecord | undefined>
  stop(): Promise<undefined>
}

export async function readManagedHostOptions(input: unknown): Promise<ManagedRemoteHostOptions> {
  if (!input || typeof input !== 'object') throw new Error('Choose a remote workspace and Host data directory.')
  const fields: Record<string, string> = {}
  for (const key of ['workspace', 'home', 'profileDir']) {
    const value = Reflect.get(input, key)
    if (key === 'profileDir' && value === undefined) continue
    if (typeof value !== 'string' || !isAbsolute(value) || /[\u0000-\u001f]/.test(value)) throw new Error('Remote Host paths must be absolute paths on that machine.')
    fields[key] = value
  }
  const workspace = await realpath(fields.workspace!)
  if (!(await stat(workspace)).isDirectory()) throw new Error('The remote workspace is not a directory.')
  await mkdir(fields.home!, { recursive: true, mode: 0o700 })
  const home = await realpath(fields.home!)
  const profileDir = fields.profileDir ? await realpath(fields.profileDir).catch(error => {
    // The original installer creates this path only when it activates its first profile.
    if (error.code === 'ENOENT') return fields.profileDir!
    throw error
  }) : undefined
  return { workspace, home, ...(profileDir ? { profileDir } : {}) }
}

export const managedHostState = (home: string) => join(home, 'host.json')

export async function readManagedHostRecord(home: string): Promise<ManagedRemoteHostRecord | undefined> {
  let text: string
  try { text = await readFile(managedHostState(home), 'utf8') }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
  return hostRecord(JSON.parse(text), home)
}

/** Validate both the private state file and the daemon's IPC readiness message. */
function hostRecord(value: unknown, home: string): ManagedRemoteHostRecord {
  if (!value || typeof value !== 'object') throw new Error('Invalid remote Host state.')
  const row = value as ManagedRemoteHostRecord
  if (row.schemaVersion !== 1 || row.home !== home || !Number.isSafeInteger(row.pid) || row.pid < 1
    || typeof row.workspace !== 'string' || !isAbsolute(row.workspace) || typeof row.loginUrl !== 'string'
    || row.profileDir !== undefined && (typeof row.profileDir !== 'string' || !isAbsolute(row.profileDir))) throw new Error('Invalid remote Host state.')
  const info = readRemoteHostInfo(row.info)
  if (info.workspace !== row.workspace) throw new Error('Remote Host state belongs to a different workspace.')
  return { schemaVersion: 1, pid: row.pid, home, workspace: row.workspace, info, loginUrl: row.loginUrl,
    ...(row.profileDir === undefined ? {} : { profileDir: row.profileDir }) }
}

function processExists(pid: number) {
  try { process.kill(pid, 0); return true }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error }
}

async function connectRecord(row: ManagedRemoteHostRecord, signal: AbortSignal) {
  const client = await RemoteHostClient.connect(row.loginUrl, { signal, applicationVersion: row.info.applicationVersion })
  if (client.info.instanceId !== row.info.instanceId || client.info.workspace !== row.workspace) {
    client.disconnect(); throw new Error('The saved remote Host identity does not match the running process.')
  }
  return client
}

async function exists(path: string) {
  try { await access(path); return true }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error }
}

// Use the original desktop Host's bounded graceful/forced process shutdown.
async function exitsWithin(exit: Promise<void>, milliseconds: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), milliseconds); timer.unref() })
  try { return await Promise.race([exit.then(() => true), timeout]) }
  finally { clearTimeout(timer) }
}

/** Own application start/stop across an original installer transaction without reacquiring its lock. */
export async function withManagedRemoteHost<T>(input: unknown, operation: (control: ManagedRemoteHostControl) => Promise<T>, signal = AbortSignal.timeout(60000)): Promise<T> {
  const options = await readManagedHostOptions(input)
  const lock = new TransactionLock({ root: options.home, lock: join(options.home, 'host-control.lock') })
  return lock.withLock(() => operation({ options,
    start: () => control('start') as Promise<ManagedRemoteHostRecord>,
    status: () => control('status'),
    stop: () => control('stop') as Promise<undefined>,
  }))

  async function control(command: 'start' | 'status' | 'stop'): Promise<ManagedRemoteHostRecord | undefined> {
    signal.throwIfAborted()
    const installed = options.profileDir ? createRequire(join(options.profileDir, 'package.json')) : undefined
    const expectedVersion = command === 'start' && installed
      ? (JSON.parse(await readFile(installed.resolve('@rove/desktop/package.json'), 'utf8')) as { version: string }).version : desktopApplicationVersion
    const previous = await readManagedHostRecord(options.home)
    if (previous && (previous.workspace !== options.workspace || previous.profileDir !== options.profileDir)) throw new Error('This Host data directory belongs to a different workspace or installation.')
    if (previous && processExists(previous.pid)) {
      const client = await connectRecord(previous, signal)
      try {
        if (command === 'start' && client.info.applicationVersion !== expectedVersion) {
          throw new Error(`The running Host uses Rove ${client.info.applicationVersion}. Stop it before installing ${expectedVersion}.`)
        }
        if (command !== 'stop') return previous
        await client.stop(signal)
        while (await readManagedHostRecord(options.home) || await exists(join(options.home, 'host-process.lock'))) {
          signal.throwIfAborted()
          await delay(50, undefined, { signal })
        }
        return
      } finally { client.disconnect() }
    }
    if (command !== 'start') return
    const entry = installed ? join(dirname(installed.resolve('@rove/desktop/host')), 'remote-host-daemon.js')
      : fileURLToPath(new URL('./remote-host-daemon.js', import.meta.resolve('@rove/desktop/host')))
    const log = await open(join(options.home, 'host.log'), 'a', 0o600)
    const child = spawn(process.execPath, [entry], { cwd: options.workspace, detached: true,
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('ROVE_') && key !== 'NODE_OPTIONS' && key !== 'ELECTRON_RUN_AS_NODE')),
      stdio: ['ignore', log.fd, log.fd, 'ipc'] })
    const exited = new Promise<void>(resolve => {
      child.once('exit', () => resolve())
      child.once('error', () => { if (child.pid === undefined) resolve() })
    })
    let published = false
    let abort: (() => void) | undefined
    try {
      const ready = new Promise<ManagedRemoteHostRecord>((resolve, reject) => {
        abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort, { once: true })
        child.once('error', reject)
        child.once('exit', code => reject(new Error(`Remote Host exited during startup (${code}). See ${join(options.home, 'host.log')}.`)))
        child.on('message', message => {
          if (published || signal.aborted) return
          try {
            if (!message || typeof message !== 'object') throw new Error('Invalid remote Host startup response.')
            if ('error' in message && typeof message.error === 'string') throw new Error(message.error)
            const row = hostRecord(Reflect.get(message, 'ready'), options.home)
            if (row.pid !== child.pid || row.workspace !== options.workspace || row.profileDir !== options.profileDir
              || row.info.applicationVersion !== expectedVersion || !row.info.stopSupported) throw new Error('Remote Host startup returned a different process or project.')
            published = true
            resolve(row)
          } catch (error) { reject(error) }
        })
        if (signal.aborted) abort()
        else child.send(options, error => { if (error) reject(error) })
      })
      const result = await ready
      child.unref()
      child.channel?.unref()
      return result
    } catch (error) {
      if (!published && child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM')
        if (!await exitsWithin(exited, 10_000)) {
          child.kill('SIGKILL')
          if (!await exitsWithin(exited, 5_000)) throw new Error('Remote Host startup cleanup did not exit after SIGKILL.', { cause: error })
        }
      }
      throw error
    } finally {
      if (abort) signal.removeEventListener('abort', abort)
      await log.close()
    }
  }
}

/** Serialize one launch command through Harness's original process-owned transaction lock. */
export async function managedRemoteHost(command: 'start' | 'status' | 'stop', input: unknown, signal = AbortSignal.timeout(60000)) {
  return withManagedRemoteHost(input, control => control[command](), signal)
}
