import { nativeT } from './locale.js'
import type { Translate } from '@rove/runtime/i18n'
import { app, BrowserWindow, dialog, session, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { desktopIcon } from './brand.js'
import { join, normalize } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { serveDesktopAsset } from '@rove/harness-desktop/static-assets'
import { RemoteHostClient, RemoteHostConnectionError } from './remote-host-client.js'
import { invokeHost } from './native-host-request.js'
import { downloadModulePackage } from './download-module-package.js'
import { downloadWorkspaceFile, remoteFileReader } from './download-workspace-file.js'
import type { FileDownloadState } from './file-download-types.js'
import { readSshTarget, readSshProject, readSshOpenOptions, sshHostUrl, type SshOpenOptions, type SshTunnelOptions } from './ssh-types.js'
import type { SshForwardConnection, SshRepairConnection, SshConnectionService } from './ssh-connections.js'
import { RemoteWindowCleanup } from './remote-window-cleanup.js'
import { drainClientPage } from './client-drain.js'
import { invokeChannels, sendChannels } from './host-channels.js'
import type { NativeClientAddress } from './client-address.js'
import type { NativeConnectionStatus } from './connection-types.js'
import type { SavedConnections } from './saved-connections.js'
import type { SaveRemoteConnection } from './saved-connection-types.js'
import type { PendingRemoteWindow } from './remote-window-cleanup.js'
import type { RemotePluginMutation } from './remote-plugin-types.js'
import type { SshPluginManagement, SshPluginResult } from './ssh-plugin-management.js'
import { CoreProfileEditor, type CoreProfileDraft, type CoreProfileSnapshot } from './core-profile.js'
import type { PackageProgressSnapshot } from './package-progress.js'
import type { DesktopPluginRecord } from '@rove/harness-desktop/project-manager'
import { assertConversationDeletionReview } from '@rove/runtime/application-data'
import type { reviewDesktopConversationDeletion } from './conversation-deletion-review.js'

const rendererUrl = 'rove-plugin://app/index.html'
const preparationCancelled = 'Connection cancelled. An installation already started may finish remotely; reconnect to continue.'
type NativeEvent = IpcMainEvent | IpcMainInvokeEvent
interface RemoteWindow {
  window: BrowserWindow
  client: RemoteHostClient
  windowId: string
  clientId: string
  partition: string
  savedId?: string
  pageId?: string
  workspace: string
  sessionId?: string
  stalePages: Set<string>
  phase: 'connecting' | 'connected' | 'disconnected'
  error?: string
  notice?: string
  noticeKey?: Extract<NativeConnectionStatus, { kind: 'remote' }>['noticeKey']
  events?: AbortController
  activation?: AbortController
  remembering: Promise<unknown>
  downloads: Map<AbortController, Promise<unknown> | undefined>
  fileDownload?: { controller: AbortController; state: FileDownloadState }
  ssh?: SshTunnelOptions
  tunnel?: SshForwardConnection
  closing?: Promise<void>
  closed?: boolean
  pluginOperation?: Promise<void>
}

interface RemotePluginManager {
  id: number | string
  ownerId: number
  presentation(t: Translate): { title: string; description: string }
  list(): Promise<readonly DesktopPluginRecord[]>
  progress(): PackageProgressSnapshot | null | Promise<PackageProgressSnapshot | null>
  mutate(mutation: RemotePluginMutation): Promise<void>
  addArchive(path: string, expectedName?: string): Promise<void>
  profile: {
    read(): Promise<CoreProfileDraft>
    reload(): Promise<CoreProfileDraft>
    edit(revision: unknown, source: unknown): void
    apply(revision: unknown, source: unknown): Promise<CoreProfileDraft>
  }
}
interface RemotePluginRepair {
  id: string
  ownerId: number
  owner: BrowserWindow
  request: SshOpenOptions
  connection: SshRepairConnection
  closed(): void
  operation?: Promise<void>
}

/** Native windows using the original Rove renderer with a distinct remote Host and browser profile. */
export class RemoteWorkspaceWindows {
  private readonly windows = new Map<number, RemoteWindow>()
  private readonly partitions = new Map<string, RemoteWindow>()
  private readonly attempts = new Map<number, AbortController>()
  private readonly closures = new Set<Promise<void>>()
  private readonly retries = new Map<string, { controller: AbortController; task: Promise<void> }>()
  private cleanupStore?: RemoteWindowCleanup
  private stopping = false
  private saved?: SavedConnections
  private ssh?: SshConnectionService
  private restoration?: { controller: AbortController; task: Promise<void> }
  private readonly repairs = new Map<number, RemotePluginRepair>()
  private readonly profileDrafts = new Map<string, CoreProfileEditor>()
  private readonly profileReads = new Map<string, Promise<CoreProfileDraft>>()
  private openRepair?: (target: RemotePluginManager) => void
  private closePluginManager?: (id: RemotePluginManager['id']) => void

  constructor(private readonly rendererDirectory: string, private readonly preload: string,
    private readonly translate: (owner: number) => Translate = () => nativeT,
    private readonly background: () => string = () => '#0d0f10') {}

  has(id: number): boolean { return this.windows.has(id) }

  canManagePlugins(id: number): boolean {
    const record = this.windows.get(id)
    return this.repairs.has(id) || Boolean(record?.tunnel?.plugins && !record.closing)
  }

  configurePluginManagement(open: (target: RemotePluginManager) => void, close: (id: RemotePluginManager['id']) => void) {
    this.openRepair = open; this.closePluginManager = close
  }

  private forgetRepair(repair: RemotePluginRepair) {
    if (this.repairs.get(repair.ownerId) === repair) this.repairs.delete(repair.ownerId)
    repair.owner.removeListener('closed', repair.closed)
  }

  private async retireRepair(repair: RemotePluginRepair) {
    this.forgetRepair(repair)
    await repair.operation?.catch(() => undefined)
    this.closePluginManager?.(repair.id)
    await repair.connection.close()
  }

  /** Keep only a verified original installer reachable when its HTTP Host cannot start. */
  private async openSsh(parent: BrowserWindow, options: SshOpenOptions, signal: AbortSignal): Promise<SshForwardConnection> {
    const t = this.translate(parent.webContents.id)
    const owner = parent.webContents.id, previous = this.repairs.get(owner)
    if (previous) {
      if (JSON.stringify(previous.request) === JSON.stringify(options)) {
        const result = await previous.connection.plugins.list(signal)
        if (result.running) {
          signal.throwIfAborted()
          this.forgetRepair(previous); this.closePluginManager?.(previous.id)
          return { ...previous.connection, startupError: undefined, options: result.options, origin: result.origin, loginUrl: result.loginUrl }
        }
      }
      await this.retireRepair(previous)
    }
    const connection = await this.ssh!.open(owner, options, signal)
    if (connection.startupError === undefined) return connection
    if (signal.aborted || parent.isDestroyed()) { await connection.close(); throw new Error(t("Connection cancelled.")) }
    const repair: RemotePluginRepair = { id: randomUUID(), ownerId: owner, owner: parent, request: options, connection,
      closed: () => {
        const task = this.retireRepair(repair)
        this.closures.add(task)
        void task.catch(error => console.error('Remote plugin repair cleanup:', error)).finally(() => this.closures.delete(task))
      },
    }
    this.repairs.set(owner, repair)
    const remote = this.windows.get(owner)
    if (remote) remote.noticeKey = 'Repair the installed plugins in Remote Plugins, then reconnect this project.'
    parent.once('closed', repair.closed)
    void connection.done.then(() => {
      if (this.repairs.get(owner) === repair) return this.retireRepair(repair)
    }).catch(error => console.error('Remote plugin repair connection:', error))
    this.openRepair?.(this.pluginManager(owner))
    throw new Error(t('{error}\nUse Remote Plugins to repair the installed packages, then reconnect this project.', { error: connection.startupError }))
  }

  private repairManager(repair: RemotePluginRepair): RemotePluginManager {
    const t = this.translate(repair.ownerId)
    const management = () => {
      if (this.repairs.get(repair.ownerId) !== repair) throw new Error(t("This remote plugin repair connection is closed. Reconnect the project."))
      return repair.connection.plugins
    }
    const change = (operation: (expected: string | undefined, signal: AbortSignal) => Promise<SshPluginResult>) => {
      management()
      if (repair.operation || this.attempts.has(repair.ownerId)) throw new Error(t("Wait for the current remote operation to finish."))
      const task = Promise.resolve().then(async () => {
        const signal = AbortSignal.timeout(30 * 60 * 1000), current = await management().list(signal)
        await operation(current.running ? current.info!.instanceId : undefined, signal)
      })
      repair.operation = task
      void task.finally(() => { if (repair.operation === task) repair.operation = undefined }).catch(() => undefined)
      return task
    }
    return { id: repair.id, ownerId: repair.ownerId, presentation: t => ({ title: t("Remote Plugins — {value1}", { value1: repair.connection.options.destination }),
      description: t("SSH project: {value1}\n\nThe Host could not start. Update, replace or remove the plugin that needs repair, or correct the core configuration. Changes affect every workspace on this Host. After a successful repair, close this window and reconnect the project. Saved modules and conversation history remain available.", { value1: repair.connection.options.project }),
      }),
      list: async () => (await management().list(AbortSignal.timeout(60000))).plugins,
      progress: () => management().progress(),
      mutate: mutation => change((expected, signal) => management().mutate(mutation, expected, signal)),
      addArchive: (path, expectedName) => change((expected, signal) => management().addArchive(path, expectedName, expected, signal)),
      profile: this.profileManager(t, repair.connection.options, management, change),
    }
  }

  /** A trusted native management window addresses this project, never the local profile. */
  pluginManager(id: number): RemotePluginManager {
    const t = this.translate(id)
    const repair = this.repairs.get(id)
    if (repair) return this.repairManager(repair)
    const record = this.windows.get(id)
    if (!record || !this.canManagePlugins(id)) throw new Error(t("Connect an SSH project before managing its remote plugins."))
    const management = () => {
      if (record.closed || record.closing || !record.tunnel?.plugins) throw new Error(t("Reconnect the SSH project before managing its plugins."))
      return record.tunnel.plugins
    }
    return {
      id, ownerId: id,
      presentation: t => ({ title: t("Remote Plugins — {value1}", { value1: record.client.info.hostname }),
      description: t("SSH project: {value1}\n\nChanges affect every workspace on this remote Host. They restart it, close its terminals and background jobs, and discard unsaved temporary plugins. Conversation history and saved modules remain available.", { value1: record.ssh!.project! }),
      }),
      list: async () => (await management().list(AbortSignal.timeout(60000))).plugins,
      progress: () => {
        if (record.closed || !record.tunnel?.plugins) throw new Error(t("Reconnect the SSH project before managing its plugins."))
        // Progress is a local snapshot and stays readable while closure drains
        // the admitted operation. Mutations still require an open workspace.
        return record.tunnel.plugins.progress()
      },
      mutate: (mutation: RemotePluginMutation) => this.changePlugins(record, (expected, signal) => management().mutate(mutation, expected, signal)),
      addArchive: (path: string, expectedName?: string) => this.changePlugins(record, (expected, signal) => management().addArchive(path, expectedName, expected, signal)),
      profile: this.profileManager(t, record.ssh!, management, operation => this.changePlugins(record, operation)),
    }
  }

  /** Drafts belong to the SSH project for the desktop lifetime, independently of Host and window lifetimes. */
  private profileManager(t: Translate, options: SshOpenOptions, management: () => SshPluginManagement,
    change: (operation: (expected: string | undefined, signal: AbortSignal) => Promise<SshPluginResult>) => Promise<void>): RemotePluginManager['profile'] {
    const target = readSshTarget(options)
    const key = JSON.stringify([target.destination, target.configFile && normalize(target.configFile),
      target.identityFile && normalize(target.identityFile), options.project])
    const adopt = (snapshot: CoreProfileSnapshot) => {
      const editor = new CoreProfileEditor('', snapshot, t)
      this.profileDrafts.set(key, editor)
      return editor.read()
    }
    const load = () => {
      const owner = management()
      let task = this.profileReads.get(key)
      if (!task) {
        task = owner.readProfile(AbortSignal.timeout(60000)).then(snapshot => {
          if (management() !== owner) throw new Error(t("The SSH connection changed. Reopen the configuration editor."))
          return adopt(snapshot)
        }).finally(() => { if (this.profileReads.get(key) === task) this.profileReads.delete(key) })
        this.profileReads.set(key, task)
      }
      return task
    }
    const edit = (revision: unknown, source: unknown) => {
      management()
      if (this.profileReads.has(key)) throw new Error(t("Wait for the saved configuration to finish loading."))
      const editor = this.profileDrafts.get(key)
      if (!editor) throw new Error(t("Load the saved configuration before editing it."))
      editor.edit(revision, source)
      return editor.read()
    }
    return {
      read: async () => { management(); return this.profileDrafts.get(key)?.read() ?? load() },
      reload: load,
      edit,
      apply: async (revision, source) => {
        const draft = edit(revision, source)
        await change(async (expected, signal) => {
          const result = await management().mutate({ type: 'profile-refresh', revision: draft.revision, source: draft.draft }, expected, signal)
          if (!result.profile) throw new Error(t("The remote Host did not return the applied configuration. Reload the saved configuration to inspect it."))
          adopt(result.profile)
          return result
        })
        return this.profileDrafts.get(key)!.read()
      },
    }
  }

  private changePlugins(record: RemoteWindow, operation: (expected: string, signal: AbortSignal) => Promise<SshPluginResult>,
    confirm?: () => Promise<boolean>): Promise<void> {
    const t = this.translate(record.window.webContents.id)
    if (record.pluginOperation || this.attempts.has(record.window.webContents.id) || record.phase !== 'connected' || record.closing) throw new Error(t("Reconnect and finish the current remote operation before changing the Host."))
    const task = Promise.resolve().then(async () => {
      const signal = AbortSignal.timeout(30 * 60 * 1000), previous = record.client
      const state = await invokeHost(previous, undefined, 'rove:activity') as { agentBusy: boolean }
      if (state.agentBusy) throw new Error(t("Finish or cancel all remote agent tasks before changing plugins, core configuration or conversation history."))
      await record.remembering
      if (confirm && !await confirm()) return
      record.window.webContents.send('rove:runtime:changing', true)
      let detached = false
      try {
        await drainClientPage(record.window.webContents)
        await this.releasePage(record, signal)
        record.events?.abort(); previous.disconnect()
        record.phase = 'connecting'; record.error = undefined; record.notice = undefined; record.noticeKey = undefined; this.changed(record)
        detached = true
        let result: SshPluginResult | undefined, failure: unknown
        try { result = await operation(previous.info.instanceId, signal) }
        catch (error) { failure = error }
        // A rejected candidate may have restarted the previous Host on a new port.
        try {
          result ??= await record.tunnel!.plugins!.list(signal)
          if (!result.running || !result.loginUrl) throw new Error(t("The remote Host is stopped. Reconnect the SSH project to start it again."))
          record.client = await RemoteHostClient.connect(result.loginUrl, { signal })
          record.ssh = result.options
          record.noticeKey = record.client.info.instanceId !== previous.info.instanceId ? 'The remote Host restarted. Restored terminals start new shells.' : undefined
          await this.activate(record, signal)
          if (!record.closing && !record.window.isDestroyed()) await this.load(record, signal)
          await this.rememberSaved(record, true)
        } catch (error) {
          record.phase = 'connecting'
          record.error = error instanceof Error ? error.message : String(error)
          throw failure ? new AggregateError([failure, error], t('{error}\nCould not reconnect the remote workspace: {reason}', { error: failure instanceof Error ? failure.message : String(failure), reason: record.error })) : error
        }
        if (failure) throw failure
      } catch (error) {
        // A failed drain may already have unmounted the original Client. Use the
        // existing recovery page instead of leaving an apparently connected blank window.
        if (!detached) record.phase = 'connecting'
        throw error
      }
    })
    record.pluginOperation = task
    void task.catch(error => {
      if (record.phase !== 'connected') {
        record.pluginOperation = undefined
        this.lost(record, error)
      }
    }).finally(() => { if (record.pluginOperation === task) record.pluginOperation = undefined }).catch(() => undefined)
    return task
  }

  private async deleteConversation(record: RemoteWindow, id: unknown) {
    const t = this.translate(record.window.webContents.id)
    if (typeof id !== 'string' || !id || id.length > 1024 || /[\u0000-\u001f\u007f]/.test(id)) throw new Error('Invalid session identifier')
    if (!record.tunnel?.plugins) throw new Error(t("Permanent deletion requires a managed SSH project so Rove can restart the remote Host. Connect using SSH project preparation."))
    const management = record.tunnel.plugins
    let reviewed: Awaited<ReturnType<typeof reviewDesktopConversationDeletion>>, deleted = false, warning: string | undefined
    await this.changePlugins(record, async (expected, signal) => {
      const result = await management.deleteConversation({ sessionId: id, revision: reviewed.review.revision }, expected, signal)
      deleted = result.deleted; warning = result.warning
      return result.host
    }, async () => {
      reviewed = await invokeHost(record.client, undefined, 'rove:sessions:deletion-review', id) as typeof reviewed
      const children = reviewed.review.entries.length - 1
      const answer = await dialog.showMessageBox(record.window, {
        type: 'warning', title: t("Delete remote conversation"), message: t("Permanently delete “{value1}”?", { value1: reviewed.title }),
        detail: t("Remote Host: {value1}\nProject: {value2}\nConversation: {value3}\n{consequences}\n\nThis removes their stored history, search entries and drafts. Shared attachments, saved modules, copies in other conversations and external backups remain. This cannot be undone.\n\nRove will restart this remote Host, closing its terminals and background jobs and discarding temporary plugins and queued messages. Save your layout before continuing.", { value1: record.client.info.hostname, value2: record.workspace, value3: id, consequences: t("Dependent child conversations to delete: {children}. Independent branches to keep: {branches}.", { children, branches: reviewed.review.retainedBranches.length }) }),
        buttons: [t("Delete and restart"), t("Cancel")], defaultId: 1, cancelId: 1, noLink: true,
      })
      if (answer.response !== 0 || record.closing || this.stopping) return false
      const current = await invokeHost(record.client, undefined, 'rove:sessions:deletion-review', id) as typeof reviewed
      if (current.dataHome !== reviewed.dataHome) throw new Error(t("The application data directory changed. Review the deletion again."))
      assertConversationDeletionReview(reviewed.review, current.review)
      return true
    })
    if (warning) { record.notice = warning; record.noticeKey = undefined; this.changed(record) }
    return { deleted }
  }

  configureSaved(saved: SavedConnections) { this.saved = saved }
  configureSsh(ssh: SshConnectionService) { this.ssh = ssh }
  sshProgress(owner: number) { return this.ssh?.status(owner) ?? null }
  answerSsh(owner: number, id: unknown, answer: unknown) { return this.ssh!.respond(owner, id, answer) }
  savedSnapshot() { return this.saved!.snapshot() }
  restoringSaved() { return this.restoration !== undefined }
  setSavedStartup(id: string, enabled: boolean, revision: number) { return this.saved!.setStartup(id, enabled, revision) }
  async save(event: NativeEvent, input: SaveRemoteConnection) {
    const t = this.translate(event.sender.id)
    const record = this.owner(event)
    if (record.phase !== 'connected' || record.closing) throw new Error(t("Reconnect before saving this connection."))
    await record.remembering
    record.savedId = await this.saved!.save(record.client, record, input, record.savedId)
    this.cleanupChanged()
  }
  async forget(id: string, revision: number) {
    await this.saved!.remove(id, revision)
    for (const record of this.windows.values()) if (record.savedId === id) record.savedId = undefined
    this.cleanupChanged()
  }
  restoreSaved(parent: BrowserWindow): Promise<void> {
    if (this.restoration) return this.restoration.task
    const controller = new AbortController()
    const task = (async () => {
      for (const id of this.saved!.startup()) {
        if (controller.signal.aborted || this.stopping || parent.isDestroyed()) break
        if (!this.saved!.startup().includes(id)) continue
        try { await this.connect(undefined, parent, id, controller.signal) }
        catch (error) { this.saved!.failure(id, error) }
      }
    })().finally(() => { if (this.restoration?.controller === controller) this.restoration = undefined; this.cleanupChanged() })
    this.restoration = { controller, task }
    this.cleanupChanged()
    return task
  }
  async forgetCleanup(parent: BrowserWindow, input: PendingRemoteWindow) {
    const t = this.translate(parent.webContents.id)
    if (!input || typeof input !== 'object') throw new Error(t("Choose a pending cleanup entry."))
    const row = (await this.pendingCleanup()).find(row => Object.entries(row).every(([key, value]) => Reflect.get(input, key) === value))
    if (!row) throw new Error(t("This cleanup entry has already changed. Refresh the connection list."))
    const answer = await dialog.showMessageBox(parent, { type: 'warning', title: t("Forget pending remote cleanup?"),
      message: t("Stop retrying cleanup on {value1}?", { value1: row.hostname }), detail: t("{value1}\n{value2}\n\nThis only removes the reminder. Any surviving terminals on that Host must be closed there.", { value1: row.workspace, value2: row.origin }),
      buttons: [t("Keep pending"), t("Forget cleanup")], defaultId: 0, cancelId: 0, noLink: true })
    if (answer.response !== 1) return
    await this.cleanup().forget(row)
    if (!(await this.pendingCleanup()).some(value => value.origin === row.origin && value.instanceId === row.instanceId)) {
      const retry = this.retries.get(`${row.origin}/${row.instanceId}`)
      retry?.controller.abort()
      await retry?.task
    }
    this.cleanupChanged()
  }

  private cleanup() {
    return this.cleanupStore ??= new RemoteWindowCleanup(join(app.getPath('userData'), 'remote-window-cleanup.json'), row =>
      [...this.windows.values()].some(record => record.windowId === row.windowId && record.client.info.instanceId === row.instanceId
        && !record.closing && !record.closed && !record.window.isDestroyed()))
  }
  pendingCleanup() { return this.cleanup().list() }
  private cleanupChanged() {
    for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send('rove:connections:changed')
  }

  private owner(event: NativeEvent): RemoteWindow {
    const record = this.windows.get(event.sender.id)
    if (!record || record.window.isDestroyed() || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== rendererUrl) {
      throw new Error('Untrusted remote workspace renderer')
    }
    return record
  }

  status(event: NativeEvent): NativeConnectionStatus {
    const record = this.owner(event)
    return { kind: 'remote', phase: record.phase, origin: record.client.origin, hostname: record.client.info.hostname,
      workspace: record.workspace, savedId: record.savedId, error: record.error, notice: record.noticeKey ? this.translate(event.sender.id)(record.noticeKey) : record.notice, noticeKey: record.noticeKey, ssh: record.ssh, stopSupported: record.client.info.stopSupported,
      conversationDeletionSupported: Boolean(record.tunnel?.plugins) }
  }

  cancel(senderId: number): void {
    this.attempts.get(senderId)?.abort()
    if (!this.windows.has(senderId)) this.restoration?.controller.abort()
  }

  private attempt(senderId: number) {
    const t = this.translate(senderId)
    if (this.stopping) throw new Error(t("Rove is closing."))
    if (this.windows.get(senderId)?.pluginOperation || this.repairs.get(senderId)?.operation) throw new Error(t("Wait for the remote plugin operation to finish."))
    if (this.attempts.has(senderId)) throw new Error(t("A connection is already in progress."))
    const controller = new AbortController()
    this.attempts.set(senderId, controller)
    return controller
  }

  async connect(input: unknown, parent: BrowserWindow, savedId?: string, startupSignal?: AbortSignal, sshTarget?: unknown, project?: unknown): Promise<void> {
    const t = this.translate(parent.webContents.id)
    if (savedId ? input !== undefined && typeof input !== 'string' : typeof input !== 'string') throw new Error(t("Enter a Rove Host sign-in URL."))
    const sender = parent.webContents.id, controller = this.attempt(sender)
    let client: RemoteHostClient | undefined
    let record: RemoteWindow | undefined
    let tunnel: SshForwardConnection | undefined
    let managedProject: string | undefined
    const cancel = () => controller.abort()
    parent.once('closed', cancel)
    startupSignal?.addEventListener('abort', cancel, { once: true })
    if (startupSignal?.aborted) cancel()
    try {
      const savedOptions = savedId ? this.saved!.get(savedId) : undefined
      const existingSaved = savedId && [...this.windows.values()].find(row => row.savedId === savedId)
      if (existingSaved) {
        existingSaved.window.show(); existingSaved.window.focus()
        if (existingSaved.phase !== 'connected') throw new Error(t("This Host already has a window. Reconnect from that window."))
        return
      }
      const target = sshTarget === undefined ? savedOptions?.ssh : readSshTarget(sshTarget)
      managedProject = project === undefined ? savedOptions?.ssh?.project : readSshProject(project)
      if (managedProject && !target) throw new Error(t("Choose an SSH destination for this project."))
      const signal = startupSignal ? AbortSignal.any([controller.signal, startupSignal, AbortSignal.timeout(managedProject ? 30 * 60 * 1000 : target ? 120000 : 15000)]) : controller.signal
      if (target) {
        if (managedProject) {
          tunnel = await this.openSsh(parent, { ...target, project: managedProject, localPort: savedOptions?.ssh?.localPort }, signal)
          input = tunnel.loginUrl
        } else {
          const url = typeof input === 'string' && input ? sshHostUrl(input) : undefined
          const remotePort = url ? Number(url.port || '80') : savedOptions!.ssh!.remotePort
          tunnel = await this.openSsh(parent, { ...target, project: undefined, remotePort, localPort: savedOptions?.ssh?.localPort }, signal)
          if (url) { url.port = String(tunnel.options.localPort); input = url.href }
        }
      }
      const restored = savedId ? await this.saved!.connect(savedId, input as string | undefined, signal) : undefined
      client = restored?.client ?? await RemoteHostClient.connect(input as string, { signal })
      await this.cleanup().flush(client, signal, restored?.saved.origin)
      this.cleanupChanged()
      const existing = [...this.windows.values()].find(row => row.client.info.instanceId === client!.info.instanceId)
      if (existing) {
        await tunnel?.close()
        client.disconnect(); existing.window.show(); existing.window.focus()
        if (existing.phase !== 'connected') throw new Error(t("This Host already has a window. Reconnect from that window."))
        return
      }
      const partition = restored?.saved.partition ?? 'persist:rove-remote-' + createHash('sha256').update(JSON.stringify(tunnel?.options.project
        ? ['ssh-project', target, client.info.workspace] : [client.origin, client.info.hostname, client.info.workspace])).digest('hex')
      const previousWindow = this.partitions.get(partition)
      if (previousWindow) {
        client.disconnect(); previousWindow.window.show(); previousWindow.window.focus()
        throw new Error(t("This Host workspace already has a window. Enter the current sign-in URL in that window to reconnect."))
      }
      const browser = session.fromPartition(partition)
      if (!await browser.protocol.isProtocolHandled('rove-plugin')) {
        browser.protocol.handle('rove-plugin', request => this.resource(partition, request))
      }
      controller.signal.throwIfAborted()
      if (savedId) this.saved!.get(savedId)
      if (!this.saved) throw new Error(t("Desktop connection settings are unavailable."))
      const clientId = await this.saved.clientId()
      signal.throwIfAborted()
      const window = new BrowserWindow({ autoHideMenuBar: true, width: 1440, height: 900, minWidth: 980, minHeight: 620, icon: desktopIcon, backgroundColor: this.background(),
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: this.preload, partition, additionalArguments: ['--rove-remote-workspace'] },
      })
      record = { window, client, windowId: randomUUID(), clientId, partition, savedId, workspace: restored?.saved.workspace ?? client.info.workspace,
        sessionId: restored?.saved.sessionId, stalePages: new Set(), phase: 'connecting', remembering: Promise.resolve(), downloads: new Map(), ssh: tunnel?.options, tunnel }
      if (tunnel) this.watchTunnel(record, tunnel)
      if (restored && restored.saved.instanceId !== client.info.instanceId) record.noticeKey = 'The remote Host restarted. Restored terminals start new shells.'
      record.activation = controller
      this.windows.set(window.webContents.id, record)
      this.partitions.set(partition, record)
      this.attach(record, partition)
      // Persist ownership before the renderer can create remote resources.
      // The existing close operation retires it after normal or interrupted exit.
      await this.cleanup().remember(client, record.windowId)
      signal.throwIfAborted()
      await Promise.all([this.load(record, signal), this.activate(record, signal)])
      signal.throwIfAborted()
      await this.rememberSaved(record, true)
    } catch (error) {
      const cancelled = controller.signal.aborted
      if (record && cancelled && record.phase !== 'disconnected') await this.close(record)
      else if (record) this.lost(record, error)
      else { client?.disconnect(); await tunnel?.close() }
      if (savedId) this.saved!.failure(savedId, cancelled ? new Error(t("Connection cancelled.")) : error)
      throw cancelled ? new Error(record?.error ?? (managedProject ? t(preparationCancelled) : t('Connection cancelled.'))) : error
    } finally {
      parent.removeListener('closed', cancel)
      startupSignal?.removeEventListener('abort', cancel)
      if (record?.activation === controller) record.activation = undefined
      this.attempts.delete(sender)
    }
  }

  private async rememberSaved(record: RemoteWindow, refreshSignIn = false) {
    if (!record.savedId) return
    try { await this.saved!.remember(record.savedId, record.client, record, refreshSignIn) }
    catch (error) { this.saved!.failure(record.savedId, error) }
  }

  private address(record: RemoteWindow, pageId = record.pageId): NativeClientAddress | undefined {
    return pageId ? { windowId: record.windowId, pageId, clientId: record.clientId, selection: { workspace: record.workspace, sessionId: record.sessionId } } : undefined
  }

  private async invoke(record: RemoteWindow, channel: string, args: unknown[] = [], address = this.address(record)) {
    const t = this.translate(record.window.webContents.id)
    if (record.closing && !channel.startsWith('rove:remote:')) throw new Error(t("The remote window is closing."))
    if (record.phase !== 'connected') {
      if (channel === 'rove:remote:close') return
      throw new Error(record.error ?? t("The remote Host is disconnected. Reconnect to continue."))
    }
    try { return await invokeHost(record.client, address, channel, ...args) }
    catch (error) {
      if (error instanceof RemoteHostConnectionError && ['connection', 'authentication'].includes(error.kind)) this.lost(record, error)
      throw error
    }
  }

  private async activate(record: RemoteWindow, signal: AbortSignal) {
    const client = record.client
    const carrier = { fetch: (request: Request) => client.fetch(new Request(request, { signal })) }
    for (const pageId of record.stalePages) {
      await invokeHost(carrier, this.address(record, pageId), 'rove:release-page')
      record.stalePages.delete(pageId)
    }
    await invokeHost(carrier, undefined, 'rove:host:activate')
    if (record.sessionId && (await invokeHost(carrier, undefined, 'rove:sessions:deleted') as string[]).includes(record.sessionId)) {
      // A deletion may commit even when its SSH reply is interrupted. The
      // original committed marker also protects subsequent manual reconnection.
      record.sessionId = await invokeHost(carrier, undefined, 'rove:workspace:select', record.workspace) as string | undefined
    }
    if (record.sessionId) {
      await invokeHost(carrier, undefined, 'rove:workspace:select', record.workspace, record.sessionId)
    } else {
      const id = await invokeHost(carrier, undefined, 'rove:sessions:current') as string | null
      if (id) {
        const location = await invokeHost(carrier, undefined, 'rove:sessions:location', id) as { workspace: string; sessionId: string }
        record.workspace = location.workspace; record.sessionId = location.sessionId
      }
    }
    await invokeHost(carrier, undefined, 'rove:workspaces:remember', record.workspace, record.sessionId)
    signal.throwIfAborted()
    record.phase = 'connected'; record.error = undefined
    this.title(record)
    record.events?.abort()
    const controller = record.events = new AbortController()
    void this.watch(record, controller.signal).catch(error => { if (!controller.signal.aborted) this.lost(record, error) })
    this.changed(record)
  }

  private async watch(record: RemoteWindow, signal: AbortSignal) {
    const t = this.translate(record.window.webContents.id)
    const response = await record.client.fetch(new Request('http://rove/events', { signal }))
    if (!response.ok || !response.body) throw new Error(t('The remote event connection is unavailable.'))
    const reader = response.body.getReader(), decoder = new TextDecoder()
    let pending = ''
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) throw new Error(t("The remote Host connection ended. Reconnect to continue."))
        pending += decoder.decode(next.value, { stream: true })
        let end: number
        while ((end = pending.indexOf('\n')) !== -1) {
          const message = JSON.parse(pending.slice(0, end)) as { channel: string; payload: unknown }
          pending = pending.slice(end + 1)
          if (record.window.isDestroyed()) return
          if (message.channel === 'rove:module:views') {
            const projection = message.payload as { workspace: string; views: unknown[] }
            if (projection.workspace === record.workspace) record.window.webContents.send(message.channel, projection.views)
          } else record.window.webContents.send(message.channel, message.payload)
        }
      }
    } finally { reader.releaseLock() }
  }

  private changed(record: RemoteWindow) { if (!record.window.isDestroyed()) record.window.webContents.send('rove:connections:changed') }
  private watchTunnel(record: RemoteWindow, tunnel: SshForwardConnection) {
    void tunnel.done.then(() => {
      if (record.tunnel === tunnel && !record.closing && !record.closed) this.lost(record, new Error(tunnel.error()))
    })
  }
  private title(record: RemoteWindow) { if (!record.window.isDestroyed()) record.window.setTitle(`Rove — ${record.client.info.hostname} · ${record.workspace}`) }

  private lost(record: RemoteWindow, error?: unknown) {
    if (record.pluginOperation) {
      record.error = error instanceof Error ? error.message : error === undefined ? undefined : String(error)
      return
    }
    if (record.closed || record.closing || record.phase === 'disconnected') return
    record.activation?.abort()
    for (const download of record.downloads.keys()) download.abort()
    if (record.pageId) record.stalePages.add(record.pageId)
    record.pageId = undefined
    record.phase = 'disconnected'
    record.error = error instanceof Error ? error.message : error === undefined ? undefined : String(error)
    record.events?.abort(); record.client.disconnect(); this.changed(record)
    void record.tunnel?.close().catch(error => console.error('SSH cleanup:', error instanceof Error ? error.message : String(error)))
    if (!record.window.isDestroyed()) record.window.webContents.reload()
  }

  private async releasePage(record: RemoteWindow, signal?: AbortSignal) {
    for (const download of record.downloads.keys()) download.abort()
    const pageId = record.pageId
    record.pageId = undefined
    if (!pageId) return
    record.stalePages.add(pageId)
    if (record.phase === 'connected') {
      const carrier = signal ? { fetch: (request: Request) => record.client.fetch(new Request(request, { signal })) } : record.client
      await invokeHost(carrier, this.address(record, pageId), 'rove:release-page')
      record.stalePages.delete(pageId)
    }
  }

  async disconnect(event: NativeEvent): Promise<void> {
    const record = this.owner(event), sender = event.sender.id, controller = this.attempt(sender)
    try { await this.releasePage(record, controller.signal) }
    finally {
      this.attempts.delete(sender)
      const tunnel = record.tunnel; record.tunnel = undefined
      try { await tunnel?.close() } finally { this.lost(record) }
    }
  }

  async stopHost(event: NativeEvent): Promise<void> {
    const t = this.translate(event.sender.id)
    const record = this.owner(event), client = record.client
    if (record.phase !== 'connected' || !client.info.stopSupported) throw new Error(t("Reconnect to a Host that supports remote shutdown."))
    const answer = await dialog.showMessageBox(record.window, { type: 'warning', message: t("Stop this remote Host?"),
      detail: t("{value1}\n{value2}\n\nThis stops its Agents, terminals, plugins and background jobs. Saved source and conversation history remain. Disconnect instead to leave remote work running.", { value1: client.info.hostname, value2: client.info.workspace }),
      buttons: [t("Stop remote Host"), t("Cancel")], defaultId: 1, cancelId: 1, noLink: true })
    if (answer.response !== 0) return
    if (record.client !== client || record.phase !== 'connected' || record.closing) throw new Error(t("The connection changed. Review the current Host before stopping it."))
    const sender = event.sender.id, controller = this.attempt(sender)
    record.events?.abort()
    try {
      await client.stop(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      this.lost(record, new Error(record.ssh?.project ? t('Shutdown requested. Reconnect to start this project’s Host again.') : t('Shutdown requested. Reconnect after this Host starts again.')))
    } catch (error) { this.lost(record, error); throw error }
    finally { this.attempts.delete(sender) }
  }

  async reconnect(event: NativeEvent, input?: unknown, freshConversation = false): Promise<void> {
    const t = this.translate(event.sender.id)
    const record = this.owner(event), sender = event.sender.id, controller = this.attempt(sender)
    if (input !== undefined && typeof input !== 'string') { this.attempts.delete(sender); throw new Error(t("Enter a Rove Host sign-in URL.")) }
    const previous = record.client
    record.activation = controller
    try {
      if (record.closing) throw new Error(t("The remote window is closing."))
      await this.releasePage(record, controller.signal)
      record.phase = 'connecting'; record.error = undefined; record.notice = undefined; record.noticeKey = undefined; this.changed(record)
      record.events?.abort(); previous.disconnect()
      if (record.ssh) {
        const previousTunnel = record.tunnel; record.tunnel = undefined
        await previousTunnel?.close()
        const url = !record.ssh.project && typeof input === 'string' && input ? sshHostUrl(input) : undefined
        record.tunnel = await this.openSsh(record.window, readSshOpenOptions({ ...record.ssh, remotePort: url ? Number(url.port || '80') : record.ssh.remotePort }), controller.signal)
        record.ssh = record.tunnel.options
        this.watchTunnel(record, record.tunnel)
        if (record.ssh.project) input = record.tunnel.loginUrl
        else if (url) { url.port = String(record.ssh.localPort); input = url.href }
      }
      const client = typeof input === 'string' && input ? await RemoteHostClient.connect(input, { signal: controller.signal }) : await previous.reconnect({ signal: controller.signal })
      if (client.info.hostname !== previous.info.hostname || client.info.workspace !== previous.info.workspace) {
        client.disconnect()
        throw new Error(t("This address belongs to a different Host workspace. Open it in a new remote window."))
      }
      record.client = client
      await this.cleanup().flush(client, controller.signal, previous.origin)
      await this.cleanup().remember(client, record.windowId)
      this.cleanupChanged()
      if (client.info.instanceId !== previous.info.instanceId) record.noticeKey = 'The remote Host restarted. Restored terminals start new shells.'
      if (freshConversation) record.sessionId = undefined
      await this.activate(record, controller.signal)
      controller.signal.throwIfAborted()
      await this.load(record, controller.signal)
      await this.rememberSaved(record, Boolean(input))
    } catch (error) {
      const reason = controller.signal.aborted ? new Error(record.error ?? (record.ssh?.project ? t(preparationCancelled) : t('Connection cancelled. Reconnect to continue your remote work.'))) : error
      this.lost(record, reason); throw reason
    } finally { if (record.activation === controller) record.activation = undefined; this.attempts.delete(sender) }
  }

  private async load(record: RemoteWindow, signal: AbortSignal) {
    signal.throwIfAborted()
    let cancel!: () => void
    const interrupted = new Promise<never>((_resolve, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
    })
    try { await Promise.race([record.window.loadURL(rendererUrl), interrupted]) }
    finally { signal.removeEventListener('abort', cancel) }
  }

  private remember(record: RemoteWindow, id: unknown) {
    const t = this.translate(record.window.webContents.id)
    if (typeof id !== 'string' || !id) throw new Error(t("Choose a conversation."))
    const operation = record.remembering.then(async () => {
      const location = await this.invoke(record, 'rove:sessions:location', [id]) as { workspace: string; sessionId: string }
      record.workspace = location.workspace; record.sessionId = location.sessionId
      await this.invoke(record, 'rove:workspaces:remember', [record.workspace, id])
      await this.rememberSaved(record)
      this.title(record); this.changed(record)
      return id
    })
    record.remembering = operation.catch(() => undefined)
    return operation
  }

  async handle(channel: string, event: NativeEvent, args: unknown[]): Promise<unknown> {
    const t = this.translate(event.sender.id)
    const record = this.owner(event)
    switch (channel) {
      case 'rove:client:startup': return { pending: record.phase === 'connecting', stopping: Boolean(record.closing), progress: null }
      case 'rove:client:copy-startup': return
      case 'rove:client:retry': return this.reconnect(event, undefined, args[0] === true)
      case 'rove:client:quit': return this.close(record)
      case 'rove:client:boot':
        if (record.phase !== 'connected') throw new Error(record.error ?? t("The remote Host is disconnected. Reconnect to continue."))
        record.pageId ??= randomUUID()
        return this.invoke(record, channel)
      case 'rove:sessions:deleted': return this.invoke(record, channel)
      case 'rove:sessions:current': return record.sessionId ?? null
      case 'rove:sessions:remember': return this.remember(record, args[0])
      case 'rove:sessions:select': return this.remember(record, await this.invoke(record, channel, args))
      case 'rove:workspaces:list': return this.invoke(record, channel, [record.workspace])
      case 'rove:workspaces:prepare': return this.invoke(record, channel, args)
      case 'rove:workspaces:forget': return this.invoke(record, channel, [args[0], record.workspace])
      case 'rove:workspaces:reopen': {
        const target = await this.invoke(record, 'rove:workspaces:prepare', args) as { path: string; sessionId?: string }
        await this.releasePage(record)
        record.sessionId = await invokeHost(record.client, undefined, 'rove:workspace:select', target.path, target.sessionId) as string | undefined
        record.workspace = target.path
        await invokeHost(record.client, undefined, 'rove:workspaces:remember', record.workspace, record.sessionId)
        await this.rememberSaved(record)
        this.title(record); this.changed(record)
        await record.window.loadURL(rendererUrl)
        return { changed: true }
      }
      case 'rove:module:export': return this.exportModule(record, args)
      case 'rove:file:save': return this.saveFile(record, args)
      case 'rove:file:download-state': return record.fileDownload?.state ?? null
      case 'rove:file:cancel-download': record.fileDownload?.controller.abort(); return
      case 'rove:file:open-download': return this.openDownloadedFile(record)
      case 'rove:file:open':
      case 'rove:file:reveal': throw new Error(t("This path belongs to the remote Host. Open Files to browse and preview remote project files."))
      case 'rove:sessions:delete': return this.deleteConversation(record, args[0])
    }
    if (!(invokeChannels as readonly string[]).includes(channel) && !(sendChannels as readonly string[]).includes(channel)) {
      throw new Error(t("This native action belongs to this computer. Use the remote workspace settings and Files instead."))
    }
    if (!channel.startsWith('rove:remote:')) await record.remembering
    return this.invoke(record, channel, args)
  }

  private async resource(partition: string, request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.host !== 'app') return new Response('Unknown resource', { status: 404 })
    if (url.pathname === '/index.html' || url.pathname.startsWith('/assets/')) return serveDesktopAsset(request, this.rendererDirectory)
    const upload = url.pathname === '/api/session/uploadFileBinary'
    if (!url.pathname.startsWith('/plugins/') && !upload && !['/api/present.open', '/api/present.host', '/api/rove.media'].includes(url.pathname)) return new Response('Unknown resource', { status: 404 })
    const record = this.partitions.get(partition)
    if (!record || record.phase !== 'connected') return new Response('The remote Host is disconnected', { status: 503 })
    try {
      return await record.client.fetch(new Request(`http://rove${url.pathname}${url.search}`, { method: request.method, signal: request.signal, headers: request.headers,
        ...(upload && request.body ? { body: request.body, duplex: 'half' as const } : {}),
      }))
    } catch (error) {
      if (!request.signal.aborted) this.lost(record, error)
      return new Response('The remote Host resource is unavailable', { status: 503 })
    }
  }

  private attach(record: RemoteWindow, partition: string) {
    const t = this.translate(record.window.webContents.id)
    const window = record.window
    const contentsId = window.webContents.id
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) void shell.openExternal(url).catch(error => { record.error = String(error); this.changed(record) })
      return { action: 'deny' }
    })
    window.webContents.on('will-navigate', event => event.preventDefault())
    window.on('page-title-updated', event => { event.preventDefault(); this.title(record) })
    window.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace) void this.releasePage(record).catch(error => this.lost(record, error))
    })
    window.webContents.on('render-process-gone', () => this.lost(record, new Error(t('The remote interface stopped. Reconnect to restore its terminals and tasks.'))))
    window.on('close', event => { if (!record.closed) { event.preventDefault(); void this.close(record) } })
    window.on('closed', () => {
      this.attempts.get(contentsId)?.abort()
      this.windows.delete(contentsId)
      if (this.partitions.get(partition) === record) this.partitions.delete(partition)
      this.closePluginManager?.(contentsId)
      // A destroyed native window may bypass the cancellable close event.
      // Keep its carrier alive until the Host releases the original owners.
      if (!record.closed) void this.close(record)
    })
  }

  private close(record: RemoteWindow): Promise<void> {
    const t = this.translate(record.window.webContents.id)
    if (record.closing) return record.closing
    const closing = (async () => {
      await record.pluginOperation?.catch(() => undefined)
      record.activation?.abort()
      record.events?.abort()
      for (const download of record.downloads.keys()) download.abort()
      await Promise.allSettled(record.downloads.values())
      try { await this.cleanup().remember(record.client, record.windowId); this.cleanupChanged() }
      catch (error) {
        record.closing = undefined
        this.lost(record, new Error(t('Could not save pending remote cleanup. Keep this window open and retry closing.')))
        console.error('Saving remote window cleanup:', error instanceof Error ? error.message : String(error))
        return
      }
      let cleanupClient: RemoteHostClient | undefined
      try {
        if (record.phase === 'connected') {
          try { if (record.pageId && !record.window.isDestroyed()) await drainClientPage(record.window.webContents) }
          catch (error) { console.error('Remote Client drain:', error instanceof Error ? error.message : String(error)) }
        }
        const signal = AbortSignal.timeout(5000)
        cleanupClient = await record.client.reconnect({ signal })
        await this.cleanup().flush(cleanupClient, signal)
      } catch (error) {
        console.error('Remote window cleanup is pending:', error instanceof Error ? error.message : String(error))
        this.retryCleanup(record.client)
      }
      finally {
        cleanupClient?.disconnect()
        record.closed = true; record.events?.abort(); record.client.disconnect()
        try { await record.tunnel?.close() }
        finally {
          if (!record.window.isDestroyed()) record.window.destroy()
          this.cleanupChanged()
        }
      }
    })()
    record.closing = closing
    this.closures.add(closing)
    void closing.finally(() => this.closures.delete(closing)).catch(error => console.error('Remote window closure:', error instanceof Error ? error.message : String(error)))
    return closing
  }

  private retryCleanup(client: RemoteHostClient) {
    const key = client.origin + '/' + client.info.instanceId
    if (this.stopping || this.retries.has(key)) return
    const controller = new AbortController()
    const task = (async () => {
      try {
        for (;;) {
          await delay(5000, undefined, { signal: controller.signal })
          let connected: RemoteHostClient | undefined
          try {
            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
            connected = await client.reconnect({ signal })
            await this.cleanup().flush(connected, signal)
            this.cleanupChanged()
            return
          } catch (error) {
            if (controller.signal.aborted || error instanceof RemoteHostConnectionError && ['authentication', 'version'].includes(error.kind)) return
          } finally { connected?.disconnect() }
        }
      } catch (error) { if (!controller.signal.aborted) console.error('Remote cleanup retry:', error instanceof Error ? error.message : String(error)) }
      finally { this.retries.delete(key) }
    })()
    this.retries.set(key, { controller, task })
  }

  private async exportModule(record: RemoteWindow, args: unknown[]) {
    const t = this.translate(record.window.webContents.id)
    await record.remembering
    const [name, digest, options] = args as [string, string, { name: string; version: string }]
    if (typeof options?.name !== 'string' || typeof options.version !== 'string') throw new Error(t("Package name and version are required"))
    const address = this.address(record), client = record.client
    if (record.phase !== 'connected' || record.closing || !address) throw new Error(t("Reconnect to the remote workspace before exporting a module."))
    const controller = new AbortController()
    record.downloads.set(controller, undefined)
    try {
      const result = await dialog.showSaveDialog(record.window, { title: t("Export remote plugin to this computer"),
        defaultPath: join(app.getPath('downloads'), `${options.name.replace(/[^a-z0-9.-]/gi, '-')}-${options.version.replace(/[^a-z0-9.-]/gi, '-')}.tgz`),
        filters: [{ name: 'npm package', extensions: ['tgz'] }],
      })
      if (result.canceled || !result.filePath) return null
      controller.signal.throwIfAborted()
      if (record.phase !== 'connected' || record.client !== client || record.sessionId !== address.selection?.sessionId) {
        throw new Error(t("The remote workspace changed. Open export again."))
      }
      const downloading = downloadModulePackage(client, address, name, digest, options, result.filePath, controller.signal)
      record.downloads.set(controller, downloading)
      return await downloading
    } catch (error) {
      if (error instanceof RemoteHostConnectionError && ['connection', 'authentication'].includes(error.kind)) this.lost(record, error)
      if (controller.signal.aborted) throw new Error(t("Export cancelled because the remote workspace closed or disconnected. Any existing destination file was preserved."))
      throw error
    } finally { record.downloads.delete(controller) }
  }

  private fileChanged(record: RemoteWindow) {
    if (!record.window.isDestroyed()) record.window.webContents.send('rove:file:download-changed')
  }

  private async openDownloadedFile(record: RemoteWindow) {
    const t = this.translate(record.window.webContents.id)
    const download = record.fileDownload
    if (!download || download.state.phase !== 'saved' || !download.state.destination) throw new Error(t("Download a file before opening its local copy."))
    let error: string
    try { error = await shell.openPath(download.state.destination) }
    catch (cause) { error = cause instanceof Error ? cause.message : String(cause) }
    download.state = { ...download.state, opened: !error, error: error ? `Saved, but could not open the local copy: ${error}` : undefined }
    this.fileChanged(record)
  }

  private async saveFile(record: RemoteWindow, args: unknown[]) {
    const t = this.translate(record.window.webContents.id)
    await record.remembering
    const [sessionId, path, openAfterSaving] = args
    if (typeof sessionId !== 'string' || !sessionId || typeof path !== 'string' || !path.trim() || path.includes('\0') || typeof openAfterSaving !== 'boolean') {
      throw new Error(t("Choose a remote file to download."))
    }
    if (record.fileDownload && ['choosing', 'downloading'].includes(record.fileDownload.state.phase)) throw new Error(t("Finish or cancel the current download first."))
    const address = this.address(record), client = record.client
    if (record.phase !== 'connected' || record.closing || !address) throw new Error(t("Reconnect before downloading a file."))
    const controller = new AbortController()
    const download = record.fileDownload = { controller, state: { id: randomUUID(), source: path, sessionId, phase: 'choosing', received: 0 } as FileDownloadState }
    record.downloads.set(controller, undefined)
    this.fileChanged(record)
    const reader = remoteFileReader(client, address, sessionId, controller.signal)
    try {
      const checking = reader.stat(path)
      record.downloads.set(controller, checking)
      const source = await checking
      controller.signal.throwIfAborted()
      download.state = { ...download.state, source: source.absolutePath, total: source.bytes }
      this.fileChanged(record)
      // A native save dialog is cancelled by closing its owning window. It must
      // not keep that window's shutdown waiting for another user gesture.
      record.downloads.set(controller, undefined)
      const filename = source.absolutePath.replaceAll('\\', '/').split('/').at(-1) || 'download'
      const answer = await dialog.showSaveDialog(record.window, { title: openAfterSaving ? t("Save remote file and open local copy") : t("Save remote file to this computer"), defaultPath: join(app.getPath('downloads'), filename) })
      if (answer.canceled || !answer.filePath) { download.state = { ...download.state, phase: 'cancelled' }; return }
      controller.signal.throwIfAborted()
      if (record.client !== client || record.pageId !== address.pageId || record.phase !== 'connected') throw new Error(t("The remote workspace changed. Start the download again."))
      download.state = { ...download.state, phase: 'downloading' }
      this.fileChanged(record)
      const saving = downloadWorkspaceFile(reader, source, answer.filePath, controller.signal, received => {
        download.state = { ...download.state, received }; this.fileChanged(record)
      })
      record.downloads.set(controller, saving)
      await saving
      download.state = { ...download.state, phase: 'saved', destination: answer.filePath }
      if (openAfterSaving && !controller.signal.aborted && !record.window.isDestroyed()) await this.openDownloadedFile(record)
    } catch (error) {
      if (error instanceof RemoteHostConnectionError && ['connection', 'authentication'].includes(error.kind)) this.lost(record, error)
      download.state = { ...download.state, phase: controller.signal.aborted ? 'cancelled' : 'failed', error: controller.signal.aborted
        ? 'Download cancelled. Any previous destination file was preserved.' : error instanceof Error ? error.message : String(error) }
    } finally { record.downloads.delete(controller); this.fileChanged(record) }
  }

  /** Closing the desktop releases its windows; the independently owned remote Host keeps running. */
  async dispose(): Promise<void> {
    this.stopping = true
    try {
      this.restoration?.controller.abort()
      for (const attempt of this.attempts.values()) attempt.abort()
      await this.restoration?.task
      for (const retry of this.retries.values()) retry.controller.abort()
      await Promise.all([...this.retries.values()].map(retry => retry.task))
      await Promise.all([...this.windows.values()].map(record => this.close(record)))
      await Promise.all([...this.repairs.values()].map(repair => this.retireRepair(repair)))
      await Promise.all(this.closures)
      await this.ssh?.dispose()
    } finally { this.stopping = false }
  }
}
