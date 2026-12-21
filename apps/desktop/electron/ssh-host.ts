import type { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import { SshConnections, type SshConnection } from './ssh-connections.js'
import { readSshOpenOptions } from './ssh-types.js'
import { readRemotePluginMutation, remoteConversationDeletionRequest } from './remote-plugin-types.js'

type Route = (args: unknown[], signal: AbortSignal) => unknown

/** Local desktop-pipe operations only; remote Hosts do not register these routes. */
export function registerSshHost(routes: Map<string, Route>, subprocess: SubprocessRuntime, changed: (owner: number) => void, packageDirectory?: string) {
  const service = new SshConnections(subprocess, changed, packageDirectory)
  const connections = new Map<string, { owner: number; controller: AbortController; opening: Promise<SshConnection> }>()
  const identity = (owner: unknown, id: unknown) => {
    if (!Number.isSafeInteger(owner) || Number(owner) < 1 || typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid SSH connection owner.')
    return { owner: owner as number, id }
  }
  routes.set('rove:ssh:status', ([owner]) => service.status(Number(owner)))
  // JSON arrays carry an omitted native answer as null.
  routes.set('rove:ssh:answer', ([owner, id, answer]) => service.respond(Number(owner), id, answer === null ? undefined : answer))
  routes.set('rove:ssh:open', async ([ownerInput, idInput, input], signal) => {
    const { owner, id } = identity(ownerInput, idInput)
    if (connections.has(id)) throw new Error('The SSH connection already exists.')
    const options = readSshOpenOptions(input)
    const controller = new AbortController()
    const opening = service.open(owner, options, AbortSignal.any([signal, controller.signal]))
    const entry = { owner, controller, opening }
    connections.set(id, entry)
    try {
      const tunnel = await opening
      if (signal.aborted || controller.signal.aborted) {
        await tunnel.close()
        throw new Error('SSH connection cancelled.')
      }
      return { options: tunnel.options, origin: tunnel.origin, startupError: tunnel.startupError,
        managedPlugins: Boolean(tunnel.plugins), ...(tunnel.loginUrl ? { loginUrl: tunnel.loginUrl } : {}) }
    } catch (error) { connections.delete(id); throw error }
  })
  routes.set('rove:ssh:wait', async ([owner, id], signal) => {
    const key = identity(owner, id), entry = connections.get(key.id)
    if (!entry || entry.owner !== key.owner) throw new Error('The SSH connection is closed.')
    const tunnel = await entry.opening
    signal.throwIfAborted()
    let cancel!: () => void
    const cancelled = new Promise<never>((_, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
    })
    try { await Promise.race([tunnel.done, cancelled]); return tunnel.error() }
    finally { signal.removeEventListener('abort', cancel) }
  })
  routes.set('rove:ssh:close', async ([owner, id]) => {
    const key = identity(owner, id), entry = connections.get(key.id)
    if (!entry) return
    if (entry.owner !== key.owner) throw new Error('The SSH connection belongs to another window.')
    entry.controller.abort()
    const tunnel = await entry.opening.catch(() => undefined)
    try { await tunnel?.close() } finally { connections.delete(key.id) }
  })
  const management = async (owner: unknown, id: unknown) => {
    const key = identity(owner, id), entry = connections.get(key.id)
    if (!entry || entry.owner !== key.owner) throw new Error('The SSH connection is closed or belongs to another window.')
    const connection = await entry.opening
    if (!connection.plugins) throw new Error('Plugin management requires a managed SSH project.')
    return connection.plugins
  }
  const instance = (value: unknown) => {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'string' || !value || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('Invalid remote Host identity.')
    return value
  }
  routes.set('rove:ssh:plugins:list', async ([owner, id], signal) => (await management(owner, id)).list(signal))
  routes.set('rove:ssh:profile:read', async ([owner, id], signal) => (await management(owner, id)).readProfile(signal))
  routes.set('rove:ssh:plugins:progress', async ([owner, id]) => (await management(owner, id)).progress())
  routes.set('rove:ssh:plugins:mutate', async ([owner, id, mutation, expected], signal) =>
    (await management(owner, id)).mutate(readRemotePluginMutation(mutation), instance(expected), signal))
  routes.set('rove:ssh:plugins:archive', async ([owner, id, path, expectedName, expected], signal) => {
    if (typeof path !== 'string' || expectedName !== null && expectedName !== undefined && typeof expectedName !== 'string') throw new Error('Choose a local plugin package.')
    return (await management(owner, id)).addArchive(path, expectedName == null ? undefined : expectedName as string, instance(expected), signal)
  })
  routes.set('rove:ssh:conversation:delete', async ([owner, id, review, expectedInstanceId], signal) => {
    const request = remoteConversationDeletionRequest.parse({ review, expectedInstanceId })
    return (await management(owner, id)).deleteConversation(request.review, request.expectedInstanceId, signal)
  })
  return async () => {
    for (const entry of connections.values()) entry.controller.abort()
    try { await service.dispose() } finally { connections.clear() }
  }
}
