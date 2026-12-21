import { workspaceModules } from './workspace-modules.js'
import type { ModelCatalog } from '@rove/runtime/model-profile'
import { fileURLToPath } from 'node:url'
import { isAbsolute, resolve } from 'node:path'
import * as TerminalPreferences from './terminal-preferences.js'
import { createRoveRuntime, createClientTransport, testModelProfile, parseTerminalContexts, type ModelProfile } from '@rove/runtime'
import { workspaceLayouts } from './workspace-layouts.js'
import { terminalHistory } from './terminal-history.js'
import { conversationOwner, readApplicationActivity, readApplicationState } from './application-state.js'
import { reviewDesktopConversationDeletion } from './conversation-deletion-review.js'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-workspace'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { submitSubagentInput } from './subagent-input.js'
import { prepareModelMigration, migrateModelProfile } from './model-migration.js'
import type { NativeTerminalConnection, NativeTerminalInfo } from './terminal-connection.js'
import { readNativeClientAddress, type NativeClientAddress } from './client-address.js'
import { mountRemoteHostTransport, type RemoteHostAddress } from './remote-host-transport.js'
import { desktopApplicationVersion, type RemoteHostInfo } from './remote-host-info.js'
import { hostname } from 'node:os'
import { randomUUID } from 'node:crypto'
import { workspaceDirectory as resolveWorkspaceDirectory, workspaceHistory } from './workspaces.js'
import { readConversationDeletions } from './conversation-deletion-record.js'
import { ModuleExportDownloads } from './module-export-downloads.js'
import { registerSshHost } from './ssh-host.js'
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy'
import { createLaunchEnvironmentSnapshot } from '@deepseek-ai/dsh-launch-environment'

/** Rove routes over Harness's desktop pipes, with opt-in Host/Client development. */
export async function createAppHost(options: { profileDir?: string; remote?: { port: number; stop?(): Promise<void> } } = {}) {
  // Match the original Harness profile launcher: install before any plugin can
  // fetch, then release the process-wide dispatcher after the Host has drained.
  const environment = createLaunchEnvironmentSnapshot([{ source: 'process', values: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)) }])
  const release = await installProxyFromEnvironment(environment, message => process.stderr.write(`rove: ${message}\n`))
  let disposed = false
  const disposeProxy = async () => { if (!disposed) { disposed = true; await release() } }
  try {
    const host = await createProxyHost(options)
    return { ...host, async dispose() { try { await host.dispose() } finally { await disposeProxy() } } }
  } catch (error) { await disposeProxy(); throw error }
}

async function createProxyHost(options: { profileDir?: string; remote?: { port: number; stop?(): Promise<void> } } = {}) {
  const development = process.env.ROVE_PLUGIN_DEV === '1'
  if (development && options.profileDir !== undefined) throw new Error('Plugin development requires a source desktop launch, without a managed runtime')
  const runtime = await createRoveRuntime({ rootDir: process.env.ROVE_WORKSPACE ?? process.cwd(), dataHome: process.env.ROVE_DATA_HOME, resumeSessionId: process.env.ROVE_SESSION_ID, profile: null, deferSessionStart: true,
    composition: {
      installAnchor: fileURLToPath(import.meta.resolve('@rove/desktop/package.json')),
      bundles: ['@rove/runtime', '@rove/desktop'],
      profileDir: options.profileDir ?? process.env.ROVE_PLUGIN_PROFILE,
      managed: options.profileDir !== undefined,
      settingsPath: process.env.ROVE_SETTINGS_PATH,
      pluginConfig: process.env.ROVE_PLUGIN_CONFIG,
      pluginDevelopment: development,
      patches: [
        ...(options.remote ? [fileURLToPath(import.meta.resolve('@rove/desktop/config/remote.cordis.patch.yml'))] : []),
        ...(development ? [fileURLToPath(import.meta.resolve('@rove/desktop/config/development.cordis.patch.yml'))] : []),
        ...(process.env.ROVE_CONFIG_PATCH ? [process.env.ROVE_CONFIG_PATCH] : []),
      ],
    },
  })
  const appRuntime = runtime
  const moduleDownloads = new ModuleExportDownloads()
  const { ctx } = runtime
  await ctx.plugin(TerminalPreferences)
  const clientTransport = await createClientTransport(ctx).catch(async error => {
    await runtime.dispose()
    throw error
  })
  interface TerminalOwner {
    workspace: string; tabId: string; name: string; pending: boolean
    windowId: string; clientId?: string; pages: Set<string>
    opening?: Promise<{ id: string; pty: boolean; directoryWarning?: string }>
    exit?: NativeTerminalConnection['exit']; directoryWarning?: string; historyError?: string
  }
  const terminals = new Map<string, TerminalOwner>()
  const pages = new Map<string, { windowId: string; clientId?: string; transport: ReturnType<typeof clientTransport.createPage> }>()
  const windowClosures = new Map<string, Promise<void>>()
  let legacyTransport: ReturnType<typeof clientTransport.createPage> | undefined
  const pageFor = (address: NativeClientAddress, closing = false) => {
    if (!closing && windowClosures.has(address.windowId)) throw new Error('The native window is closed')
    const page = pages.get(address.pageId)
    if (!page || page.windowId !== address.windowId || page.clientId !== address.clientId) throw new Error('The Client page is closed')
    return page
  }
  const transportFor = (address?: NativeClientAddress) => address ? pageFor(address).transport : legacyTransport ??= clientTransport.createPage()
  let pageVersion = 0
  let testAbort: AbortController | undefined
  let pendingTest: ReturnType<typeof testModelProfile> | undefined
  // Each handler validates model/user payloads at its existing application entry.
  const routes = new Map<string, (args: any[], signal: AbortSignal, address?: NativeClientAddress) => unknown>()
  const handle = (channel: string, callback: (...args: any[]) => unknown) => {
    routes.set(channel, (args, _signal, address) => inSelectedSession(address, () => callback(...args)))
  }
  // Native pipe requests enter from the application, outside Agent execution.
  // Remotes resolve their explicit owners. Do not put their long-lived stream
  // reads into an Agent registry boundary that must drain on provider unload.
  const handleRemote = (channel: string, callback: (...args: any[]) => unknown) => {
    routes.set(channel, args => callback(...args))
  }
  const handlePage = (channel: string, callback: (address: NativeClientAddress | undefined, ...args: any[]) => unknown) => {
    routes.set(channel, (args, _signal, address) => callback(address, ...args))
  }
  // A disconnected HTTP/pipe request can no longer send the page's separate
  // close message. Cancel only its original Remote call, not the page or Agent.
  const withRemoteSignal = async <T>(address: NativeClientAddress | undefined, id: string, signal: AbortSignal,
    call: (transport: ReturnType<typeof transportFor>) => Promise<T>): Promise<T> => {
    signal.throwIfAborted()
    const transport = transportFor(address)
    let closing: Promise<void> | undefined
    const abort = () => {
      closing = transport.close(id)
      // Observe rejection immediately; the finally block still awaits and
      // reports it after the original call has completed cancellation.
      void closing.catch(() => undefined)
    }
    signal.addEventListener('abort', abort, { once: true })
    try { return await call(transport) }
    finally { signal.removeEventListener('abort', abort); await closing }
  }
  const launchWorkspace = ctx.workspace.rootDir
  const hostInfo: RemoteHostInfo = { instanceId: randomUUID(), applicationVersion: desktopApplicationVersion,
    hostname: hostname(), platform: process.platform, workspace: launchWorkspace, ...(options.remote?.stop ? { stopSupported: true } : {}) }
  handleRemote('rove:host:describe', () => hostInfo)
  if (options.remote) {
    const workspaces = workspaceHistory(ctx)
    handleRemote('rove:host:activate', async () => {
      if (ctx.get('agent')) await runtime.startSession()
    })
    handleRemote('rove:workspaces:list', (current: string) => workspaces.snapshot(current))
    handleRemote('rove:workspaces:prepare', async (value: unknown) => {
      const path = await resolveWorkspaceDirectory(value)
      return { path, status: 'ready', sessionId: workspaces.session(path) }
    })
    handleRemote('rove:workspaces:remember', async (value: unknown, id?: string) => {
      const path = await resolveWorkspaceDirectory(value)
      await workspaces.opened(path, id)
    })
    handleRemote('rove:workspaces:forget', (path: string, current: string) => workspaces.forget(path, current).then(() => workspaces.snapshot(current)))
    handleRemote('rove:sessions:deleted', async () => (await readConversationDeletions(runtime.dataHome))?.sessionIds ?? [])
  }
  const workspaceDirectory = async (value: unknown, address?: NativeClientAddress) => {
    if (value === undefined) value = address?.selection?.workspace
    if (value === undefined) {
      const selected = SessionId(ctx.session.selectedId)
      const header = ctx.get('sessions')?.get(selected)?.header ?? (await ctx.get('sessionPersistence')?.stat(selected))?.header
      if (!header?.cwd) throw new Error('The selected workspace is unavailable. Specify its directory to continue.')
      return header.cwd
    }
    if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) throw new Error('Choose an absolute workspace directory')
    return resolve(value)
  }
  const layouts = await workspaceLayouts(ctx, launchWorkspace)
  let onModulePreferencesChanged = async () => {}
  const modulePreferences = await workspaceModules(ctx, () => onModulePreferencesChanged())
  handlePage('rove:layout:read', async (address, directory) => layouts.read(await workspaceDirectory(directory, address), address?.clientId, address?.windowId))
  handlePage('rove:layout:remember', async (address, text, directory) => layouts.remember(text, await workspaceDirectory(directory, address), address?.windowId))
  const sessionId = (value: unknown) => {
    if (typeof value !== 'string' || !value) throw new Error('Invalid session identifier')
    return value
  }
  const inSession = <T>(id: unknown, work: () => T): T => {
    const owner = conversationOwner(ctx)
    return owner.agents.withInitiator(owner.agent.native(id === undefined ? undefined : sessionId(id)), work)
  }
  const inSelectedSession = <T>(address: NativeClientAddress | undefined, work: () => T): T => {
    if (address) pageFor(address)
    if (!address?.selection) return inSession(undefined, work)
    const { sessionId: id, workspace } = address.selection
    if (!id) throw new Error('Choose a conversation before managing Agent-owned modules')
    const owner = conversationOwner(ctx)
    const agent = owner.agent.native(id)
    if (agent.session.header.cwd !== workspace) throw new Error('The selected conversation belongs to another workspace')
    return owner.agents.withInitiator(agent, work)
  }
  const inModule = <T>(name: string, work: () => T): T => inSession(ctx.modules.ownerSession(name), work)
  const events = new Map<ReadableStreamDefaultController<Uint8Array>, () => void>()
  const encoder = new TextEncoder()
  const send = (channel: string, payload: unknown) => {
    const bytes = encoder.encode(JSON.stringify({ channel, payload }) + '\n')
    for (const controller of events.keys()) controller.enqueue(bytes)
  }
  const closeSsh = options.remote ? undefined : registerSshHost(routes, ctx.subprocess, owner => send('rove:ssh:changed', owner), process.env.ROVE_REMOTE_HOST_PACKAGE)
  const history = await terminalHistory(ctx, layouts, launchWorkspace, (id, error) => {
    const owner = terminals.get(id)
    if (owner) owner.historyError = error
    send('rove:terminal:history-status', { id, error })
  }).catch(async error => {
    try { await clientTransport.closeAll() } finally { await runtime.dispose() }
    throw error
  })
  handlePage('rove:layout:save', async (address, text, revision, directory, baseline) => {
    const saved = await layouts.save(text, revision, await workspaceDirectory(directory, address), baseline, address?.clientId, address?.windowId)
    await history.checkpointIfAvailable()
    return saved
  })
  handleRemote('rove:diagnostics:read', () => runtime.diagnostics.read())
  handleRemote('rove:diagnostics:clear', () => runtime.diagnostics.clear())
  handleRemote('rove:activity', () => readApplicationActivity(ctx))
  ctx.effect(() => runtime.diagnostics.subscribe(() => send('rove:diagnostics:changed', null)))
  // Client Sessions owns the displayed conversation. Resolve that exact
  // ordinary owner before reading the native projection and module controls.
  handlePage('rove:state', (address, id: unknown) => {
    if (address?.selection && id === undefined && !address.selection.sessionId) throw new Error('Choose a conversation before reading its state')
    return readApplicationState(ctx, id === undefined ? address?.selection?.sessionId : sessionId(id))
  })
  handleRemote('rove:sessions:list', () => ctx.session.list())
  handleRemote('rove:sessions:deletion-review', (id: unknown) => reviewDesktopConversationDeletion(ctx, process.env.ROVE_DATA_HOME!, sessionId(id)))
  handlePage('rove:sessions:current', address => {
    const activity = readApplicationActivity(ctx)
    return activity.conversationAvailable ? address?.selection ? address.selection.sessionId ?? null : activity.sessionId : null
  })
  handleRemote('rove:sessions:summaries', () => ctx.session.clientSummaries())
  // Native bookkeeping reads the canonical header without selecting or starting an Agent.
  const locateSession = async (value: unknown) => {
    const id = SessionId(sessionId(value))
    const header = ctx.sessions.get(id)?.header ?? (await ctx.sessionPersistence.stat(id))?.header
    if (!header) throw new Error(`Saved session not found: ${id}`)
    if (!header.cwd || header.origin === 'subagent') throw new Error('Choose an ordinary workspace conversation')
    return { sessionId: id, workspace: header.cwd }
  }
  handleRemote('rove:sessions:location', locateSession)
  // Choose a validated startup owner before the existing deferred model/session
  // initialization. This neither activates an Agent nor replaces its provider.
  handleRemote('rove:sessions:restore-selection', async (value: unknown, directory: unknown) => {
    const location = await locateSession(value)
    if (location.workspace !== directory) throw new Error('The saved conversation does not belong to this workspace')
    ctx.session.selectedId = location.sessionId
  })
  // Native window startup/restoration, before its first Client page exists.
  // Original Workspace and Session services retain creation and activation.
  handleRemote('rove:workspace:select', async (directory: unknown, value: unknown) => {
    const workspace = await workspaceDirectory(directory)
    if (!readApplicationActivity(ctx).conversationAvailable) return null
    const owner = conversationOwner(ctx)
    let id: string
    if (value != null) {
      id = sessionId(value)
      const header = ctx.sessions.get(SessionId(id))?.header ?? (await ctx.sessionPersistence.stat(SessionId(id)))?.header
      if (!header || header.cwd !== workspace || header.origin === 'subagent') throw new Error('The saved conversation does not belong to this workspace')
    } else {
      const project = await ctx.workspaceRegistry.create(workspace)
      owner.assertCurrent()
      id = (await ctx.sessionController.create({ workspaceId: project.id })).sessionId
    }
    owner.assertCurrent()
    const selected = await owner.agent.select(id)
    owner.assertCurrent()
    return selected
  })
  handlePage('rove:sessions:select', async (address, id: unknown, agentPreset: unknown) => {
    const owner = conversationOwner(ctx)
    if (agentPreset !== undefined && (typeof agentPreset !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(agentPreset))) throw new Error('Invalid Agent preset identifier')
    const creating = id === undefined || (id === null && agentPreset !== undefined)
    let selected: string
    if (creating && address?.selection) {
      const workspace = await ctx.workspaceRegistry.create(address.selection.workspace)
      owner.assertCurrent()
      const created = await ctx.sessionController.create({ workspaceId: workspace.id, agentPreset })
      owner.assertCurrent()
      selected = await owner.agent.select(created.sessionId)
    } else selected = await owner.agent.select(creating ? undefined : sessionId(id), agentPreset)
    owner.assertCurrent()
    send('rove:sessions:changed', null)
    return selected
  })
  handle('rove:sessions:rename', async (id: unknown, title: unknown) => {
    if (typeof title !== 'string' || !title.trim() || title.length > 500) throw new Error('Enter a conversation title (up to 500 characters)')
    const renamed = await ctx.agent.rename(sessionId(id), title)
    send('rove:sessions:changed', null)
    return renamed
  })
  routes.set('rove:remote:request', ([id, path, message], signal, address) => withRemoteSignal(address, id, signal, transport => transport.request(id, path, message)))
  handlePage('rove:client:boot', async address => {
    await layouts.openClient(address?.clientId)
    if (address && windowClosures.has(address.windowId)) throw new Error('The native window is closed')
    if (address && !pages.has(address.pageId)) pages.set(address.pageId, { windowId: address.windowId, clientId: address.clientId, transport: clientTransport.createPage() })
    if (address) pageFor(address)
    return clientTransport.boot()
  })
  routes.set('rove:remote:open', ([id, endpoint, payload], signal, address) => withRemoteSignal(address, id, signal, transport => transport.open(id, endpoint, payload)))
  routes.set('rove:remote:next', ([id], signal, address) => withRemoteSignal(address, id, signal, transport => transport.next(id)))
  handlePage('rove:remote:close', (address, id) => {
    if (address && !pages.has(address.pageId)) return
    return transportFor(address).close(id)
  })
  handle('rove:agent', (input: unknown, id: unknown, captures: unknown) => {
    if (typeof input !== 'string' || input.length > 32000) throw new Error('Invalid agent input')
    return inSession(id ?? undefined, () => ctx.agent.run(input, parseTerminalContexts(captures)))
  })
  routes.set('rove:agent:submit', ([input, id, mode, requestId, captures, content, address], signal) => address == null
    ? inSession(id, () => ctx.agent.submit(input, mode, requestId, captures, content))
    : submitSubagentInput(ctx, input, id, mode, requestId, captures, content, address, signal))
  handle('rove:agent:cancel', (id: unknown) => inSession(id, () => ctx.agent.cancel(true)))
  handle('rove:job:stop', (id: unknown, owner: unknown) => {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*-\d+$/.test(id) || id.length > 100) throw new Error('Invalid job identifier')
    return inSession(owner, () => ctx.agent.stopJob(id))
  })
  handleRemote('rove:model:configure', async (profile: ModelProfile | null, catalog?: ModelCatalog, selectCurrent = true, targetSessionId?: string | null) => {
    // Optional positional arguments cross the native JSON array as null.
    const selected = targetSessionId == null ? ctx.session.selectedId : sessionId(targetSessionId)
    if (readApplicationActivity(ctx).agentBusy) throw new Error('Wait for all running tasks to finish or cancel them before changing models')
    await ctx.model.configure(profile, catalog)
    // A configured terminal-only composition has no conversation to open or
    // select. Its saved model catalog remains available for later composition.
    if (!ctx.get('agent')) return ctx.model.status()
    const selection = ctx.model.selection()
    const previous = ctx.agentDefaultModel.currentSelection()
    if (selection && (selectCurrent || previous.model === 'unconfigured')) await ctx.agentDefaultModel.saveSelection(selection)
    if (!selection && selectCurrent) await ctx.agentDefaultModel.saveSelection({ provider: 'rove', model: 'unconfigured' })
    // The original controller restores each conversation's logged route. Only
    // an explicit native Use action changes the selected conversation.
    await runtime.startSession()
    if (targetSessionId != null) await ctx.agent.select(selected)
    await inSession(selected, async () => {
      if (selection && selectCurrent) await ctx.sessionController.selectModel({ sessionId: ctx.agent.native().id, ...selection })
      await ctx.session.append('session/status', { status: 'model-configured', provider: profile?.provider, model: profile?.model })
    })
    return ctx.model.status()
  })
  handleRemote('rove:model:status', () => ctx.model.status())
  handleRemote('rove:model:migration:review', (id: string) => prepareModelMigration(ctx, id))
  handleRemote('rove:model:migration:move', (id: string, profile: ModelProfile, revision: number) => {
    if (readApplicationActivity(ctx).agentBusy) throw new Error('Wait for all running tasks to finish or cancel them before changing models')
    return migrateModelProfile(ctx, id, profile, revision)
  })
  handleRemote('rove:model:test', (profile: unknown) => {
    if (pendingTest) throw new Error('A connection test is already running')
    testAbort = new AbortController()
    return pendingTest = testModelProfile(profile, testAbort.signal).finally(() => { testAbort = undefined; pendingTest = undefined })
  })
  handleRemote('rove:model:test:cancel', () => { testAbort?.abort(new Error('Connection test cancelled')) })
  handle('rove:module:create', input => ctx.modules.createGenerated(input, 'local'))
  handle('rove:module:remove', name => inModule(name, () => ctx.modules.unregister(name)))
  handle('rove:module:inspect', name => ctx.modules.inspect(name))
  handle('rove:module:import', (value, name, workspace) => {
    if (workspace !== ctx.workspace.rootDir) throw new Error('The workspace changed. Open import again in the destination project.')
    return ctx.modules.proposeImport(value, name)
  })
  handle('rove:module:export', (name, digest, options, destination) => ctx.modules.exportPackage(name, digest, options, destination))
  handle('rove:module:load', (name, digest) => inModule(name, () => ctx.modules.mountManifest(name, digest, undefined, 'prepare')))
  handle('rove:module:scan', () => ctx.modules.loadProjectModules())
  handle('rove:module:startup:set', (name, enabled, digest) => inModule(name, () => ctx.modules.setStartup(name, enabled, digest)))
  handleRemote('rove:module:startup:read', (id: unknown) => inSession(id, async () => {
    await ctx.modules.openProject()
    return ctx.modules.startupClients()
  }))
  handle('rove:module:stop', name => inModule(name, () => ctx.modules.stop(name)))
  handle('rove:module:stop-all', () => appRuntime.stopModules())
  handle('rove:draft:inspect', id => ctx.modules.inspectDraft(id))
  handle('rove:draft:apply', async (id, digest, mode?: unknown) => {
    if (mode != null && mode !== 'save' && mode !== 'run') throw new Error('Choose whether to save or run the reviewed module')
    const draft = await ctx.modules.inspectDraft(id)
    const owner = ctx.modules.ownerSession(draft.manifest.name) ?? (draft.origin && ctx.agent.statusFor(draft.origin.sessionId) ? draft.origin.sessionId : undefined)
    return inSession(owner, () => ctx.modules.applyDraft(id, digest, mode === 'save' ? 'save' : 'prepare'))
  })
  handle('rove:draft:dismiss', id => ctx.modules.dismissDraft(id))
  const identifier = (value: unknown) => {
    if (typeof value !== 'string' || !/^[a-z0-9-]{1,100}$/.test(value)) throw new Error('Invalid plugin or package identifier')
    return value
  }
  const inPlugin = <T>(value: unknown, work: (id: string) => T): T => {
    const id = identifier(value)
    const plugin = ctx.dynamicModules.all().find(plugin => plugin.pluginId === id)
    if (!plugin) throw new Error('This plugin is no longer available')
    return inSession(plugin.sessionId, () => work(id))
  }
  handle('rove:plugin:inspect', (id, version) => inPlugin(id, id => ctx.dynamicModules.inspect(id, identifier(version))))
  handle('rove:plugin:run', (id, version) => inPlugin(id, id => ctx.dynamicModules.run(id, identifier(version))))
  handle('rove:plugin:stop', id => inPlugin(id, id => ctx.dynamicModules.stop(id)))
  handle('rove:plugin:remove', id => inPlugin(id, id => ctx.dynamicModules.remove(id)))
  handle('rove:plugin:save', (id, version, name) => inPlugin(id, id => ctx.dynamicModules.save(id, identifier(version), identifier(name))))
  handle('rove:plugin:activated', id => inPlugin(id, id => ctx.modules.markEnabled(id)))
  handlePage('rove:terminal:create', async (address, id: unknown, name: unknown, historyOptions: unknown) => {
    if (address) pageFor(address)
    if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id) || terminals.has(id)) throw new Error('Invalid terminal id')
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 80)) throw new Error('Invalid terminal name')
    const saved = historyOptions as { tabId?: unknown; restore?: unknown; workspace?: unknown } | undefined
    if (saved !== undefined && (typeof saved.tabId !== 'string' || !/^[\w-]{1,100}$/.test(saved.tabId) || typeof saved.restore !== 'boolean')) throw new Error('Invalid terminal history request')
    const workspaceRoot = await workspaceDirectory(saved?.workspace, address)
    if (address) pageFor(address)
    if (!modulePreferences.read(workspaceRoot, address?.clientId).enabled) throw new Error('Terminal is disabled in this workspace. Enable it in Modules.')
    if (terminals.has(id)) throw new Error('Terminal already exists')
    if (saved && [...terminals.values()].some(owner => owner.workspace === workspaceRoot && owner.tabId === saved.tabId && owner.clientId === address?.clientId)) throw new Error('This tab already has a terminal. Reload to reconnect.')
    const owner: TerminalOwner = { workspace: workspaceRoot, tabId: saved?.tabId as string ?? id, name: name as string ?? id, pending: true,
      windowId: address?.windowId ?? 'default', clientId: address?.clientId, pages: new Set() }
    terminals.set(id, owner)
    try {
      owner.opening = (async () => {
        const restored = saved ? await history.bind(id, saved.tabId as string, saved.restore as boolean, workspaceRoot, address?.clientId) : undefined
        const restore = restored?.output
        if (terminals.get(id) !== owner) { await history.release(id); throw new Error('Terminal closed during startup') }
        const result = await ctx.terminal.openSession({
          id, workspaceRoot, name: name as string | undefined, cols: restore?.cols ?? 120, rows: restore?.rows ?? 32, connected: false,
          restore,
          restoreDirectory: restored?.directory,
          onRestore: output => { if (terminals.get(id) === owner) send('rove:terminal:data', { id, ...output, restored: true }) },
          onData: (data, sequence) => { if (terminals.get(id) === owner) send('rove:terminal:data', { id, data, sequence }) },
          onExit: exit => { if (terminals.get(id) === owner) { owner.exit = exit; send('rove:terminal:exit', { id, ...exit }) } },
        })
        owner.pending = false
        owner.directoryWarning = result.directoryWarning
        return result
      })()
      return await owner.opening
    } catch (error) { if (terminals.get(id) === owner) terminals.delete(id); await history.release(id); throw error }
  })
  handlePage('rove:terminal:connect', async (address, id: unknown, tabId: unknown, directory: unknown): Promise<NativeTerminalConnection> => {
    const page = address && pageFor(address)
    const version = pageVersion
    const owner = typeof id === 'string' ? terminals.get(id) : undefined
    if (address && owner?.windowId !== address.windowId) throw new Error('This terminal belongs to another window')
    if (!owner || typeof tabId !== 'string' || owner.tabId !== tabId || owner.workspace !== await workspaceDirectory(directory, address)) throw new Error('This terminal does not belong to the selected workspace tab')
    await owner.opening
    const output = await ctx.terminal.connectSession(id as string)
    if (terminals.get(id as string) !== owner) throw new Error('This terminal closed while reconnecting')
    if (address ? pages.get(address.pageId) !== page : pageVersion !== version) throw new Error('The page changed while reconnecting')
    owner.pages.add(address?.pageId ?? 'default')
    ctx.terminal.setSessionConnected(id as string, true)
    return { output, info: { ...ctx.terminal.sessionInfo(id as string), tabId }, exit: owner.exit,
      directoryWarning: owner.directoryWarning, historyError: owner.historyError }
  })
  // Existing terminal identities belong to this native Host. User input and
  // display operations do not require a live conversation Agent.
  const terminalFor = (address: NativeClientAddress | undefined, id: unknown) => {
    if (address) pageFor(address)
    const owner = typeof id === 'string' ? terminals.get(id) : undefined
    if (!owner) throw new Error('This terminal is closed')
    if (address && owner.windowId !== address.windowId) throw new Error('This terminal belongs to another window')
    return owner
  }
  handlePage('rove:terminal:write', async (address, data) => {
    if (address) terminalFor(address, data?.id)
    if (terminals.has(data?.id) && typeof data.value === 'string' && data.value.length <= 65536) await ctx.terminal.writeSession(data.id, data.value)
  })
  handlePage('rove:terminal:resize', async (address, data) => {
    if (address) terminalFor(address, data?.id)
    if (terminals.has(data?.id) && [data.cols, data.rows].every(n => Number.isInteger(n) && n > 0 && n <= 1000)) await ctx.terminal.resizeSession(data.id, data.cols, data.rows)
  })
  const closeTerminal = async (id: string) => {
    const owner = terminals.get(id)
    if (!owner || !terminals.delete(id)) return
    const terminal = ctx.get('terminal')
    try { await history.release(id) }
    finally { await terminal?.closeSession(id) }
    await owner.opening?.catch(() => undefined)
  }
  let terminalReconciliation: Promise<void> = Promise.resolve()
  const reconcileTerminalModules = () => {
    const next = terminalReconciliation.catch(() => undefined).then(async () => {
      const closed = await Promise.allSettled([...terminals].filter(([, owner]) => !modulePreferences.read(owner.workspace, owner.clientId).enabled).map(([id]) => closeTerminal(id)))
      const failure = closed.find(result => result.status === 'rejected')
      send('rove:terminal:module-changed', failure?.status === 'rejected' ? String(failure.reason) : null)
      if (failure?.status === 'rejected') throw failure.reason
    })
    terminalReconciliation = next
    return next
  }
  onModulePreferencesChanged = reconcileTerminalModules
  handlePage('rove:terminal:module-read', async (address, directory) => {
    if (address) pageFor(address)
    const workspace = await workspaceDirectory(directory, address)
    return { ...modulePreferences.read(workspace, address?.clientId), sessions: [...terminals].filter(([, owner]) => owner.workspace === workspace && owner.clientId === address?.clientId).map(([id, owner]) => ({ id, name: owner.name })) }
  })
  handlePage('rove:terminal:module-set', async (address, directory, enabled) => {
    if (address) pageFor(address)
    const workspace = await workspaceDirectory(directory, address)
    if (address) pageFor(address)
    const result = await modulePreferences.setTerminal(workspace, enabled, address?.clientId)
    await reconcileTerminalModules()
    return result
  })
  handlePage('rove:terminal:close', (address, id) => {
    if (!terminals.has(id)) return
    terminalFor(address, id)
    return closeTerminal(id)
  })
  // Capability disposal also owns retained terminals in projects this page
  // has not visited. Ordinary page release leaves their Host owners running.
  handlePage('rove:terminal:close-all', address => {
    if (address) pageFor(address)
    return Promise.all([...terminals].filter(([, owner]) => !address || owner.windowId === address.windowId).map(([id]) => closeTerminal(id))).then(() => undefined)
  })
  handlePage('rove:terminal:history-save', async (address, id) => {
    terminalFor(address, id)
    await history.retry(id)
  })
  handlePage('rove:terminal:list', async (address, directory): Promise<NativeTerminalInfo[]> => {
    if (address) pageFor(address)
    const workspace = await workspaceDirectory(directory, address)
    const own = (owner: TerminalOwner | undefined): owner is TerminalOwner => Boolean(owner && (!address || owner.windowId === address.windowId))
    const live = ctx.terminal.listSessions(workspace).filter(terminal => own(terminals.get(terminal.id)))
      .map(terminal => ({ ...terminal, tabId: terminals.get(terminal.id)!.tabId }))
    for (const [id, owner] of terminals) if (own(owner) && owner.workspace === workspace && owner.pending && !live.some(terminal => terminal.id === id)) {
      live.push({ id, tabId: owner.tabId, name: owner.name, workspaceRoot: workspace, initialCwd: workspace, phase: 'starting', revision: 0 })
    }
    return live
  })
  handlePage('rove:terminal:commands', (address, id: string) => {
    terminalFor(address, id)
    return ctx.terminal.listCommands(id)
  })
  handlePage('rove:terminal:command-capture', (address, id: string, commandId: unknown) => {
    terminalFor(address, id)
    if (typeof commandId !== 'string' || commandId.length > 100) throw new Error('Invalid terminal command')
    return ctx.terminal.readCommand(id, commandId)
  })
  handlePage('rove:terminal:capture', (address, id: string, selection: unknown) => {
    terminalFor(address, id)
    if (selection === undefined) return ctx.terminal.readSession(id)
    if (typeof selection !== 'string' || selection.length > 1024 * 1024) throw new Error('Invalid terminal selection')
    return ctx.terminal.captureSelection(id, selection)
  })
  handlePage('rove:terminal:rename', (address, id: string, name: unknown) => {
    terminalFor(address, id)
    if (typeof name !== 'string') throw new Error('Invalid terminal name')
    ctx.terminal.renameSession(id, name)
  })
  ctx.on('rove/session-event', event => send('rove:session:event', event))
  ctx.on('agent/status', () => send('rove:sessions:changed', null))
  // Refresh the native projection through the Client's retained selection
  // after original dependency activation has made the controller usable.
  let sessionProviderStarted = false
  ctx.inject(['agent', 'sessionController'], scope => {
    let announced = false
    scope.inject({ loader: { await: true } }, () => {
      if (announced) return
      announced = true
      if (sessionProviderStarted) send('rove:sessions:provider-restored', null)
      sessionProviderStarted = true
      send('rove:sessions:changed', null)
    })
  })
  ctx.on('llm/adapters-updated', () => send('rove:model:changed', null))
  ctx.on('terminal/change', event => { if (terminals.has(event.id)) send('rove:terminal:changed', event) })
  ctx.on('module/views', (views, workspace) => send('rove:module:views', { views, workspace }))
  ctx.on('module/registry', () => send('rove:module:changed', null))
  ctx.jobs.onJobsChanged(changedOwner => {
    if (changedOwner === undefined || ctx.get('agent')?.statusFor(changedOwner.id)) send('rove:jobs:changed', null)
  })
  const releasePage = async (address?: NativeClientAddress) => {
    if (address && !pages.has(address.pageId)) return
    const page = address && pageFor(address, true)
    if (address) pages.delete(address.pageId)
    else pageVersion++
    const terminal = ctx.get('terminal')
    for (const [id, owner] of terminals) {
      if (owner.pages.delete(address?.pageId ?? 'default')) terminal?.setSessionConnected(id, owner.pages.size > 0)
    }
    // The original transport snapshots the departing page's calls. The next
    // page reconnects these Host-owned processes through their existing IDs.
    if (page) await page.transport.dispose()
    else {
      const previous = legacyTransport
      legacyTransport = undefined
      await previous?.dispose()
    }
    // The original Client inspect registry can republish after another page
    // clears its mirrored manifest during disposal. Keep its original API.
    if (pages.size > 0) send('rove:client:refresh-inspection', null)
  }
  handlePage('rove:release-page', releasePage)
  handleRemote('rove:close-window', async (windowId: unknown) => {
    if (typeof windowId !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(windowId)) throw new Error('Invalid native window identity')
    let closing = windowClosures.get(windowId)
    if (!closing) {
      closing = Promise.resolve().then(async () => {
        await Promise.all([...pages].filter(([, page]) => page.windowId === windowId).map(([pageId, page]) => releasePage({ pageId, windowId, clientId: page.clientId })))
        await Promise.all([...terminals].filter(([, owner]) => owner.windowId === windowId).map(([id]) => closeTerminal(id)))
        layouts.releaseWindow(windowId)
      })
      windowClosures.set(windowId, closing)
    }
    await closing
  })

  const application = {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url)
      if (['/api/session/uploadFileBinary', '/api/present.open', '/api/present.host', '/api/rove.media'].includes(url.pathname)) return ctx.connection.createSharedFetchHandler('/api').fetch(request)
      if (url.pathname === '/plugins/events') {
        if (!development) return new Response('Plugin development is disabled', { status: 404 })
        // Keep Harness's original route, watcher and SSE response. Only the
        // carrier changes: local HTTP → existing Host pipe → native protocol.
        return fetch(new Request(`http://127.0.0.1:${ctx.webServer.port}/plugins/events`, {
          method: request.method, signal: request.signal,
        }))
      }
      if (url.pathname.startsWith('/plugins/')) return clientTransport.fetchBundle(request)
      if (url.pathname === '/module-export' && request.method === 'POST') {
        try {
          const message: unknown = await request.json()
          if (!message || typeof message !== 'object' || !('name' in message) || typeof message.name !== 'string'
            || !('digest' in message) || typeof message.digest !== 'string' || !('options' in message)
            || !message.options || typeof message.options !== 'object' || !('name' in message.options) || typeof message.options.name !== 'string'
            || !('version' in message.options) || typeof message.options.version !== 'string') throw new Error('Invalid module export request')
          const address = readNativeClientAddress('client' in message ? message.client : undefined)
          if (!address?.selection) throw new Error('Choose a remote workspace before exporting a module')
          const { name, digest } = message
          const options = { name: message.options.name, version: message.options.version }
          return await moduleDownloads.response(destination => inSelectedSession(address,
            () => ctx.modules.exportPackage(name, digest, options, destination)), request.signal)
        } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
        }
      }
      if (url.pathname === '/events') {
        let current: ReadableStreamDefaultController<Uint8Array>
        const forget = () => {
          events.delete(current)
          request.signal.removeEventListener('abort', close)
        }
        const close = () => {
          if (!events.has(current)) return
          forget()
          current.close()
        }
        const body = new ReadableStream<Uint8Array>({
          start(controller) { current = controller; events.set(current, close); request.signal.addEventListener('abort', close, { once: true }); if (request.signal.aborted) close() },
          cancel: forget,
        })
        return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } })
      }
      if (url.pathname !== '/invoke' || request.method !== 'POST') return new Response('Unknown route', { status: 404 })
      try {
        const message: unknown = await request.json()
        if (!message || typeof message !== 'object' || !('channel' in message) || typeof message.channel !== 'string' || !('args' in message) || !Array.isArray(message.args)) throw new Error('Invalid application request')
        const route = routes.get(message.channel)
        if (!route) throw new Error('Unknown application method')
        const address = readNativeClientAddress('client' in message ? message.client : undefined)
        return Response.json({ result: await route(message.args, request.signal, address) })
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
      }
    },
    async dispose() {
      for (const close of events.values()) close()
      testAbort?.abort(new Error('Application is closing'))
      await pendingTest
      try { await history.checkpointIfAvailable() }
      finally { try { await closeSsh?.() } finally { try { await moduleDownloads.dispose() } finally { try { await clientTransport.closeAll() } finally { await runtime.dispose() } } } }
    },
  }
  let remote: RemoteHostAddress | undefined
  if (options.remote) {
    try {
      // As in the CLI, mount the original saved provider catalog once at Host
      // startup. Reconnecting a desktop must not reconfigure model selection.
      if (ctx.get('model')) await ctx.model.configure(ctx.model.profile)
      remote = await mountRemoteHostTransport(ctx, request => application.fetch(request), options.remote.port,
        options.remote.stop ? { instanceId: hostInfo.instanceId, stop: options.remote.stop } : undefined)
    }
    catch (error) { await application.dispose(); throw error }
  }
  return { ...application, remote }
}
