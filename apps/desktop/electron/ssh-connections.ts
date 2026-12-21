import { randomUUID } from 'node:crypto'
import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import { openSshSession, openSshTunnel } from './ssh-tunnel.js'
import { provisionSshProject, SshProjectStartupError } from './ssh-provision.js'
import { createSshPluginManagement, type SshPluginManagement } from './ssh-plugin-management.js'
import type { SshConnectionProgress, SshOpenOptions, SshTunnelOptions } from './ssh-types.js'

/** Native window ownership for transient OpenSSH questions; saved connections contain no answers. */
export class SshConnections {
  private readonly pending = new Map<number, { progress: SshConnectionProgress; cancel: () => void; answer?: (value?: string) => void }>()
  private readonly tunnels = new Set<SshConnection>()
  private readonly openings = new Map<AbortController, Promise<SshConnection>>()
  constructor(private readonly subprocess: SubprocessRuntime, private readonly changed: (owner: number) => void,
    private readonly packageDirectory?: string) {}

  status(owner: number): SshConnectionProgress | null { return this.pending.get(owner)?.progress ?? null }

  respond(owner: number, id: unknown, answer: unknown) {
    const current = this.pending.get(owner)
    if (!current?.answer || current.progress.prompt?.id !== id) throw new Error('This SSH question is no longer active.')
    if (answer !== undefined && (typeof answer !== 'string' || answer.length > 4096 || /[\r\n\0]/.test(answer))) throw new Error('Enter one SSH response.')
    if (answer === undefined) current.cancel()
    else current.answer(answer as string)
  }

  open(owner: number, options: SshOpenOptions, signal: AbortSignal) {
    const controller = new AbortController()
    const task = this.openOne(owner, options, AbortSignal.any([signal, controller.signal]), () => controller.abort(new Error('SSH authentication cancelled.')))
    this.openings.set(controller, task)
    void task.finally(() => this.openings.delete(controller)).catch(() => undefined)
    return task
  }

  private async openOne(owner: number, options: SshOpenOptions, signal: AbortSignal, cancel: () => void): Promise<SshConnection> {
    if (this.pending.has(owner)) throw new Error('An SSH connection is already being opened in this window.')
    const current: { progress: SshConnectionProgress; cancel: () => void; answer?: (value?: string) => void } = { progress: { destination: options.destination }, cancel }
    this.pending.set(owner, current); this.changed(owner)
    try {
      const ask: Parameters<typeof openSshSession>[3] = (message, kind, promptSignal) => {
        if (this.pending.get(owner) !== current) return Promise.resolve(undefined)
        return new Promise<string | undefined>(resolve => {
          const finish = (answer?: string) => {
            promptSignal.removeEventListener('abort', cancel)
            current.answer = undefined; current.progress = { destination: options.destination }
            this.changed(owner); resolve(answer)
          }
          const cancel = () => finish()
          current.progress = { destination: options.destination, prompt: { id: randomUUID(), message, kind } }
          current.answer = finish
          promptSignal.addEventListener('abort', cancel, { once: true })
          if (promptSignal.aborted) finish()
          else this.changed(owner)
        })
      }
      let tunnel: SshConnection
      if (options.project !== undefined) {
        if (!this.packageDirectory) throw new Error('This application has no remote Host package. Install a release with SSH project support.')
        const session = await openSshSession(this.subprocess, options, AbortSignal.any([signal, AbortSignal.timeout(120000)]), ask)
        try {
          let lastPhase: string | undefined, lastMegabyte = -1
          const prepared = await provisionSshProject(session, options.project, this.packageDirectory,
            AbortSignal.any([signal, AbortSignal.timeout(30 * 60 * 1000)]), preparation => {
              const megabyte = Math.floor((preparation.transferred ?? 0) / 1048576)
              current.progress = { destination: options.destination, preparation }
              if (preparation.phase !== lastPhase || megabyte !== lastMegabyte || preparation.transferred === preparation.bytes) {
                lastPhase = preparation.phase; lastMegabyte = megabyte; this.changed(owner)
              }
            }, options.localPort)
          tunnel = { ...prepared.tunnel, options: { ...prepared.tunnel.options, project: prepared.project.workspace }, loginUrl: prepared.loginUrl,
            plugins: createSshPluginManagement(session, prepared.project, options, prepared.tunnel) }
        } catch (error) {
          try {
            if (!(error instanceof SshProjectStartupError) || signal.aborted) throw error
            const plugins = createSshPluginManagement(session, error.project, options)
            // Only an installed matching release with readable original inventory
            // can offer repair. Missing/corrupt/new profiles keep their startup error.
            try { await plugins.list(signal) } catch { throw error }
            tunnel = { options: { ...options, project: error.project.workspace }, plugins,
              startupError: error.message, close: session.close, done: session.done, error: session.error }
          } catch (failure) { await session.close(); throw failure }
        }
      } else tunnel = await openSshTunnel(this.subprocess, options, AbortSignal.any([signal, AbortSignal.timeout(120000)]), ask)
      this.tunnels.add(tunnel)
      const close = async () => { try { await tunnel.close() } finally { this.tunnels.delete(tunnel) } }
      return { ...tunnel, close }
    } finally { current.answer?.(); this.pending.delete(owner); this.changed(owner) }
  }

  async dispose() {
    for (const controller of this.openings.keys()) controller.abort()
    for (const pending of this.pending.values()) pending.answer?.()
    await Promise.allSettled(this.openings.values())
    await Promise.all([...this.tunnels].map(tunnel => tunnel.close()))
    this.tunnels.clear()
  }
}

export type SshForwardConnection = Omit<Awaited<ReturnType<typeof openSshTunnel>>, 'releaseForward'> & {
  startupError?: undefined
  /** Private native authentication result; never published as status. */ loginUrl?: string
  plugins?: SshPluginManagement
}
export interface SshRepairConnection {
  startupError: string
  options: SshOpenOptions & { project: string }
  origin?: undefined
  loginUrl?: undefined
  plugins: SshPluginManagement
  close(): Promise<void>
  done: Promise<void>
  error(): string
}
export type SshConnection = SshForwardConnection | SshRepairConnection
/** Native callers can use the same Node-owned connection through the original desktop pipes. */
export interface SshConnectionService {
  status(owner: number): SshConnectionProgress | null | Promise<SshConnectionProgress | null>
  respond(owner: number, id: unknown, answer: unknown): void | Promise<void>
  open(owner: number, options: SshOpenOptions, signal: AbortSignal): Promise<SshConnection>
  dispose(): Promise<void>
}
export type { SshTunnelOptions }
