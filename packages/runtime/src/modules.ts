import { cp, lstat, readdir, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Context, Service, FiberState, type Fiber, type Plugin } from '@deepseek-ai/cordis'
import { assertModuleName, parseManifest, templateManifest, templateSource, templateClientSource, type ModuleManifest, type CreateModuleInput } from './module-manifest.js'
import { moduleDirectory, moduleFile, moduleDigest } from './module-files.js'
import { ModuleDraftStore, draftDigest, draftInfo, parseProposal, validateModuleSource, type ModuleDraft, type ModuleOrigin, type ProposeModuleInput } from './module-drafts.js'
import { missingServices } from '@deepseek-ai/dsh-cordis-host-runner/lifecycle'
import { CordisDynamicPluginId, CordisDynamicPackageId, CordisDynamicPluginRunId, type DynamicCordisPluginInspection } from '@deepseek-ai/dsh-cordis-host-runner'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { SessionId } from '@deepseek-ai/dsh-session'
import { exportModulePackage, readModulePackage, validatePackageOptions, type InstalledModulePackage, type ModulePackageOptions } from './module-packages.js'
import { ModuleFileTransactions, type ModuleFileRecovery } from './module-transactions.js'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { ModuleSourceSnapshot } from './module-source.js'
export type { ModuleSourceSnapshot } from './module-source.js'

export type { ModuleManifest, CreateModuleInput, ModuleTemplate } from './module-manifest.js'
export type { ModuleDraft, ModuleDraftInfo, ProposeModuleInput } from './module-drafts.js'
export type { ModulePackageOptions, InstalledModulePackage } from './module-packages.js'
export interface ModuleRuntimeOptions { vmTimeoutMs?: number }
export type ModuleStatus = 'starting' | 'waiting' | 'awaiting-approval' | 'active' | 'disabled' | 'available' | 'error'
export interface RoveModule {
  name: string
  version: string
  description: string
  source: 'builtin' | 'local' | 'generated' | 'package'
  /** npm package identity, separate from the saved module's name. */
  packageName?: string
  displayName?: string
  /** Semantic icon id supplied by the module manifest and rendered by the host. */
  icon?: string
  status?: ModuleStatus
  manifestPath?: string
  capabilities?: string[]
  error?: string
  recovery?: string
  execution?: 'host' | 'client' | 'host-client'
  waitingFor?: string[]
  runId?: string
  revision?: string
  pluginId?: string
  /** Original Harness Agent that owns this workspace's live definition. */
  sessionId?: string
  packageId?: string
  hasClientHalf?: boolean
  unsavedChanges?: boolean
  /** Saved files changed while the loaded version was retained. */
  savedChanges?: boolean
  /** Workspace startup choice; changed saved bytes need a fresh source review. */
  startup?: 'automatic' | 'manual' | 'changed'
}
export interface ModuleStartupClient { module: RoveModule; plugin: DynamicCordisPluginInspection }
export interface MountableModule extends RoveModule { plugin: Plugin }
export interface ModuleView {
  module: string
  title: string
  text: string
  values: Record<string, string>
  updatedAt: string
}

interface RoveLaunchContext {
  rootDir: string
  dataHome: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    modules: ModuleRegistry
    moduleViews: ModuleViews
    /** Application-wide data home used by the global module catalog. */
    roveLaunch: RoveLaunchContext
  }
  interface Events {
    /** The changed workspace's complete view set after publication or removal. @mode emit */
    'module/views'(views: ModuleView[], rootDir: string): void
    /** Module inventory or Host view ownership changed. @mode emit */
    'module/registry'(): void
  }
}

export class ModuleViews extends Service {
  static inject = ['workspace']
  private readonly entries = new Map<string, { rootDir: string; view: ModuleView }>()
  private readonly owners = new Map<string, Fiber>()
  private readonly contributions = new WeakMap<Fiber, Set<string>>()
  private readonly directories = new WeakMap<Fiber, string>()
  constructor(ctx: Context) { super(ctx, 'moduleViews') }

  /** Publish in an explicit directory, or retain this Fiber's first calling workspace. Agentless calls default to the launch directory. */
  publish(view: Omit<ModuleView, 'updatedAt'>, directory?: string) {
    if (!view || typeof view.module !== 'string' || !view.module || typeof view.title !== 'string' || typeof view.text !== 'string') throw new Error('Module views require a module, title and text string')
    if (!view.values || typeof view.values !== 'object' || Array.isArray(view.values)
      || Object.values(view.values).some(value => typeof value !== 'string')) throw new Error('Module view values must be a record of strings')
    if (directory !== undefined && (typeof directory !== 'string' || !isAbsolute(directory))) throw new Error('Module views require an absolute workspace directory')
    // Validate the shared presentation boundary before a plugin can affect the
    // application tree. The original runner reports this error to its owner.
    const copy = structuredClone({ module: view.module, title: view.title, text: view.text, values: view.values, updatedAt: new Date().toISOString() })
    const owner = this.ctx.fiber
    const rootDir = directory === undefined ? this.directories.get(owner) ?? this.ctx.workspace.rootDir : resolve(directory)
    if (!this.directories.has(owner)) this.directories.set(owner, rootDir)
    const key = JSON.stringify([rootDir, view.module])
    let names = this.contributions.get(owner)
    if (!names) {
      names = new Set<string>()
      this.contributions.set(owner, names)
      const owned = names
      this.ctx.effect(() => () => {
        for (const key of owned) if (this.owners.get(key) === owner) this.removeKey(key)
        this.contributions.delete(owner)
        this.directories.delete(owner)
      })
    }
    names.add(key)
    const changedOwner = this.owners.get(key)?.uid !== owner.uid
    this.owners.set(key, owner)
    this.entries.set(key, { rootDir, view: copy })
    this.ctx.emit('module/views', this.list(rootDir), rootDir)
    if (changedOwner) this.ctx.emit('module/registry')
  }
  remove(name: string, rootDir?: string) {
    const directory = rootDir ?? this.directories.get(this.ctx.fiber) ?? this.ctx.workspace.rootDir
    this.removeKey(JSON.stringify([directory, name]))
  }
  private removeKey(key: string) {
    const entry = this.entries.get(key)
    this.owners.delete(key)
    if (entry && this.entries.delete(key)) {
      this.ctx.emit('module/views', this.list(entry.rootDir), entry.rootDir)
      this.ctx.emit('module/registry')
    }
  }
  list(rootDir = this.ctx.workspace.rootDir) {
    return structuredClone([...this.entries.values()].filter(entry => entry.rootDir === rootDir).map(entry => entry.view))
  }

  /** Current views published by a live Cordis Fiber or one of its children. */
  ownedBy(fiber: Fiber, rootDir: string): string[] {
    if (fiber.uid === null) return []
    return [...this.entries].flatMap(([key, entry]) => {
      if (entry.rootDir !== rootDir) return []
      let owner = this.owners.get(key)
      while (owner && owner.uid !== null) {
        if (owner.uid === fiber.uid) return [entry.view.module]
        const parent = owner.parent.fiber
        if (parent.uid === owner.uid) break
        owner = parent
      }
      return []
    })
  }
}

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

type PackageRegistration = { identity: ModulePackageOptions; item: Awaited<ReturnType<typeof readModulePackage>> }

/** Route global module source through the exact calling Session, retaining each workspace repository's live owners. */
export class ModuleRegistry extends Service {
  static inject = ['workspace', 'session', 'moduleViews', 'agents', 'dynamicCordisRunner', 'roveLaunch']
  private readonly repositories = new Map<string, ModuleRepository>()
  private readonly packages = new Map<string, PackageRegistration>()
  private readonly owner: Context
  private packageQueue: Promise<unknown> = Promise.resolve()
  private closed = false
  private shutdownPromise?: Promise<void>

  constructor(ctx: Context) {
    super(ctx, 'modules')
    this.owner = ctx
    ctx.effect(() => () => this.shutdown())
  }

  private repository() {
    if (this.closed) throw new Error('Module transactions have stopped')
    const rootDir = this.ctx.workspace.rootDir
    let repository = this.repositories.get(rootDir)
    if (!repository) {
      // Source, drafts, transactions and history live in the application data
      // home. The repository itself remains per workspace so each Agent keeps
      // an independent Cordis run and module view ownership.
      repository = new ModuleRepository(this.owner, rootDir, this.ctx.roveLaunch.dataHome)
      for (const [key, registration] of this.packages) repository.addPackage(key, registration)
      this.repositories.set(rootDir, repository)
    }
    return repository
  }

  private packageWork<T>(work: () => Promise<T>): Promise<T> {
    const task = this.packageQueue.then(work)
    this.packageQueue = task.catch(() => undefined)
    return task
  }

  get modulesDir() { return this.repository().modulesDir }
  async inspect(name: string) { return this.repository().inspect(name) }
  async exportPackage(name: string, reviewedDigest: string, options: ModulePackageOptions, destination: string) {
    return this.repository().exportPackage(name, reviewedDigest, options, destination)
  }
  async listDrafts() { return this.repository().listDrafts() }
  async inspectDraft(id: string) { return this.repository().inspectDraft(id) }
  async proposeSource(value: ProposeModuleInput, signal?: AbortSignal, origin?: ModuleOrigin) {
    return this.repository().proposeSource(value, signal, origin)
  }
  /** Copy saved Host/Client source into a new, unexecuted review draft. Never overwrite a global module. */
  async proposeImport(value: ModuleSourceSnapshot, name: string) { return this.repository().proposeImport(value, name) }
  async dismissDraft(id: string) { return this.repository().dismissDraft(id) }
  /** Apply the exact reviewed source to the global catalog. This is a user review operation. */
  async applyDraft(id: string, reviewedDigest: string, clientRun: 'request' | 'prepare' | 'save' = 'request') {
    return this.repository().applyDraft(id, reviewedDigest, clientRun)
  }
  /** Mount an application-owned plugin in the calling workspace's run. */
  async mount(module: MountableModule) { return this.repository().mount(module) }
  /** Retain the module run's original conversation when operating controls. */
  ownerSession(name: string) { return this.repository().ownerSession(name) }
  list() { return this.repository().list() }
  async invoke(name: string, runId: string, method: string, args: unknown = null) { return this.repository().invoke(name, runId, method, args) }
  async mountManifest(name: string, reviewedDigest?: string, signal?: AbortSignal, clientRun: 'request' | 'prepare' = 'request') {
    return this.repository().mountManifest(name, reviewedDigest, signal, clientRun)
  }
  async loadProjectModules(restoreTemplates = true) { return this.repository().loadProjectModules(restoreTemplates) }
  /** Remember exact reviewed source for workspace startup, or keep activation manual. Does not run or stop code. */
  async setStartup(name: string, enabled: boolean, reviewedDigest?: string) { return this.repository().setStartup(name, enabled, reviewedDigest) }
  /** Read eligible saved Client runs for this workspace, retaining original request and run identities. */
  async startupClients() { return this.repository().startupClients() }
  /** Restore the initial global module inventory once, without making later conversation switches wait on module mutations. */
  async openProject() { return this.repository().openProject() }
  async createGenerated(input: CreateModuleInput, source: 'local' | 'generated' = 'generated', signal?: AbortSignal) {
    return this.repository().createGenerated(input, source, signal)
  }
  async unregister(name: string, signal?: AbortSignal) { return this.repository().unregister(name, signal) }
  async unmount(name: string) { return this.repository().unmount(name) }
  async stop(name: string) { return this.repository().stop(name) }

  /** Installed source belongs to the package; each workspace retains its own live run while catalog state stays global. */
  async registerPackage(input: InstalledModulePackage) {
    const owner = this.ctx
    const identity = validatePackageOptions(input)
    const item = await readModulePackage(input.directory)
    const key = `package:${identity.name}`
    await this.packageWork(async () => {
      if (this.closed) throw new Error('Module registry has stopped')
      if (this.packages.has(key)) throw new Error(`Module package is already registered: ${identity.name}`)
      const registration = { identity, item }
      owner.effect(() => () => this.packageWork(async () => {
        if (this.packages.get(key) !== registration) return
        this.packages.delete(key)
        await Promise.all([...this.repositories.values()].map(repository => repository.removePackage(key, registration)))
      }))
      this.packages.set(key, registration)
      for (const repository of this.repositories.values()) repository.addPackage(key, registration)
      this.ctx.emit('module/registry')
    })
  }

  /** Find a saved module by its globally unique original Harness definition. */
  projectForPlugin(pluginId: string) {
    for (const repository of this.repositories.values()) {
      const name = repository.projectForPlugin(pluginId)
      if (name) return name
    }
  }

  /** Persist successful activation for the definition's owning workspace, independent of selection. */
  markEnabled(pluginId: string) {
    const repository = [...this.repositories.values()].find(repository => repository.projectForPlugin(pluginId))
    if (!repository) return Promise.resolve()
    const ownerId = repository.ownerSession(repository.projectForPlugin(pluginId)!)
    const agent = ownerId && this.ctx.agents.get(SessionId(ownerId))
    return agent ? this.ctx.agents.withInitiator(agent, () => repository.markEnabled(pluginId)) : repository.markEnabled(pluginId)
  }

  async stopAll() { return (await Promise.all([...this.repositories.values()].map(repository => repository.stopAll()))).flat() }

  shutdown() {
    return this.shutdownPromise ??= (async () => {
      this.closed = true
      await this.packageQueue
      await Promise.all([...this.repositories.values()].map(repository => repository.shutdown()))
    })()
  }
}

/** One workspace's runs over the application-global module source catalog. */
class ModuleRepository {
  private readonly entries = new Map<string, { metadata: RoveModule; fiber?: Fiber }>()
  private readonly group: Fiber
  private disabled = new Set<string>()
  private startup = new Map<string, string | null>()
  private tail: Promise<unknown> = Promise.resolve()
  private closed = false
  private shutdownPromise?: Promise<void>
  readonly modulesDir: string
  private readonly drafts: ModuleDraftStore
  private readonly fileTransactions: ModuleFileTransactions
  private readonly recovered = new Map<string, string>()
  private readonly recoveryStops = new Map<string, { metadata: RoveModule; fiber?: Fiber }>()
  private readonly fileWorkTasks = new Set<Promise<unknown>>()
  private readonly packages = new Map<string, PackageRegistration>()
  private readonly storageRoot: string

  constructor(private readonly ctx: Context, private readonly rootDir: string, storageRoot: string) {
    this.group = ctx.plugin({ name: 'cordis-dynamic', apply: () => {} })
    this.storageRoot = storageRoot
    this.modulesDir = join(storageRoot, 'modules')
    this.drafts = new ModuleDraftStore(storageRoot)
    this.fileTransactions = new ModuleFileTransactions(storageRoot, async name => (await this.read(name)).digest, recovery => this.recoverFiles(recovery))
    this.entries.set('workspace-inspector', { metadata: {
      name: 'workspace-inspector', version: '0.1.0', description: 'Provides the workspace path.', source: 'builtin', status: 'active', icon: 'workspace',
    } })
    ctx.effect(() => () => this.shutdown())
    ctx.on('agent/disposed', ({ agent }) => {
      let changed = false
      for (const entry of this.entries.values()) {
        if (entry.metadata.sessionId !== agent.id) continue
        // The original owner has unwound its runs. Keep saved source available
        // without transferring a running definition to another conversation.
        const { sessionId, pluginId, packageId, ...saved } = entry.metadata
        entry.metadata = { ...saved, status: this.disabled.has(saved.name) ? 'disabled' : 'available' }
        changed = true
      }
      if (changed) ctx.emit('module/registry')
    })
  }

  shutdown() {
    return this.shutdownPromise ??= (async () => {
      this.closed = true
      await this.tail
      await Promise.allSettled([...this.fileWorkTasks])
      try {
        for (const name of this.entries.keys()) await this.disposeEntry(name)
      } finally {
        await this.fileTransactions.close()
        await Promise.allSettled([...this.fileWorkTasks])
      }
    })()
  }

  private serial<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Module registry has stopped'))
    const initiator = this.ctx.agents.currentInitiator() ?? this.ctx.agents.get(SessionId(this.ctx.session.sessionId))
    const result = this.tail.then(() => {
      if (this.closed) throw new Error('Module registry has stopped')
      signal?.throwIfAborted()
      return initiator ? this.ctx.agents.withInitiator(initiator, work) : work()
    })
    this.tail = result.catch(() => undefined)
    return result
  }

  private async directory(path: string) {
    await moduleDirectory(path)
  }

  private async prepare() {
    await this.directory(this.storageRoot)
    await this.directory(this.modulesDir)
    await this.migrateLegacyWorkspaceModules()
    await this.migrateLegacyState()
  }

  /**
   * Move old workspace-local modules into the global catalog on first use.
   * Existing global files win on a name collision; the old copy is retained so
   * the user can inspect it rather than silently overwriting a global module.
   */
  private async migrateLegacyWorkspaceModules() {
    const legacy = join(this.rootDir, '.rove', 'modules')
    if (resolve(legacy) === resolve(this.modulesDir)) return
    const info = await lstat(legacy).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    })
    if (!info || !info.isDirectory() || info.isSymbolicLink()) return
    for (const entry of await readdir(legacy, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const target = join(this.modulesDir, entry.name)
      const existing = await lstat(target).catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      })
      if (existing) continue
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      await cp(join(legacy, entry.name), target, { recursive: true, dereference: false, verbatimSymlinks: true })
    }
  }

  /** Preserve the first legacy workspace's enablement choices when the app
   * data home has no global module state yet. */
  private async migrateLegacyState() {
    const target = join(this.storageRoot, 'module-state.json')
    const legacy = join(this.rootDir, '.rove', 'module-state.json')
    if (resolve(target) === resolve(legacy)) return
    const [targetInfo, legacyInfo] = await Promise.all([
      lstat(target).catch(error => (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : Promise.reject(error)),
      lstat(legacy).catch(error => (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : Promise.reject(error)),
    ])
    if (!targetInfo && legacyInfo?.isFile() && !legacyInfo.isSymbolicLink()) await cp(legacy, target)
  }

  private async file(path: string) {
    return moduleFile(path)
  }

  private fileWork<T>(work: () => Promise<T>) {
    const result = this.performFileWork(work)
    this.fileWorkTasks.add(result)
    void result.then(() => this.fileWorkTasks.delete(result), () => this.fileWorkTasks.delete(result))
    return result
  }

  private async performFileWork<T>(work: () => Promise<T>) {
    try {
      return await this.fileTransactions.withLock(async () => { await this.readDisabled(); return work() })
    } finally {
      // A cooperative plugin's disposer can read module files. Release the disk
      // lock first, and remove its queue entry before awaiting that disposer.
      for (const [name, entry] of this.recoveryStops) {
        this.recoveryStops.delete(name)
        if (this.entries.get(name) === entry) await this.disposeEntry(name)
      }
    }
  }

  private async readDisabled() {
    try {
      const state = JSON.parse(await this.file(join(this.storageRoot, 'module-state.json')))
      if (state.version !== 1 || !Array.isArray(state.disabled) || state.disabled.some((name: unknown) => typeof name !== 'string')) throw new Error('Invalid module state')
      if (state.recovery !== undefined && (!state.recovery || typeof state.recovery !== 'object' || Array.isArray(state.recovery)
        || Object.values(state.recovery).some(message => typeof message !== 'string'))) throw new Error('Invalid module recovery state')
      if (state.startup !== undefined && (!state.startup || typeof state.startup !== 'object' || Array.isArray(state.startup)
        || Object.values(state.startup).some(value => value !== null && (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))))) throw new Error('Invalid module startup state')
      this.disabled = new Set(state.disabled)
      this.startup = new Map(Object.entries(state.startup ?? {}))
      this.recovered.clear()
      for (const [name, message] of Object.entries(state.recovery ?? {})) this.recovered.set(name, message as string)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      this.disabled = new Set()
      this.startup.clear()
      this.recovered.clear()
    }
  }

  private async recoverFiles(recovery: ModuleFileRecovery) {
    const { operation, outcome, message, backupPath } = recovery
    await this.readDisabled()
    this.recovered.set(operation.name, message)
    await this.saveDisabled(outcome === 'not-installed' ? this.disabled : new Set([...this.disabled, operation.name]))
    if (outcome !== 'not-installed') {
      const entry = this.entries.get(operation.name)
      if (entry) {
        entry.metadata = { ...entry.metadata, status: 'disabled', recovery: message }
        this.recoveryStops.set(operation.name, entry)
      }
    }
    if (operation.draft) {
      let draft: ModuleDraft | undefined
      try { draft = await this.drafts.read(operation.draft.id) }
      catch (error) { this.ctx.logger.warn(`Module recovery kept an unreadable draft ${operation.draft.id}: ${errorText(error)}`) }
      if (draft && draftDigest(draft) === operation.draft.digest && draft.status !== 'dismissed') {
        draft.status = outcome === 'installed' ? 'applied' : outcome === 'not-installed' ? 'pending' : 'failed'
        draft.recovery = message
        draft.error = outcome === 'conflict' ? message : undefined
        draft.backupPath = backupPath
        await this.drafts.write(draft)
      } else if (draft) this.ctx.logger.warn(`Module recovery preserved changes to draft ${draft.id}; review its source against the installed files.`)
    }
    this.ctx.logger.warn(`Module ${operation.name}: ${message}`)
  }

  private async read(name: string) {
    const installed = this.packages.get(name)
    if (installed) return { ...structuredClone(installed.item), key: name, package: { ...installed.identity } }
    assertModuleName(name)
    await this.prepare()
    const dir = join(this.modulesDir, name)
    const info = await lstat(dir)
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Module must be a regular project directory')
    const manifestPath = join(dir, 'module.json')
    const manifestText = await this.file(manifestPath)
    const manifest = parseManifest(JSON.parse(manifestText), name)
    const source = manifest.entry ? await this.file(join(dir, manifest.entry)) : undefined
    const clientSource = manifest.clientEntry ? await this.file(join(dir, manifest.clientEntry)) : undefined
    const digest = moduleDigest(manifestText, source, clientSource)
    const expected = templateManifest({ name, description: manifest.description, template: manifest.template }, manifest.source)
    const knownTemplate = Boolean(manifest.template) && manifest.schemaVersion === expected.schemaVersion
      && source === templateSource(manifest) && clientSource === templateClientSource(manifest)
      && JSON.stringify([...manifest.capabilities].sort()) === JSON.stringify([...expected.capabilities].sort())
    return { key: name, manifest, manifestPath, manifestText, source, clientSource, digest, knownTemplate, package: undefined as ModulePackageOptions | undefined }
  }

  inspect(name: string) { return this.fileWork(() => this.read(name)) }

  addPackage(key: string, registration: PackageRegistration) {
    this.packages.set(key, registration)
    this.initialInventory = undefined
    const { item } = registration
    this.entries.set(key, { metadata: this.metadata(item.manifest, item.manifestPath, this.disabled.has(key) ? 'disabled' : 'available', key, item) })
  }

  removePackage(key: string, registration: PackageRegistration) {
    const cleanup = this.tail.then(async () => {
      if (this.packages.get(key) !== registration) return
      const entry = this.entries.get(key)
      await this.disposeEntry(key)
      const agent = entry?.metadata.sessionId && this.ctx.get('agents')?.get(SessionId(entry.metadata.sessionId))
      if (agent && entry?.metadata.pluginId) await this.ctx.get('dynamicCordisRunner')?.undefine(agent, CordisDynamicPluginId(entry.metadata.pluginId))
      this.packages.delete(key)
      this.entries.delete(key)
      this.ctx.emit('module/registry')
    })
    this.tail = cleanup.catch(() => undefined)
    return cleanup
  }

  /** Export exactly the inspected saved files, retaining the current workspace run. */
  exportPackage(name: string, reviewedDigest: string, options: ModulePackageOptions, destination: string) {
    return this.serial(async () => {
      const item = await this.fileWork(() => this.read(name))
      if (item.digest !== reviewedDigest) throw new Error('Module changed after inspection. Open export again to use the current saved files.')
      validateModuleSource(item.source, item.clientSource)
      return exportModulePackage(item, options, destination)
    })
  }

  private async current(name: string) {
    assertModuleName(name)
    await this.prepare()
    try { await lstat(join(this.modulesDir, name)) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        if (this.entries.get(name)?.fiber || this.entries.get(name)?.metadata.pluginId) throw new Error('A loaded module with this name has no saved files')
        return null
      }
      throw error
    }
    return this.read(name)
  }

  listDrafts() { return this.fileWork(() => this.drafts.list()) }

  inspectDraft(id: string) { return this.fileWork(() => this.reviewDraft(id)) }

  private async reviewDraft(id: string) {
    const draft = await this.drafts.read(id)
    let current: Awaited<ReturnType<ModuleRepository['current']>> = null
    let conflict: string | undefined
    try {
      current = await this.current(draft.manifest.name)
      if ((current?.digest ?? null) !== draft.baseDigest) conflict = 'The installed files changed after this draft was created. Ask the agent to read the current module and propose a new draft.'
    } catch (error) { conflict = errorText(error) }
    return { ...draft, digest: draftDigest(draft), current, conflict }
  }

  proposeSource(value: ProposeModuleInput, signal?: AbortSignal, origin?: ModuleOrigin) {
    return this.serial(() => this.fileWork(() => this.createDraft(value, origin)), signal)
  }

  proposeImport(value: ModuleSourceSnapshot, name: string) {
    return this.serial(() => this.fileWork(async () => {
      if (!value || typeof value !== 'object') throw new Error('Choose saved module source')
      const manifest = parseManifest(value.manifest, value.manifest?.name)
      if (Boolean(manifest.entry) !== (value.source !== undefined) || Boolean(manifest.clientEntry) !== (value.clientSource !== undefined)) throw new Error('Source must match the manifest entries')
      assertModuleName(name)
      return this.createDraft({ name, description: manifest.description, source: value.source, clientSource: value.clientSource,
        capabilities: manifest.capabilities, baseDigest: null,
        summary: `Import saved source from ${manifest.name}@${manifest.version}. Configuration, credentials and additional files are not copied. Source identifiers and paths are unchanged.`,
      }, undefined, { ...manifest, name, source: 'local', template: undefined })
    }))
  }

  private async createDraft(value: ProposeModuleInput, origin?: ModuleOrigin, importedManifest?: ModuleManifest) {
    const input = parseProposal(value)
    validateModuleSource(input.source, input.clientSource)
    const current = await this.current(input.name)
    if ((current?.digest ?? null) !== input.baseDigest) throw new Error(importedManifest ? 'A module with this name already exists. Choose a different project name.' : 'Module changed: inspect the current source and use its digest; use null only for a new module')
    const author = this.ctx.agents.currentInitiator()
    const icon = input.icon ?? current?.manifest.icon ?? importedManifest?.icon
    const draft: ModuleDraft = {
      schemaVersion: 1, id: `draft-${randomUUID()}`, createdAt: new Date().toISOString(),
      manifest: importedManifest ?? { schemaVersion: input.clientSource === undefined ? 1 : 2, name: input.name, version: current?.manifest.version ?? '0.1.0', description: input.description,
        ...(input.source === undefined ? {} : { entry: 'index.js' }), ...(input.clientSource === undefined ? {} : { clientEntry: 'client.js' }),
        scope: 'global', source: 'generated', capabilities: input.capabilities, ...(icon === undefined ? {} : { icon }) },
      source: input.source, clientSource: input.clientSource, summary: input.summary, baseDigest: input.baseDigest, status: 'pending',
      origin,
      ...(author ? { author: { sessionId: author.id, ...(author.session.header.origin === 'subagent' ? { parentSessionId: author.session.header.parentSession } : {}) } } : {}),
    }
    await this.drafts.write(draft)
    await this.ctx.session.append('module/draft', { action: 'proposed', draft: draftInfo(draft) })
    return draftInfo(draft)
  }

  dismissDraft(id: string) {
    return this.serial(() => this.fileWork(async () => {
      const draft = await this.drafts.read(id)
      if (draft.status !== 'pending') throw new Error('Only pending drafts can be dismissed')
      draft.status = 'dismissed'
      await this.drafts.write(draft)
      await this.ctx.session.append('module/draft', { action: 'dismissed', draft: draftInfo(draft) })
      return draftInfo(draft)
    }))
  }

  // Only desktop/CLI review actions expose this operation. It is never an agent tool.
  applyDraft(id: string, reviewedDigest: string, clientRun: 'request' | 'prepare' | 'save' = 'request') {
    if (!['request', 'prepare', 'save'].includes(clientRun)) return Promise.reject(new Error('Choose whether to save or run the reviewed module'))
    return this.serial(async () => {
      const { draft, manifestText, target } = await this.fileWork(async () => {
        const reviewed = await this.reviewDraft(id)
        if (reviewed.status !== 'pending') throw new Error('Only pending drafts can be applied')
        if (reviewed.digest !== reviewedDigest) throw new Error('Draft changed after review. Open it again before applying.')
        if (reviewed.conflict) throw new Error(reviewed.conflict)
        validateModuleSource(reviewed.source, reviewed.clientSource)
        const { digest: _digest, current: _current, conflict: _conflict, ...draft } = reviewed
        const target = join(this.modulesDir, draft.manifest.name)
        const manifestText = JSON.stringify(draft.manifest, null, 2) + '\n'
        await this.fileTransactions.install({ name: draft.manifest.name, baseDigest: draft.baseDigest,
          installedDigest: moduleDigest(manifestText, draft.source, draft.clientSource), draft: { id, digest: reviewedDigest } }, async stage => {
          if (reviewed.current) {
            await cp(target, stage, { recursive: true, dereference: false, verbatimSymlinks: true })
            await rm(join(stage, 'module.json'))
            if (reviewed.current.manifest.entry) await rm(join(stage, reviewed.current.manifest.entry))
            if (reviewed.current.manifest.clientEntry) await rm(join(stage, reviewed.current.manifest.clientEntry))
          }
          await writeFile(join(stage, 'module.json'), manifestText, { flag: 'wx' })
          if (draft.source !== undefined) await writeFile(join(stage, 'index.js'), draft.source, { flag: 'wx' })
          if (draft.clientSource !== undefined) await writeFile(join(stage, 'client.js'), draft.clientSource, { flag: 'wx' })
        }, async backupPath => {
          const current = await this.drafts.read(id)
          if (draftDigest(current) !== reviewedDigest || !['pending', 'applied'].includes(current.status)) {
            throw new Error('Draft changed during installation; its current contents were preserved. Review it again.')
          }
          draft.backupPath = backupPath
          draft.status = 'applied'
          draft.recovery = undefined
          await this.drafts.write(draft)
        })
        return { draft, manifestText, target }
      })

      try {
        if (clientRun === 'save') {
          await this.fileWork(async () => {
            const name = draft.manifest.name
            const entry = this.entries.get(name)
            const next = new Set(this.disabled)
            if (!entry?.metadata.pluginId && !entry?.fiber) next.add(name)
            const startup = new Map(this.startup); startup.set(name, null)
            this.recovered.delete(name)
            await this.saveDisabled(next, startup)
            if (entry?.metadata.pluginId || entry?.fiber) {
              entry.metadata = { ...entry.metadata, startup: 'manual', savedChanges: entry.metadata.revision !== moduleDigest(manifestText, draft.source, draft.clientSource), recovery: undefined }
            } else this.entries.set(name, { metadata: this.metadata(draft.manifest, join(target, 'module.json'), 'disabled') })
          })
          await this.ctx.session.append('module/draft', { action: 'applied', draft: draftInfo(draft) })
          this.ctx.emit('module/registry')
          return this.list().find(module => module.name === draft.manifest.name)!
        }
        await this.fileWork(async () => {
          const next = new Set(this.disabled)
          next.delete(draft.manifest.name)
          await this.saveDisabled(next)
        })
        const result = await this.load(draft.manifest.name, moduleDigest(manifestText, draft.source, draft.clientSource), clientRun, draft.origin)
        await this.fileWork(() => this.saveEnabled(draft.manifest.name))
        await this.ctx.session.append('module/draft', { action: 'applied', draft: draftInfo(draft) })
        return { ...result, recovery: undefined }
      } catch (error) {
        draft.status = 'failed'
        draft.error = errorText(error)
        if (!this.entries.has(draft.manifest.name)) {
          const stopped = this.closed
          this.entries.set(draft.manifest.name, { metadata: { ...this.metadata(draft.manifest, join(target, 'module.json'), stopped ? 'disabled' : 'error'), error: stopped ? undefined : draft.error } })
        }
        await this.fileWork(async () => {
          const current = await this.drafts.read(id)
          if (draftDigest(current) === reviewedDigest && current.status === 'applied') {
            await this.drafts.write({ ...current, status: 'failed', error: draft.error })
          }
        })
        await this.ctx.session.append('module/draft', { action: 'failed', draft: draftInfo(draft) })
        throw error
      }
    })
  }

  private startupStatus(name: string, item?: { digest: string; knownTemplate: boolean }): RoveModule['startup'] {
    // Bundled Rove modules are part of the application. Their implementation
    // digest changes when Rove is updated and must not strand an existing view
    // in "needs review". User-installed packages retain the digest review gate.
    if (this.packages.get(name)?.identity.startup === 'automatic') return 'automatic'
    const saved = this.startup.get(name)
    if (saved === null) return 'manual'
    if (saved !== undefined) return saved === item?.digest ? 'automatic' : 'changed'
    return item?.knownTemplate ? 'automatic' : 'manual'
  }

  private metadata(manifest: ModuleManifest, manifestPath: string, status: ModuleStatus, key = manifest.name, item?: { digest: string; knownTemplate: boolean }): RoveModule {
    const installed = this.packages.get(key)
    return { name: key, version: installed?.identity.version ?? manifest.version, description: manifest.description, source: installed ? 'package' : manifest.source,
      ...(installed ? { packageName: installed.identity.name, displayName: manifest.name } : {}),
      ...(manifest.icon ? { icon: manifest.icon } : {}),
      capabilities: [...manifest.capabilities], manifestPath, status, recovery: this.recovered.get(key), hasClientHalf: Boolean(manifest.clientEntry),
      execution: manifest.clientEntry ? manifest.entry ? 'host-client' : 'client' : 'host', startup: this.startupStatus(key, item) }
  }

  private async saveDisabled(next: Set<string>, startup = this.startup) {
    await this.prepare()
    const target = join(this.storageRoot, 'module-state.json')
    await writeFileAtomic(target, JSON.stringify({ version: 1, disabled: [...next], recovery: Object.fromEntries(this.recovered), startup: Object.fromEntries(startup) }, null, 2) + '\n', { mode: 0o600 })
    this.disabled = next
    this.startup = startup
  }

  setStartup(name: string, enabled: boolean, reviewedDigest?: string) {
    return this.serial(async () => {
      if (typeof enabled !== 'boolean') throw new Error('Choose automatic or manual module startup')
      const entry = this.entries.get(name)
      if (!entry || entry.metadata.source === 'builtin') throw new Error('Choose a saved global module')
      await this.fileWork(async () => {
        const item = enabled ? await this.read(name) : undefined
        if (item && reviewedDigest !== item.digest) throw new Error('Module changed after review. Inspect the current files before choosing automatic startup.')
        if (item) validateModuleSource(item.source, item.clientSource)
        const next = new Map(this.startup)
        next.set(name, item?.digest ?? null)
        await this.saveDisabled(this.disabled, next)
        entry.metadata.startup = this.startupStatus(name, item)
      })
      await this.ctx.session.append('module/mount', { action: 'startup', name, enabled })
      this.ctx.emit('module/registry')
    })
  }

  startupClients(): Promise<ModuleStartupClient[]> {
    return this.serial(async () => {
      const candidates: ModuleStartupClient[] = []
      let changed = false
      await this.fileWork(async () => {
        for (const module of this.list()) {
          if (!module.hasClientHalf || !module.pluginId || !module.sessionId || this.disabled.has(module.name)
            || !['available', 'active', 'waiting'].includes(module.status ?? '') || module.unsavedChanges) continue
          const entry = this.entries.get(module.name)!
          try {
            const item = await this.read(module.name)
            entry.metadata.startup = this.startupStatus(module.name, item)
            changed ||= entry.metadata.startup !== module.startup
            if (entry.metadata.startup !== 'automatic' || item.digest !== module.revision) continue
            const agent = this.ctx.agents.get(SessionId(module.sessionId))
            if (!agent) continue
            const plugin = this.ctx.dynamicCordisRunner.inspectPlugin(agent, CordisDynamicPluginId(module.pluginId))
            if (plugin.latestRun && plugin.latestRun.packageId !== module.packageId) continue
            candidates.push({ module: { ...module, waitingFor: module.waitingFor && [...module.waitingFor], startup: 'automatic' }, plugin })
          } catch (error) {
            changed ||= entry.metadata.startup !== 'changed'
            entry.metadata.startup = 'changed'
            this.ctx.logger.warn('Saved module %s could not restore its Client: %s', module.name, errorText(error))
          }
        }
      })
      if (changed) this.ctx.emit('module/registry')
      return candidates
    })
  }

  private async saveEnabled(name: string) {
    const next = new Set(this.disabled)
    next.delete(name)
    this.recovered.delete(name)
    await this.saveDisabled(next)
    const entry = this.entries.get(name)
    if (entry) entry.metadata.recovery = undefined
  }

  private async disposeEntry(name: string) {
    const entry = this.entries.get(name)
    if (entry?.metadata.pluginId) {
      const runner = this.ctx.get('dynamicCordisRunner')
      const agent = entry.metadata.sessionId && this.ctx.get('agents')?.get(SessionId(entry.metadata.sessionId))
      if (runner && agent) await runner.stop(agent, CordisDynamicPluginId(entry.metadata.pluginId))
    }
    if (!entry?.fiber) return
    const fiber = entry.fiber
    entry.fiber = undefined
    this.ctx.moduleViews.remove(name, this.rootDir)
    await fiber.dispose()
  }

  private async activate(module: MountableModule) {
    assertModuleName(module.name)
    // Never put plugin functions or Fiber instances in IPC/event payloads.
    const metadata: RoveModule = {
      name: module.name, version: module.version, description: module.description, source: module.source,
      ...(module.icon ? { icon: module.icon } : {}),
      manifestPath: module.manifestPath, capabilities: module.capabilities, status: 'active',
      execution: 'host',
    }
    await this.disposeEntry(module.name)
    await this.group.await()
    const fiber = this.group.ctx.plugin(module.plugin)
    try {
      await fiber
      if (fiber.state !== FiberState.ACTIVE) throw new Error('Module dependencies are unavailable')
      this.entries.set(module.name, { metadata, fiber })
      await this.ctx.session.append('module/mount', { action: 'mounted', module: metadata })
      return structuredClone(metadata)
    } catch (error) {
      await fiber.dispose()
      this.ctx.moduleViews.remove(module.name, this.rootDir)
      this.entries.set(module.name, { metadata: { ...metadata, status: 'error', error: errorText(error) } })
      throw error
    }
  }

  // For application-owned plugins and trusted local developers; not exposed to the model.
  mount(module: MountableModule) { return this.serial(() => this.activate(module)) }
  /** Find the project file owner of a Harness definition without copying its lifecycle state. */
  projectForPlugin(pluginId: string) {
    return [...this.entries.values()].find(entry => entry.metadata.pluginId === pluginId)?.metadata.name
  }

  /** Project controls retain the definition's original conversation after selection changes. */
  ownerSession(name: string) { return this.entries.get(name)?.metadata.sessionId }

  /** Persist an explicit successful runtime activation of a saved module. */
  markEnabled(pluginId: string) {
    return this.serial(async () => {
      const name = this.projectForPlugin(pluginId)
      if (!name) return
      const module = this.list().find(module => module.name === name)!
      if (!['active', 'waiting'].includes(module.status ?? '')) throw new Error(module.error ?? 'The module did not activate')
      await this.fileWork(() => this.saveEnabled(name))
      await this.ctx.session.append('module/mount', { action: 'enabled', name })
    })
  }

  list() {
    const runner = this.ctx.get('dynamicCordisRunner')
    const snapshots = new Map([...new Set([...this.entries.values()].flatMap(entry => entry.metadata.sessionId ? [entry.metadata.sessionId] : []))].map(id => {
      const agent = this.ctx.get('agents')?.get(SessionId(id))
      return [id, runner && agent ? runner.snapshot(agent) : []] as const
    }))
    return structuredClone([...this.entries.values()].map(entry => {
      if (entry.fiber) return { ...entry.metadata, status: entry.fiber.state === FiberState.ACTIVE ? 'active' as const : 'waiting' as const, waitingFor: missingServices(this.ctx, entry.fiber) }
      const snapshot = snapshots.get(entry.metadata.sessionId ?? '')?.find(plugin => plugin.pluginId === entry.metadata.pluginId)
      if (!snapshot) return entry.metadata
      const attempt = snapshot.latestRun
      const fiber = snapshot.activeRun?.fiber
      const waitingFor = fiber ? missingServices(this.ctx, fiber) : attempt?.client.waitingFor ?? []
      let status: ModuleStatus = entry.metadata.status ?? 'available'
      if (attempt) {
        if (attempt.status === 'failed') status = 'error'
        else if (attempt.status === 'awaiting-approval') status = 'awaiting-approval'
        else if (['stopped', 'cancelled', 'rejected'].includes(attempt.status)) status = 'disabled'
        else if (['starting-host', 'client-pending'].includes(attempt.status)) status = 'starting'
        else status = waitingFor.length ? 'waiting' : 'active'
      }
      return { ...entry.metadata, status, waitingFor, runId: snapshot.activeRun?.pluginRunId, error: attempt?.error?.message,
        unsavedChanges: Boolean(snapshot.currentPackageId && snapshot.currentPackageId !== entry.metadata.packageId) }
    }))
  }

  private async load(name: string, reviewedDigest?: string, clientRun: 'request' | 'prepare' = 'request', origin?: ModuleOrigin) {
    const item = await this.fileWork(() => this.read(name))
    if (reviewedDigest !== undefined && reviewedDigest !== item.digest) throw new Error('Module changed after review. Inspect the current files before installing.')
    validateModuleSource(item.source, item.clientSource)
    const runner = this.ctx.dynamicCordisRunner
    const prior = this.entries.get(name)
    const originAgent = origin && this.ctx.agents.get(SessionId(origin.sessionId))
    // Child residency belongs to the original Subagent service. A reviewed
    // source copy gets its own workspace run, even while that child is live.
    const originOwnerId = originAgent?.session.header.origin !== 'subagent' && originAgent?.session.header.cwd === this.rootDir ? originAgent.id : undefined
    const ownerId = prior?.metadata.sessionId ?? originOwnerId ?? this.ctx.session.sessionId
    const agent = this.ctx.agents.get(SessionId(ownerId))
    if (!agent) throw new Error('The workspace agent has stopped')
    if (agent.session.header.cwd !== this.rootDir) throw new Error('Run this module from a conversation in its workspace')
    return this.ctx.agents.withInitiator(agent, async () => {
      const plugins = runner.listPlugins(agent)
      const originOwner = origin && this.projectForPlugin(origin.pluginId)
      const originPlugin = origin?.sessionId === agent.id && (!originOwner || originOwner === name)
        ? plugins.find(plugin => plugin.pluginId === origin.pluginId) : undefined
      const originPackage = originPlugin?.packages.find(pkg => pkg.packageId === origin!.packageId)
      const originSource = originPackage && runner.inspectPackage(agent, originPlugin!.pluginId, originPackage.packageId).code
      const adopt = originSource?.host === item.source && originSource?.client === item.clientSource && originPlugin !== undefined
      const existing = plugins.find(plugin => plugin.pluginId === prior?.metadata.pluginId) ?? (adopt ? originPlugin : undefined)
      const matching = existing?.packages.find(pkg => {
        const saved = runner.inspectPackage(agent, existing.pluginId, pkg.packageId)
        return saved.code.host === item.source && saved.code.client === item.clientSource && saved.purpose === item.manifest.description
      })
      const reuse = existing && (prior?.metadata.revision === item.digest ? prior.metadata.packageId : matching?.packageId)
      const defined = reuse ? { pluginId: existing.pluginId, packageId: CordisDynamicPackageId(reuse) } : runner.define({
        sessionId: agent.id, plugin: existing ? { kind: 'existing', pluginId: existing.pluginId } : { kind: 'new', idPrefix: 'proj' },
        name: item.manifest.name, purpose: item.manifest.description,
        code: { ...(item.source === undefined ? {} : { host: item.source }), ...(item.clientSource === undefined ? {} : { client: item.clientSource }) },
      })
      if (prior?.fiber) await this.disposeEntry(name)
      const metadata: RoveModule = { ...this.metadata(item.manifest, item.manifestPath, 'available', name, item), revision: item.digest, pluginId: defined.pluginId, packageId: defined.packageId, sessionId: agent.id }
      this.entries.set(name, { metadata })
      try {
        if (!item.clientSource || clientRun === 'request') {
          const mode = existing?.currentPackageId && existing.currentPackageId !== defined.packageId ? 'update' : 'run'
          const result = adopt && item.clientSource === undefined
            ? await runner.runHostHalf(agent, defined.pluginId, defined.packageId, mode, null, false)
            : await runner.run(agent, defined.pluginId, defined.packageId, mode)
          if (!result.ok) throw new Error(result.message)
        }
        const active = this.list().find(module => module.name === name)!
        await this.ctx.session.append('module/mount', { action: 'mounted', module: active })
        return structuredClone(active)
      } catch (error) {
        metadata.status = 'error'; metadata.error = errorText(error)
        await this.ctx.session.append('module/mount', { action: 'failed', name, error: errorText(error) })
        throw error
      }
    })
  }

  async invoke(name: string, runId: string, method: string, args: unknown = null) {
    const entry = this.entries.get(name)
    if (!entry?.metadata.pluginId || this.list().find(module => module.name === name)?.runId !== runId) throw new Error('The module run is no longer active')
    const result = await this.ctx.dynamicCordisRunner.invoke(CordisDynamicPluginId(entry.metadata.pluginId), CordisDynamicPluginRunId(runId), method, args as JsonValue)
    if (!result.ok) throw new Error(result.message)
    return result.value
  }

  mountManifest(name: string, reviewedDigest?: string, signal?: AbortSignal, clientRun: 'request' | 'prepare' = 'request') {
    return this.serial(async () => {
      const result = await this.load(name, reviewedDigest, clientRun)
      await this.fileWork(() => this.saveEnabled(name))
      return { ...result, recovery: undefined }
    }, signal)
  }

  loadProjectModules(restoreTemplates = true) {
    return this.serial(async () => {
      await this.prepare()
      await this.fileWork(async () => {})
      const names = [...this.packages.keys(), ...(await readdir(this.modulesDir)).filter(name => !name.startsWith('.'))].sort()
      for (const name of names) {
        try {
          const item = await this.read(name)
          const entry = this.entries.get(name)
          if (entry?.fiber || entry?.metadata.pluginId) {
            entry.metadata.startup = this.startupStatus(name, item)
            entry.metadata.savedChanges = Boolean(entry.metadata.revision && entry.metadata.revision !== item.digest)
            continue
          }
          if (!restoreTemplates || this.disabled.has(name) || this.startupStatus(name, item) !== 'automatic') {
            this.entries.set(name, { metadata: this.metadata(item.manifest, item.manifestPath, this.disabled.has(name) ? 'disabled' : 'available', name, item) })
          } else await this.load(name, item.digest, 'prepare')
        } catch (error) {
          const existing = this.entries.get(name)
          if (existing) existing.metadata = { ...existing.metadata, status: 'error', error: errorText(error) }
          else this.entries.set(name, { metadata: { name, version: 'unknown', description: 'Could not load this module.', source: 'local', status: 'error', error: errorText(error), startup: this.startupStatus(name) } })
          await this.ctx.session.append('module/mount', { action: 'failed', name, error: errorText(error) })
        }
      }
      return this.list()
    })
  }

  private initialInventory?: Promise<void>
  openProject() {
    return this.initialInventory ??= this.loadProjectModules().then(() => undefined, error => {
      this.initialInventory = undefined
      throw error
    })
  }

  createGenerated(input: CreateModuleInput, source: 'local' | 'generated' = 'generated', signal?: AbortSignal) {
    return this.serial(async () => {
      const manifest = templateManifest(input, source)
      await this.fileWork(async () => {
        if (this.entries.has(manifest.name)) throw new Error(`Module already exists: ${manifest.name}`)
        if (await this.current(manifest.name)) throw new Error(`Module already exists: ${manifest.name}`)
        const source = templateSource(manifest)
        const clientSource = templateClientSource(manifest)
        const manifestText = JSON.stringify(manifest, null, 2) + '\n'
        await this.fileTransactions.install({ name: manifest.name, baseDigest: null, installedDigest: moduleDigest(manifestText, source, clientSource) }, async stage => {
          await writeFile(join(stage, 'index.js'), source, { flag: 'wx' })
          if (clientSource !== undefined) await writeFile(join(stage, 'client.js'), clientSource, { flag: 'wx' })
          await writeFile(join(stage, 'module.json'), manifestText, { flag: 'wx' })
        }, async () => {})
      })
      // The creation gesture owns Client activation in the existing renderer;
      // preparing here avoids a competing model-style approval request.
      const result = await this.load(manifest.name, undefined, 'prepare')
      await this.fileWork(() => this.saveEnabled(manifest.name))
      return { ...result, recovery: undefined }
    }, signal)
  }

  // Disabling is persistent and retains editable source files. No implicit deletion.
  unregister(name: string, signal?: AbortSignal) {
    return this.serial(async () => {
      if (!this.packages.has(name)) assertModuleName(name)
      const entry = this.entries.get(name)
      if (!entry) return false
      const owner = entry.metadata.sessionId && this.ctx.agents.get(SessionId(entry.metadata.sessionId))
      const stop = async () => {
        await this.fileWork(() => this.saveDisabled(new Set([...this.disabled, name])))
        await this.disposeEntry(name)
        entry.metadata = { ...entry.metadata, status: 'disabled', error: undefined, runId: undefined }
        await this.ctx.session.append('module/mount', { action: 'disabled', name })
        return true
      }
      return owner ? this.ctx.agents.withInitiator(owner, stop) : stop()
    }, signal)
  }
  unmount(name: string) { return this.unregister(name) }

  // Harness stops Host plugins by awaiting their Cordis effects.
  stop(name: string) { return this.unregister(name) }
  async stopAll() {
    const names = this.list().filter(module => module.source !== 'builtin' && (['active', 'waiting', 'starting', 'awaiting-approval'].includes(module.status ?? '') || (module.status === 'error' && module.pluginId))).map(module => module.name)
    for (const name of names) await this.unregister(name)
    return names
  }
}

export type InspectedModuleDraft = Awaited<ReturnType<ModuleRegistry['inspectDraft']>>
