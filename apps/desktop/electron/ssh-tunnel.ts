import { mkdtemp, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import { createSshAskpass } from './ssh-askpass.js'
import { readSshTarget, type SshTarget, type SshTunnelOptions } from './ssh-types.js'

/** Preserve the private command response separately from its diagnostic stream. */
export class SshCommandError extends Error {
  constructor(readonly stdout: string | undefined, readonly stderr: string, readonly exitCode: number | null, signal: string | null) {
    super(stderr.trim() || `Remote command exited (${exitCode ?? signal}).`)
  }
}

async function availablePort() {
  const server = createServer()
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const port = (server.address() as { port: number }).port
  await new Promise<void>(resolve => server.close(() => resolve()))
  return port
}

/** One authenticated OpenSSH master, owned by Harness's original subprocess provider. */
export async function openSshSession(subprocess: SubprocessRuntime, input: SshTarget,
  signal: AbortSignal, ask: Parameters<typeof createSshAskpass>[1]) {
  if (process.platform === 'win32') throw new Error('Native SSH connections are not yet available on Windows.')
  const target = readSshTarget(input)
  signal.throwIfAborted()
  const executable = await subprocess.resolveExecutable('ssh', undefined, signal)
  const directory = await mkdtemp(join(tmpdir(), 'rove-ssh-'))
  const control = join(directory, 'control')
  const lifetime = new AbortController()
  const abort = () => lifetime.abort(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  if (signal.aborted) abort()
  let helper: Awaited<ReturnType<typeof createSshAskpass>> | undefined
  let master: ReturnType<SubprocessRuntime['spawn']> | undefined
  const commands = new Set<ReturnType<SubprocessRuntime['spawn']>>()
  let closing: Promise<void> | undefined
  const close = () => closing ??= (async () => {
    lifetime.abort()
    try { await helper?.dispose() }
    finally {
      try {
        await Promise.all([...commands].map(async child => { child.terminate(); await child.waitForExit(); await child.done.catch(() => undefined) }))
        if (master) { master.terminate(); await master.waitForExit(); await master.done.catch(() => undefined) }
      }
      finally { await rm(directory, { recursive: true, force: true }) }
    }
  })()
  try {
    helper = await createSshAskpass(directory, ask)
    const args = [...target.configFile ? ['-F', target.configFile] : [], ...target.identityFile ? ['-i', target.identityFile] : [],
      '-S', control, '-o', 'ControlPersist=no', '-o', 'ForkAfterAuthentication=no']
    const env = helper.env
    const spawn = (arguments_: string[]) => subprocess.spawn({ argv: [executable, ...args, ...arguments_, '--', target.destination],
      cwd: directory, env, graceMs: 1000, signal: lifetime.signal,
      stdio: { stdin: 'ignore', stdout: { maxBytes: 16384 }, stderr: { maxBytes: 16384 } } })
    master = spawn(['-M', '-N', '-T'])
    let exited = false, failure = ''
    const done = master.done.then(outcome => {
      exited = true
      failure = master!.collected.stderr!.readFrom(0).text.trim() || `SSH exited (${outcome.exitCode ?? outcome.signal}).`
    }, error => { exited = true; failure = error instanceof Error ? error.message : String(error) })
    while (true) {
      lifetime.signal.throwIfAborted()
      if (exited) throw new Error(failure)
      if (await stat(control).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error })) {
        const check = spawn(['-O', 'check'])
        const outcome = await check.done
        await check.waitForExit()
        if (outcome.exitCode === 0) break
      }
      await delay(100, undefined, { signal: lifetime.signal })
    }
    const error = () => failure || 'The SSH connection closed.'
    const active = (signal: AbortSignal) => { signal.throwIfAborted(); lifetime.signal.throwIfAborted(); if (exited) throw new Error(error()) }
    return { close, done, error,
      /** Execute a quoted argv through the established master; never open a replacement connection. */
      async execute(argv: readonly string[], input: string | Readable | undefined, signal: AbortSignal, progress?: (text: string) => void, responseLimit = 65536) {
        active(signal)
        if (!argv.length || argv.some(value => typeof value !== 'string' || value.includes('\0'))) throw new Error('Invalid remote command arguments.')
        const quoted = argv.map(value => `'${value.replaceAll("'", "'\\''")}'`).join(' ')
        const controller = new AbortController()
        const operation = AbortSignal.any([signal, lifetime.signal, controller.signal])
        const child = subprocess.spawn({ argv: [executable, ...args, '-T', '-o', 'ControlMaster=no', '-o', 'BatchMode=yes', '-o', 'ProxyCommand=false', '--', target.destination, quoted],
          cwd: directory, env, graceMs: 1000, signal: operation,
          stdio: { stdin: input === undefined ? 'ignore' : typeof input === 'string' ? { data: input } : 'pipe', stdout: { maxBytes: responseLimit }, stderr: { maxBytes: 65536 } } })
        commands.add(child)
        let offset = 0
        const observe = () => {
          const next = child.collected.stderr!.readFrom(offset)
          offset = next.nextOffset
          if (next.lossy) progress?.('[Earlier remote diagnostics exceeded the transport buffer.]\n')
          if (next.text) progress?.(next.text)
        }
        const observation = progress ? setInterval(observe, 100) : undefined
        try {
          const [outcome] = await Promise.all([child.done, typeof input === 'object' ? pipeline(input, child.stdin!, { signal: operation }) : Promise.resolve()])
          operation.throwIfAborted()
          const output = child.collected.stdout!.readFrom(0), diagnostics = child.collected.stderr!.readFrom(0)
          if (outcome.exitCode !== 0) throw new SshCommandError(output.lossy ? undefined : output.text, diagnostics.text, outcome.exitCode, outcome.signal)
          if (output.lossy) throw new Error('The remote command response exceeded its limit.')
          return { stdout: output.text, stderr: diagnostics.text }
        } finally {
          clearInterval(observation)
          if (progress) observe()
          controller.abort()
          try { await child.waitForExit(); await child.done.catch(() => undefined) }
          finally { commands.delete(child) }
        }
      },
      /** Add the loopback forward after the remote application has reported its actual port. */
      async forward(remotePort: number, requestedLocalPort: number | undefined, signal: AbortSignal) {
        active(signal)
        if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535
          || requestedLocalPort !== undefined && (!Number.isInteger(requestedLocalPort) || requestedLocalPort < 1 || requestedLocalPort > 65535)) throw new Error('Invalid SSH forwarding port.')
        const localPort = requestedLocalPort ?? await availablePort()
        const forward = spawn(['-O', 'forward', '-o', 'ExitOnForwardFailure=yes', '-L', `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`])
        const abort = () => forward.terminate()
        signal.addEventListener('abort', abort, { once: true })
        if (signal.aborted) abort()
        try {
          const outcome = await forward.done
          active(signal)
          if (outcome.exitCode !== 0) throw new Error(forward.collected.stderr!.readFrom(0).text.trim() || 'SSH could not bind its local forwarding port.')
          const options: SshTunnelOptions = { ...target, localPort, remotePort }
          return { options, origin: `http://127.0.0.1:${localPort}`, close, done, error,
            /** Cancel this mapping while retaining the authenticated SSH master. */
            async releaseForward(signal: AbortSignal) {
              active(signal)
              const cancel = spawn(['-O', 'cancel', '-L', `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`])
              try {
                const outcome = await cancel.done
                if (outcome.exitCode !== 0) throw new Error(cancel.collected.stderr!.readFrom(0).text.trim() || 'SSH could not release its forwarding port.')
              } finally { await cancel.waitForExit() }
            },
          }
        } finally { signal.removeEventListener('abort', abort); await forward.waitForExit() }
      },
    }
  } catch (error) { await close(); throw error }
  finally { signal.removeEventListener('abort', abort) }
}

/** Attach to an existing Host through the same dedicated OpenSSH master. */
export async function openSshTunnel(subprocess: SubprocessRuntime, input: SshTarget & { remotePort: number; localPort?: number },
  signal: AbortSignal, ask: Parameters<typeof createSshAskpass>[1]) {
  if (!Number.isInteger(input.remotePort) || input.remotePort < 1 || input.remotePort > 65535
    || input.localPort !== undefined && (!Number.isInteger(input.localPort) || input.localPort < 1 || input.localPort > 65535)) throw new Error('Invalid SSH forwarding port.')
  const session = await openSshSession(subprocess, input, signal, ask)
  try { return await session.forward(input.remotePort, input.localPort, signal) }
  catch (error) { await session.close(); throw error }
}
