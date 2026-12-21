import { posix } from 'node:path'
import { Readable } from 'node:stream'
import { readPluginArchive } from '@rove/harness-desktop/project-manager'
import { desktopApplicationVersion, readRemoteHostInfo } from './remote-host-info.js'
import { readCoreProfileSnapshot, remoteProfileMessageLimit, type RemotePluginMutation, type RemotePluginResult, type RemoteConversationDeletionRequest, type RemoteConversationDeletionResult } from './remote-plugin-types.js'
import type { CoreProfileSnapshot } from './core-profile.js'
import type { ManagedSshProject } from './ssh-provision.js'
import type { openSshSession } from './ssh-tunnel.js'
import type { SshOpenOptions, SshTunnelOptions } from './ssh-types.js'
import { sshHostUrl } from './ssh-types.js'
import { PackageProgress, type PackageProgressSnapshot } from './package-progress.js'
import { executeHostInstaller } from './ssh-host-installer.js'

export type SshPluginResult = RemotePluginResult & (
  | { running: true; options: SshTunnelOptions; origin: string; loginUrl: string }
  | { running: false; options: SshOpenOptions; origin?: undefined }
)
export type SshConversationDeletionResult = Omit<RemoteConversationDeletionResult, 'host'> & { host: SshPluginResult }

/** Management stays on the authenticated master while the original transaction restarts HTTP. */
export interface SshPluginManagement {
  list(signal: AbortSignal): Promise<SshPluginResult>
  readProfile(signal: AbortSignal): Promise<CoreProfileSnapshot>
  mutate(mutation: RemotePluginMutation, expectedInstanceId: string | undefined, signal: AbortSignal): Promise<SshPluginResult>
  addArchive(path: string, expectedName: string | undefined, expectedInstanceId: string | undefined, signal: AbortSignal): Promise<SshPluginResult>
  deleteConversation(review: RemoteConversationDeletionRequest['review'], expectedInstanceId: string, signal: AbortSignal): Promise<SshConversationDeletionResult>
  progress(): PackageProgressSnapshot | null | Promise<PackageProgressSnapshot | null>
}

const uploadArchive = String.raw`set -eu
umask 077
rove_stage=$(mktemp -d "$3/.plugin-upload.XXXXXX")
trap 'rm -rf "$rove_stage"' EXIT
trap 'exit 1' HUP INT TERM
cat > "$rove_stage/plugin.tgz"
# Once the archive is complete, the original installer owns transaction completion.
trap '' HUP INT TERM
"$1" -e 'const input = JSON.parse(process.argv[1]); input.mutation.path = process.argv[2]; process.stdout.write(JSON.stringify(input))' "$4" "$rove_stage/plugin.tgz" | "$1" "$2"
`

function readResult(stdout: string): RemotePluginResult {
  let input: unknown
  try { input = JSON.parse(stdout.trim()) }
  catch { throw new Error('The remote package manager did not return a result. Refresh to inspect the installed packages.') }
  if (!input || typeof input !== 'object') throw new Error('The remote package result is invalid.')
  const plugins: unknown = Reflect.get(input, 'plugins'), running: unknown = Reflect.get(input, 'running')
  if (!Array.isArray(plugins) || typeof running !== 'boolean') throw new Error('The remote plugin inventory is invalid.')
  const inventory = plugins.map((value: unknown) => {
    if (!value || typeof value !== 'object') throw new Error('The remote plugin inventory is invalid.')
    const name: unknown = Reflect.get(value, 'name'), version: unknown = Reflect.get(value, 'version'), archive: unknown = Reflect.get(value, 'archive')
    if (typeof name !== 'string' || typeof version !== 'string' || archive !== undefined && typeof archive !== 'string') throw new Error('The remote plugin inventory is invalid.')
    return { name, version, ...(archive === undefined ? {} : { archive }) }
  })
  const value = Reflect.get(input, 'profile')
  const profile = value === undefined ? {} : { profile: readCoreProfileSnapshot(value) }
  if (!running) return { plugins: inventory, running, ...profile }
  const info = readRemoteHostInfo(Reflect.get(input, 'info')), loginUrl: unknown = Reflect.get(input, 'loginUrl')
  if (typeof loginUrl !== 'string') throw new Error('The remote package manager did not return its running Host.')
  return { plugins: inventory, running, info, loginUrl, ...profile }
}

/** Uses the original installer; owns only SSH transport, progress and replacement port forwarding. */
export function createSshPluginManagement(session: Awaited<ReturnType<typeof openSshSession>>, project: ManagedSshProject,
  options: SshOpenOptions, initial?: Awaited<ReturnType<Awaited<ReturnType<typeof openSshSession>>['forward']>>): SshPluginManagement {
  let forward = initial, changing = false, released = false
  let reading: Promise<SshPluginResult> | undefined
  let readingProfile: Promise<CoreProfileSnapshot> | undefined
  let readTail: Promise<unknown> = Promise.resolve()
  const progress = new PackageProgress()
  const node = posix.join(project.runtime, 'runtime/node/node'), bootstrap = posix.join(project.runtime, 'install.mjs')

  async function connectResult(stdout: string, signal: AbortSignal): Promise<SshPluginResult> {
    const result = readResult(stdout)
    if (result.running) {
      if (result.info!.applicationVersion !== desktopApplicationVersion || result.info!.workspace !== project.workspace) throw new Error('The remote package result belongs to a different application or project.')
      const url = sshHostUrl(result.loginUrl!)
      const remotePort = Number(url.port || '80')
      if (!forward || released || remotePort !== forward.options.remotePort) {
        if (forward && !released) { await forward.releaseForward(signal); released = true }
        forward = await session.forward(remotePort, forward?.options.localPort ?? options.localPort, signal)
        released = false
      }
      url.port = String(forward.options.localPort)
      return { ...result, running: true, loginUrl: url.href, options: { ...forward.options, project: project.workspace }, origin: forward.origin }
    }
    return { ...result, running: false, options: { ...options, project: project.workspace } }
  }

  async function execute(mutation: RemotePluginMutation | undefined, expectedInstanceId: string | undefined,
    signal: AbortSignal, archive?: Buffer): Promise<SshPluginResult> {
    if (mutation) progress.beginMutation(mutation)
    try {
      const request = JSON.stringify({ ...project, action: mutation ? 'plugins-mutate' : 'plugins-list', expectedInstanceId, mutation })
      if (mutation) progress.phase('installing')
      const observe = mutation ? (text: string) => { progress.append(text) } : undefined
      const output = archive
        ? await executeHostInstaller(session, ['sh', '-c', uploadArchive, 'rove-plugin-upload', node, bootstrap, project.home, request], Readable.from([archive]), signal, observe)
        : await executeHostInstaller(session, [node, bootstrap], request, signal, observe, mutation?.type === 'profile-refresh' ? remoteProfileMessageLimit : undefined)
      const result = await connectResult(output.stdout, signal)
      if (mutation) progress.finish()
      return result
    } catch (error) {
      if (mutation) { progress.finish(error); throw new Error(progress.read()!.error) }
      throw error
    }
  }

  async function change<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
    if (changing) throw new Error('A remote package operation is already in progress.')
    changing = true
    try {
      // Inventory and profile reads share the original installation lock.
      await readTail.catch(() => undefined)
      signal.throwIfAborted()
      return await operation()
    } finally { changing = false }
  }

  function read<T>(operation: () => Promise<T>): Promise<T> {
    const task = readTail.catch(() => undefined).then(operation)
    readTail = task
    return task
  }

  return {
    list(signal) {
      if (changing) return Promise.reject(new Error('A remote package operation is already in progress.'))
      return reading ??= read(() => execute(undefined, undefined, signal)).finally(() => { reading = undefined })
    },
    readProfile(signal) {
      if (changing) return Promise.reject(new Error('A remote package operation is already in progress.'))
      return readingProfile ??= read(async () => {
        const request = JSON.stringify({ ...project, action: 'profile-read' })
        const output = await executeHostInstaller(session, [node, bootstrap], request, signal, undefined, remoteProfileMessageLimit)
        const result: unknown = JSON.parse(output.stdout)
        return readCoreProfileSnapshot(result && typeof result === 'object' ? Reflect.get(result, 'profile') : undefined)
      }).finally(() => { readingProfile = undefined })
    },
    mutate: (mutation, expected, signal) => change(signal, () => execute(mutation, expected, signal)),
    async addArchive(path, expectedName, expected, signal) {
      // Snapshot through the same inspector used by the local original installer.
      const archive = await readPluginArchive(path)
      if (expectedName && archive.name !== expectedName) throw new Error(`Choose an archive for ${expectedName}.`)
      signal.throwIfAborted()
      return change(signal, () => execute({ type: 'plugin-archive', path: '/pending-upload', expectedName }, expected, signal, archive.bytes))
    },
    deleteConversation: (review, expectedInstanceId, signal) => change(signal, async () => {
      progress.beginMessage('Delete conversation')
      try {
        const request = JSON.stringify({ ...project, action: 'conversation-delete', expectedInstanceId, review })
        const output = await executeHostInstaller(session, [node, bootstrap], request, signal, text => progress.append(text))
        const result: unknown = JSON.parse(output.stdout)
        if (!result || typeof result !== 'object' || typeof Reflect.get(result, 'deleted') !== 'boolean') throw new Error('The remote deletion result is invalid. Reconnect to inspect its conversations.')
        const deleted = Reflect.get(result, 'deleted') as boolean, warning: unknown = Reflect.get(result, 'warning')
        if (warning !== undefined && typeof warning !== 'string') throw new Error('The remote deletion result is invalid. Reconnect to inspect its conversations.')
        const host = await connectResult(JSON.stringify(Reflect.get(result, 'host')), signal)
        progress.finish()
        return { deleted, ...(warning === undefined ? {} : { warning }), host }
      } catch (error) {
        progress.finish(error)
        throw new Error(progress.read()!.error)
      }
    }),
    progress: () => progress.read(),
  }
}
