import { randomUUID } from 'node:crypto'
import { invokeHost } from './native-host-request.js'
import type { SshConnection, SshConnectionService } from './ssh-connections.js'
import type { SshConnectionProgress, SshOpenOptions } from './ssh-types.js'
import type { SshConversationDeletionResult, SshPluginResult } from './ssh-plugin-management.js'
import type { PackageProgressSnapshot } from './package-progress.js'
import type { CoreProfileSnapshot } from './core-profile.js'

type Carrier = { fetch(request: Request): Promise<Response> }

/** SSH stays in the existing Node Host; Electron owns windows and transient prompt display. */
export class NativeSshConnections implements SshConnectionService {
  private readonly pending = new Map<number, { host: Carrier; controller: AbortController; task: Promise<SshConnection> }>()
  private readonly tunnels = new Map<SshConnection, Carrier>()
  private stopping = false
  constructor(private readonly currentHost: () => Carrier, private readonly changed: (owner: number) => void) {}

  async status(owner: number): Promise<SshConnectionProgress | null> {
    const pending = this.pending.get(owner)
    return pending ? await invokeHost(pending.host, undefined, 'rove:ssh:status', owner) as SshConnectionProgress | null : null
  }

  async respond(owner: number, id: unknown, answer: unknown) {
    const pending = this.pending.get(owner)
    if (!pending) throw new Error('This SSH question is no longer active.')
    await invokeHost(pending.host, undefined, 'rove:ssh:answer', owner, id, answer)
  }

  open(owner: number, options: SshOpenOptions, signal: AbortSignal) {
    if (this.stopping) throw new Error('SSH connections are closing.')
    if (this.pending.has(owner)) throw new Error('An SSH connection is already being opened in this window.')
    const host = this.currentHost(), controller = new AbortController()
    const task = this.openOne(host, owner, options, AbortSignal.any([signal, controller.signal]))
    const pending = { host, controller, task }
    this.pending.set(owner, pending)
    void task.finally(() => { if (this.pending.get(owner) === pending) this.pending.delete(owner); this.changed(owner) }).catch(() => undefined)
    return task
  }

  private async openOne(host: Carrier, owner: number, options: SshOpenOptions, signal: AbortSignal): Promise<SshConnection> {
    const id = randomUUID()
    const carrier = { fetch: (request: Request) => host.fetch(new Request(request, { signal })) }
    let closing: Promise<void> | undefined, failure = 'The SSH connection closed.'
    const closeHost = () => closing ??= invokeHost(host, undefined, 'rove:ssh:close', owner, id).then(() => undefined)
    try {
      signal.throwIfAborted()
      const result = await invokeHost(carrier, undefined, 'rove:ssh:open', owner, id, options) as SshConnection & { managedPlugins: boolean }
      signal.throwIfAborted()
      const done = invokeHost(host, undefined, 'rove:ssh:wait', owner, id).then(message => { failure = String(message) }, error => {
        failure = error instanceof Error ? error.message : String(error)
      })
      const tunnel: SshConnection = { ...result, done, error: () => failure,
        close: async () => { try { await closeHost() } finally { this.tunnels.delete(tunnel) } },
      }
      if (result.managedPlugins) {
        const adopt = (answer: SshPluginResult) => {
          if (tunnel.startupError === undefined && answer.running) {
            tunnel.options = answer.options; tunnel.origin = answer.origin; tunnel.loginUrl = answer.loginUrl
          }
        }
        const call = async (channel: string, signal: AbortSignal, ...args: unknown[]) => {
          const carrier = { fetch: (request: Request) => host.fetch(new Request(request, { signal })) }
          const answer = await invokeHost(carrier, undefined, channel, owner, id, ...args) as SshPluginResult
          adopt(answer)
          return answer
        }
        tunnel.plugins = {
          list: signal => call('rove:ssh:plugins:list', signal),
          readProfile: async signal => {
            const carrier = { fetch: (request: Request) => host.fetch(new Request(request, { signal })) }
            return await invokeHost(carrier, undefined, 'rove:ssh:profile:read', owner, id) as CoreProfileSnapshot
          },
          mutate: (mutation, expected, signal) => call('rove:ssh:plugins:mutate', signal, mutation, expected),
          addArchive: (path, expectedName, expected, signal) => call('rove:ssh:plugins:archive', signal, path, expectedName, expected),
          deleteConversation: async (review, expected, signal) => {
            const carrier = { fetch: (request: Request) => host.fetch(new Request(request, { signal })) }
            const answer = await invokeHost(carrier, undefined, 'rove:ssh:conversation:delete', owner, id, review, expected) as SshConversationDeletionResult
            adopt(answer.host)
            return answer
          },
          progress: async () => await invokeHost(host, undefined, 'rove:ssh:plugins:progress', owner, id) as PackageProgressSnapshot | null,
        }
      }
      this.tunnels.set(tunnel, host)
      return tunnel
    } catch (error) {
      // The original pipe may already be closed after Host shutdown.
      await closeHost().catch(() => undefined)
      throw error
    }
  }

  async dispose() {
    this.stopping = true
    try {
      for (const pending of this.pending.values()) pending.controller.abort()
      await Promise.allSettled([...this.pending.values()].map(pending => pending.task))
      await Promise.allSettled([...this.tunnels.keys()].map(tunnel => tunnel.close()))
    } finally {
      // An updater failure can resume this same desktop after draining its connections.
      this.stopping = false
    }
  }

  /** Retire forwards before the original desktop transaction replaces their local Node Host. */
  async releaseHost(host: Carrier) {
    const pending = [...this.pending.values()].filter(pending => pending.host === host)
    for (const entry of pending) entry.controller.abort()
    await Promise.allSettled(pending.map(entry => entry.task))
    const results = await Promise.allSettled([...this.tunnels].filter(([, owner]) => owner === host).map(([tunnel]) => tunnel.close()))
    const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
    if (errors.length) throw new AggregateError(errors, 'Some SSH connections could not finish closing before Host restart.')
  }
}
