import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-settings'
import { fullyQualifiedWorkspacePath } from '@deepseek-ai/dsh-workspace/paths'
import { DesktopCredentials } from './credentials.js'
import { RemoteHostClient } from './remote-host-client.js'
import type { SavedRemoteConnection, SavedConnectionsSnapshot, SaveRemoteConnection } from './saved-connection-types.js'
import { readSshTunnelOptions, type SshTunnelOptions } from './ssh-types.js'

const namespace = 'rove-connections'
const identifier = /^connection-[a-f0-9-]{36}$/
const ref = (id: string) => credentialRef(`ROVE_${id.replaceAll('-', '_').toUpperCase()}_SESSION`)
type Location = { workspace: string; sessionId?: string; partition: string; ssh?: SshTunnelOptions }

/** Saved native connections use the same revisioned Settings and encrypted credentials as model profiles. */
export class SavedConnections {
  private readonly scope
  private readonly credentials: DesktopCredentials
  private tail: Promise<unknown> = Promise.resolve()
  private readonly errors = new Map<string, string>()

  constructor(private readonly ctx: Context, private readonly changed: () => void) {
    this.credentials = ctx.credentials as DesktopCredentials
    const schema: z<{ clientId?: string; connections: Record<string, SavedRemoteConnection> }> = z.object({ clientId: z.string(), connections: z.dict(z.object({
      id: z.string().required(), name: z.string().required(), origin: z.string().required(), hostname: z.string().required(),
      hostWorkspace: z.string().required(), workspace: z.string().required(), sessionId: z.string(), instanceId: z.string().required(),
      partition: z.string().required(), rememberSignIn: z.boolean().required(), openOnStartup: z.boolean().required(),
      ssh: z.union([z.const(undefined), z.object({ destination: z.string().required(), configFile: z.string(), identityFile: z.string(), remotePort: z.number().required(), localPort: z.number().required(), project: z.string() })]),
    })).default({}) })
    this.scope = ctx.settings.register(namespace, schema, { validate: value => {
      if (value.clientId !== undefined && !/^[a-f0-9-]{36}$/.test(value.clientId)) throw new Error('Invalid saved desktop identity.')
      for (const [id, row] of Object.entries(value.connections)) {
        const url = new URL(row.origin)
        if (!identifier.test(id) || row.id !== id || !row.name.trim() || row.name.length > 100
          || url.origin !== row.origin || url.username || url.password
          || !(url.protocol === 'https:' || url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
          || !fullyQualifiedWorkspacePath(row.hostWorkspace) || !fullyQualifiedWorkspacePath(row.workspace)
          || !/^persist:rove-remote-[a-f0-9]{64}$/.test(row.partition)
          || !row.hostname || !row.instanceId || row.openOnStartup && !row.rememberSignIn && !row.ssh?.project) throw new Error('Invalid saved remote connection.')
        if (row.ssh) {
          const ssh = readSshTunnelOptions(row.ssh)
          if (row.origin !== `http://127.0.0.1:${ssh.localPort}` || ssh.project !== undefined && ssh.project !== row.hostWorkspace
            || Object.keys(row.ssh).some(key => !['destination', 'configFile', 'identityFile', 'remotePort', 'localPort', 'project'].includes(key))) throw new Error('Invalid saved SSH forwarding metadata.')
        }
        if (Object.keys(row).some(key => !['id', 'name', 'origin', 'hostname', 'hostWorkspace', 'workspace', 'sessionId', 'instanceId', 'partition', 'rememberSignIn', 'openOnStartup', 'ssh'].includes(key))) {
          throw new Error('Connection preferences may only contain public metadata.')
        }
      }
    } })
    ctx.effect(() => this.scope.watch(changed))
    ctx.effect(() => () => this.tail.then(() => undefined))
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.tail.then(work)
    this.tail = operation.catch(() => undefined)
    return operation
  }
  private revision() { return this.ctx.settings.describe().find(row => row.ns === namespace)!.revision }
  /** Retain remote presentation ownership across native windows and application restarts. */
  clientId(): Promise<string> {
    return this.serial(async () => {
      const existing = this.scope.get().clientId
      if (existing) return existing
      const id = randomUUID()
      await this.ctx.settings.mutate(namespace, [{ op: 'set', path: ['clientId'], value: id }], this.revision())
      return id
    })
  }
  private checkRevision(value: number) {
    if (!Number.isSafeInteger(value) || value !== this.revision()) throw new Error('Saved connections changed. Reload before saving changes.')
  }
  get(id: string): SavedRemoteConnection {
    if (typeof id !== 'string' || !identifier.test(id) || !Object.hasOwn(this.scope.get().connections, id)) throw new Error('This saved connection no longer exists.')
    return structuredClone(this.scope.get().connections[id]!)
  }
  startup() { return Object.values(this.scope.get().connections).filter(row => row.openOnStartup).map(row => row.id) }
  setStartup(id: string, enabled: boolean, revision: number) {
    return this.serial(async () => {
      this.checkRevision(revision)
      const current = this.get(id)
      if (typeof enabled !== 'boolean' || enabled && !current.rememberSignIn && !current.ssh?.project) throw new Error('Save sign-in before enabling automatic opening.')
      await this.ctx.settings.mutate(namespace, [{ op: 'set', path: ['connections', id, 'openOnStartup'], value: enabled }], revision)
    })
  }
  failure(id: string, error?: unknown) {
    if (error === undefined) this.errors.delete(id)
    else this.errors.set(id, error instanceof Error ? error.message : String(error))
    this.changed()
  }
  async snapshot(): Promise<SavedConnectionsSnapshot> {
    const revision = this.revision(), rows = structuredClone(Object.values(this.scope.get().connections))
    const connections = await Promise.all(rows.map(async row => {
      try { return { ...row, hasSignIn: row.rememberSignIn && (await this.credentials.describe(ref(row.id))).configured, error: this.errors.get(row.id) } }
      catch { return { ...row, hasSignIn: false, error: 'Could not read saved sign-in. Enter a current Host sign-in URL.' } }
    }))
    return { revision, connections: connections.sort((a, b) => a.name.localeCompare(b.name)), storage: this.credentials.availability() }
  }
  async connect(id: string, input: string | undefined, signal: AbortSignal) {
    const saved = this.get(id)
    const client = input ? await RemoteHostClient.connect(input, { signal })
      : saved.rememberSignIn ? await RemoteHostClient.restore(saved.origin, this.credentials, ref(id), { signal })
        : undefined
    if (!client) throw new Error('Enter the current Host sign-in URL to open this connection.')
    if (client.info.hostname !== saved.hostname || client.info.workspace !== saved.hostWorkspace) {
      client.disconnect()
      throw new Error('This address belongs to a different Host workspace. Create a new connection for it.')
    }
    return { saved, client }
  }
  save(client: RemoteHostClient, location: Location, input: SaveRemoteConnection, id?: string) {
    return this.serial(async () => {
      if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 100
        || typeof input.rememberSignIn !== 'boolean' || typeof input.openOnStartup !== 'boolean') throw new Error('Enter a connection name and choose its sign-in preferences.')
      this.checkRevision(input.revision)
      if (input.openOnStartup && !input.rememberSignIn && !location.ssh?.project) throw new Error('Save sign-in before enabling automatic opening.')
      if (input.rememberSignIn && !this.credentials.availability().available) throw new Error('Unlock system credential storage before saving sign-in. You can save this connection without sign-in.')
      const existing = id ? this.get(id) : Object.values(this.scope.get().connections).find(row => row.partition === location.partition)
      const key = existing?.id ?? `connection-${randomUUID()}`
      const row: SavedRemoteConnection = { id: key, name: input.name.trim(), origin: client.origin, hostname: client.info.hostname,
        hostWorkspace: client.info.workspace, instanceId: client.info.instanceId, workspace: location.workspace, partition: location.partition,
        ...(location.sessionId ? { sessionId: location.sessionId } : {}), ...(location.ssh ? { ssh: readSshTunnelOptions(location.ssh) } : {}), rememberSignIn: input.rememberSignIn, openOnStartup: input.openOnStartup }
      await this.ctx.settings.mutate(namespace, [{ op: 'set', path: ['connections', key], value: row }], input.revision)
      try {
        if (row.rememberSignIn) await client.saveAuthentication(this.credentials, ref(key))
        else await this.credentials.unset(ref(key))
        this.failure(key)
      } catch { this.failure(key, new Error('Connection saved, but sign-in storage could not be updated. Unlock system storage and save again.')) }
      return key
    })
  }
  /** Preserve the selected project and original browser partition across address changes and restarts. */
  remember(id: string, client: RemoteHostClient, location: Location, refreshSignIn = false) {
    return this.serial(async () => {
      const current = this.get(id)
      const row = { ...current, origin: client.origin, instanceId: client.info.instanceId, workspace: location.workspace, partition: location.partition }
      if (location.ssh) row.ssh = readSshTunnelOptions(location.ssh)
      if (location.sessionId) row.sessionId = location.sessionId
      else delete row.sessionId
      await this.ctx.settings.mutate(namespace, [{ op: 'set', path: ['connections', id], value: row }], this.revision())
      try {
        if (refreshSignIn && row.rememberSignIn) await client.saveAuthentication(this.credentials, ref(id))
        if (refreshSignIn) this.failure(id)
      } catch { this.failure(id, new Error('Connected, but the new sign-in could not be saved. Unlock system storage and save this connection again.')) }
    })
  }
  remove(id: string, revision: number) {
    return this.serial(async () => {
      this.checkRevision(revision); this.get(id)
      // A failed credential removal keeps an actionable connection entry for retry.
      await this.credentials.unset(ref(id))
      await this.ctx.settings.mutate(namespace, [{ op: 'unset', path: ['connections', id] }], revision)
      this.failure(id)
    })
  }
}
