import { readFile } from 'node:fs/promises'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { invokeHost } from './native-host-request.js'
import type { RemoteHostClient } from './remote-host-client.js'
type CleanupHost = Pick<RemoteHostClient, 'origin' | 'info' | 'fetch'>

export interface PendingRemoteWindow {
  origin: string
  hostname: string
  workspace: string
  instanceId: string
  windowId: string
}

/** Durable window identities become close intentions when their native owner is gone. */
export class RemoteWindowCleanup {
  private tail: Promise<unknown> = Promise.resolve()
  constructor(private readonly path: string, private readonly isActive: (row: PendingRemoteWindow) => boolean = () => false) {}

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work)
    this.tail = result.catch(() => undefined)
    return result
  }

  private async read(): Promise<PendingRemoteWindow[]> {
    let text: string
    try { text = await readFile(this.path, 'utf8') }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
    const data: unknown = JSON.parse(text)
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 || !('windows' in data) || !Array.isArray(data.windows)) {
      throw new Error('The pending remote-window cleanup file is invalid.')
    }
    return data.windows.map((row: unknown) => {
      const fields = ['origin', 'hostname', 'workspace', 'instanceId', 'windowId'] as const
      if (!row || typeof row !== 'object' || fields.some(key => typeof Reflect.get(row, key) !== 'string'
        || !Reflect.get(row, key) || /[\u0000-\u001f]/.test(Reflect.get(row, key)))) throw new Error('Invalid pending remote-window identity.')
      const value = Object.fromEntries(fields.map(key => [key, Reflect.get(row, key)])) as unknown as PendingRemoteWindow
      if (new URL(value.origin).origin !== value.origin || !/^[a-zA-Z0-9-]{1,100}$/.test(value.windowId)) throw new Error('Invalid pending remote-window address.')
      return value
    })
  }

  private write(windows: PendingRemoteWindow[]) {
    return writeFileAtomic(this.path, JSON.stringify({ version: 1, windows }, null, 2) + '\n', { mode: 0o600, dirMode: 0o700 })
  }

  list(): Promise<PendingRemoteWindow[]> {
    return this.serial(async () => (await this.read()).filter(row => !this.isActive(row)))
  }

  /** User-requested retirement does not send an operation to any Host. */
  forget(row: PendingRemoteWindow): Promise<void> {
    return this.serial(async () => this.write((await this.read()).filter(value => !this.same(value, row))))
  }

  remember(client: CleanupHost, windowId: string): Promise<void> {
    const row: PendingRemoteWindow = { origin: client.origin, hostname: client.info.hostname, workspace: client.info.workspace, instanceId: client.info.instanceId, windowId }
    return this.serial(async () => {
      const rows = await this.read()
      if (rows.some(value => this.same(value, row))) return
      // A changed SSH forwarding address can still name the same authenticated
      // process and window. Retain one record at its current reachable address.
      const index = rows.findIndex(value => value.instanceId === row.instanceId && value.windowId === row.windowId
        && value.hostname === row.hostname && value.workspace === row.workspace)
      if (index < 0) rows.push(row)
      else rows[index] = row
      await this.write(rows)
    })
  }

  private same(a: PendingRemoteWindow, b: PendingRemoteWindow) {
    return a.origin === b.origin && a.instanceId === b.instanceId && a.windowId === b.windowId
      && a.hostname === b.hostname && a.workspace === b.workspace
  }

  /** Only the authenticated original process can acknowledge its closed windows. */
  async flush(client: CleanupHost, signal: AbortSignal, previousOrigin?: string): Promise<void> {
    const rows = await this.list()
    const carrier = { fetch: (request: Request) => client.fetch(new Request(request, { signal })) }
    for (const row of rows) {
      if (row.origin !== client.origin && row.origin !== previousOrigin || row.hostname !== client.info.hostname || row.workspace !== client.info.workspace
        || row.instanceId !== client.info.instanceId) continue
      signal.throwIfAborted()
      await invokeHost(carrier, undefined, 'rove:close-window', row.windowId)
      await this.serial(async () => this.write((await this.read()).filter(value => !this.same(value, row))))
    }
  }
}
