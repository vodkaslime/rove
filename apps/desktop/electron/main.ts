import { localizeMenu } from './locale-menu.js'
import { desktopLanguage, languageSnapshot, languageTranslator, readLanguage, setNativeLanguage, nativeLanguage, type LanguageSnapshot } from './locale.js'
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, nativeImage, protocol, safeStorage, screen, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { readClipboardImages, completeDocumentClipboard } from './document-clipboard.js'
import { createRequire } from 'node:module'
import { stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DesktopHostProcess } from '@rove/harness-desktop'
import { DesktopProjectManager, type DesktopProjectHooks, type DesktopProjectMutation } from '@rove/harness-desktop/project-manager'
import { profileMigrationHooks } from './profile-migration.js'
import { resolveDesktopPaths } from '@rove/harness-desktop/paths'
import { DESKTOP_IPC } from '@rove/harness-desktop/ipc'
import { claimDesktopSingleInstance } from '@rove/harness-desktop/single-instance'
import { serveDesktopAsset } from '@rove/harness-desktop/static-assets'
import { invokeChannels, sendChannels } from './host-channels.js'
import { createDesktopModels } from './model-profiles.js'
import type { ModelConnectionResult, SaveModelProfile } from './model-types.js'
import type { ModelProfile } from '@rove/runtime'
import { selectedModuleSource } from './module-import.js'
import { workspaceDirectory, workspaceHistory } from './workspaces.js'
import { SavedConnections } from './saved-connections.js'
import { NativeSshConnections } from './native-ssh-connections.js'
import { PackageProgress } from './package-progress.js'
import { CoreProfileEditor } from './core-profile.js'
import { prepareDesktopApplicationData } from './application-data-startup.js'
import { legacyApplicationDataStatus } from './application-data-migration.js'
import { legacyDataDecisions, type LegacyDataRevision } from './application-data-decisions.js'
import { reviewApplicationData, reviewedLegacyRevisions } from './application-data-review.js'
import { DesktopUpdates } from './desktop-updates.js'
import { assertConversationDeletionReview } from '@rove/runtime/application-data'
import { deleteConversationHistory } from './conversation-deletion.js'
import { readConversationDeletions } from './conversation-deletion-record.js'
import type { reviewDesktopConversationDeletion } from './conversation-deletion-review.js'
import type { NativeClientAddress } from './client-address.js'
import { fitWindowBounds, workspaceWindowState, type SavedWorkspaceWindow } from './window-state.js'
import { RemoteWorkspaceWindows } from './remote-workspace-windows.js'
import { invokeHost } from './native-host-request.js'
import { clientAllowsClose, drainClientPage } from './client-drain.js'
import { desktopAppearance, readAppearance, appearanceBackground, type AppearanceSnapshot } from './appearance.js'
import { waitForStartupPaint } from './startup-paint.js'
import { desktopIcon } from './brand.js'
import { cancelDocumentPdf, renderDocumentPdf } from './document-pdf.js'

// The original AppImage updater inherits the native settings path but drops
// argv. Restore both native and Chromium storage before claiming the profile.
// Consume its restart marker so later child launches use ordinary selection.
if (process.platform === 'linux') {
  const updating = process.env.APPIMAGE_SILENT_INSTALL === 'true'
  delete process.env.APPIMAGE_SILENT_INSTALL
  const settings = process.env.ROVE_SETTINGS_PATH
  if (updating && settings && !app.commandLine.hasSwitch('user-data-dir')) {
    if (!isAbsolute(settings) || basename(settings) !== 'settings.json') throw new Error('The AppImage restart has an invalid native settings path.')
    app.setPath('userData', dirname(settings))
    app.setPath('sessionData', dirname(settings))
  }
  if (updating) {
    // Native focus changes these values during a run. The original updater
    // inherits them; its restart restores the saved complete window set.
    delete process.env.ROVE_WORKSPACE
    delete process.env.ROVE_SESSION_ID
  }
}

const here = dirname(fileURLToPath(import.meta.url))
const rendererFile = join(here, '../renderer/index.html')
const rendererUrl = 'rove-plugin://app/index.html'
const remoteWindows = new RemoteWorkspaceWindows(dirname(rendererFile), join(here, 'preload.cjs'), windowTranslator, () => appearanceBackground(appearance?.read()))
const managerFile = createRequire(import.meta.url).resolve('@rove/harness-desktop/renderer/plugin-manager.html')
let host: DesktopHostProcess | undefined
let sshConnections: NativeSshConnections | undefined
// The focused window owns app-menu gestures; request ownership is always by sender.
let window: BrowserWindow | undefined
interface WorkspaceWindow {
  window: BrowserWindow
  workspace: string
  sessionId?: string
  initialized: boolean
  loading?: boolean
  failure?: Error
  projects: Set<string>
  pageGeneration: number
  pageAddress?: NativeClientAddress
}
const windows = new Map<number, WorkspaceWindow>()
// Retain Electron's menu accelerators without a second navigation row. Alt
// must not reveal a hidden bar over the application's own header.
function hideWindowMenu(target: BrowserWindow) {
  if (process.platform === 'darwin') return
  target.setAutoHideMenuBar(false)
  target.setMenuBarVisibility(false)
}
app.on('browser-window-created', (_event, target) => hideWindowMenu(target))
function installApplicationMenu(menu: Menu) {
  Menu.setApplicationMenu(menu)
  for (const target of BrowserWindow.getAllWindows()) hideWindowMenu(target)
}
const closingProjects = new Map<string, Promise<void>>()
let openingWindow: Promise<unknown> = Promise.resolve()
let creatingWindow = false
const focusedWindow = () => window && windows.get(window.webContents.id)
const liveWindow = (record: WorkspaceWindow) => !record.window.isDestroyed() && windows.get(record.window.webContents.id) === record
function senderWindow(event: IpcMainEvent | IpcMainInvokeEvent) {
  const record = windows.get(event.sender.id)
  if (!record || !authorized(event, record.window)) throw new Error('Untrusted renderer')
  return record
}
function reloadWindows() {
  for (const record of windows.values()) if (!record.window.isDestroyed()) record.window.webContents.reload()
}
function focusWindow(record: WorkspaceWindow, workspace = record.workspace) {
  if (record.window.isMinimized()) record.window.restore()
  record.window.show(); record.window.focus()
  if (workspace !== record.workspace) record.window.webContents.send('rove:workspaces:navigate', workspace)
}
const projectOwner = (workspace: string) => [...windows.values()].find(record => record.projects.has(workspace))
let pluginWindow: BrowserWindow | undefined
let pluginRemoteTarget: ReturnType<RemoteWorkspaceWindows['pluginManager']> | undefined
let stopping = false
let checkingQuit = false
let shellInstallerOwnsQuit = false
let installerSettingsDrain: Promise<void> | undefined
let updates: DesktopUpdates | undefined
let drainingClient = false
let events: AbortController | undefined
let mutating: Promise<unknown> | undefined
let remotePackageOperation = false
let generation = 0
let appearance: ReturnType<typeof desktopAppearance> | undefined
const clientAppearances = new Map<number, AppearanceSnapshot>()
let hasManagedRuntime = false
const clientLanguages = new Map<number, LanguageSnapshot>()
let lastLanguageOwner: number | undefined
let localLanguage = () => languageSnapshot(app.getLocale() || 'en')
// Local operations retain the local preference while remote workspaces have focus.
const t = languageTranslator(() => localLanguage())
function windowTranslator(owner: number) {
  return languageTranslator(() => clientLanguages.get(owner) ?? localLanguage())
}
function managerLanguage() {
  const owner = pluginRemoteTarget?.ownerId ?? window?.webContents.id
  return owner === undefined ? localLanguage() : clientLanguages.get(owner) ?? localLanguage()
}
setNativeLanguage(() => {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && focused === pluginWindow) return managerLanguage()
  // Menus retain the last workspace presentation while another application has focus.
  const owner = focused?.webContents.id ?? lastLanguageOwner ?? window?.webContents.id
  return owner === undefined ? localLanguage() : clientLanguages.get(owner) ?? localLanguage()
})
function refreshNativeLanguage() {
  if (stopping || shellInstallerOwnsQuit) return
  localizeMenu(Menu.getApplicationMenu(), hasManagedRuntime)
  updates?.refreshMenu()
  if (pluginWindow && !pluginWindow.isDestroyed()) pluginWindow.webContents.send('rove:language:changed')
}

function managerAppearance() {
  if (typeof pluginRemoteTarget?.id === 'number') return clientAppearances.get(pluginRemoteTarget.id) ?? appearance!.read()
  if (pluginRemoteTarget) return appearance!.read()
  return [...clientAppearances].find(([id]) => windows.has(id))?.[1] ?? appearance!.read()
}
function refreshManagerAppearance() {
  const background = appearanceBackground(appearance?.read())
  for (const [id, record] of windows) if (!record.window.isDestroyed()) record.window.setBackgroundColor(appearanceBackground(clientAppearances.get(id) ?? appearance?.read()) || background)
  if (pluginWindow && !pluginWindow.isDestroyed()) pluginWindow.setBackgroundColor(background)
  if (appearance && pluginWindow && !pluginWindow.isDestroyed()) pluginWindow.webContents.send('rove:appearance:changed', managerAppearance())
}
let desktopModels: Awaited<ReturnType<typeof createDesktopModels>> | undefined
let startupError: Error | undefined
let startingRuntime: Promise<void> | undefined
let switching: Promise<unknown> | undefined
let workspaces!: ReturnType<typeof workspaceHistory>
let windowState!: ReturnType<typeof workspaceWindowState>
let restoringWindowSet = true
let windowSaveTimer: ReturnType<typeof setTimeout> | undefined
let legacyData!: ReturnType<typeof legacyDataDecisions>
// Failed first-visit imports must remain reviewable without becoming successful navigation history.
const legacyReviewWorkspaces = new Set<string>()
let workspaceWarning: string | undefined
let managementRegistered = false
const packageProgress = new PackageProgress()
// Keep an explicit deployment override distinct from the default chosen at startup.
const configuredDataHome = process.env.ROVE_DATA_HOME
let rememberingSession: Promise<void> = Promise.resolve()
type ApplicationActivity = ReturnType<typeof import('./application-state.js').readApplicationActivity>

function windowSnapshot(): SavedWorkspaceWindow[] {
  const records = [...windows.values()].filter(liveWindow)
  // The focused window comes first without storing transient WebContents IDs.
  const focused = focusedWindow()
  if (focused && records.includes(focused)) records.splice(0, 0, ...records.splice(records.indexOf(focused), 1))
  return records.map(record => ({ workspace: record.workspace, sessionId: record.sessionId,
    projects: [...record.projects], bounds: record.window.getNormalBounds(), maximized: record.window.isMaximized() }))
}
async function saveWindowState() {
  clearTimeout(windowSaveTimer)
  windowSaveTimer = undefined
  if (!windowState || restoringWindowSet) return
  const snapshot = windowSnapshot()
  // Closing the last native window keeps that last window for the next launch.
  if (snapshot.length) await windowState.save(snapshot)
  else await windowState.settled()
}
function scheduleWindowSave() {
  if (restoringWindowSet || stopping) return
  clearTimeout(windowSaveTimer)
  windowSaveTimer = setTimeout(() => {
    void saveWindowState().catch(error => {
      workspaceWarning = `Could not save workspace windows. ${error instanceof Error ? error.message : String(error)}`
      send('rove:model:changed', null)
    })
  }, 150)
}

async function restoreWindow(record: WorkspaceWindow, initial?: { workspace: string; sessionId: string }) {
  const t = windowTranslator(record.window.webContents.id)
  record.loading = true
  try {
    const workspace = await workspaceDirectory(record.workspace)
    const owner = projectOwner(workspace)
    if (owner && owner !== record) throw new Error(t("This project is already open in another workspace window."))
    record.workspace = workspace
    // Adopt the initial Host conversation once. Other windows use their own IDs.
    if (!record.initialized && !record.sessionId && initial?.workspace === workspace) record.sessionId = initial.sessionId
    const selected = await invoke('rove:workspace:select', workspace, record.sessionId) as string | null
    if (selected !== null) {
      record.sessionId = selected
      if (workspaces.session(workspace) !== selected) await workspaces.rememberSession(workspace, selected)
    }
    record.initialized = true
    record.projects.add(workspace)
    record.failure = undefined
  } catch (error) {
    record.failure = new Error(`Could not restore ${record.workspace}. ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  } finally { record.loading = false }
}

/** Restore each native selection through the original Workspace/Session owners. */
async function restoreWindows() {
  const activity = await invoke('rove:activity') as ApplicationActivity
  const initial = activity.conversationAvailable
    ? await invoke('rove:sessions:location', activity.sessionId) as { workspace: string; sessionId: string } : undefined
  for (const record of windows.values()) {
    await restoreWindow(record, initial)
  }
}

async function rememberActiveWorkspace() {
  const record = focusedWindow()
  if (!record || record.failure) return
  await workspaces.opened(record.workspace, record.sessionId)
  process.env.ROVE_WORKSPACE = record.workspace
  if (record.sessionId) process.env.ROVE_SESSION_ID = record.sessionId
  else delete process.env.ROVE_SESSION_ID
}

/** Persist Client selection in arrival order, including original sidebar navigation. */
function rememberSession(record: WorkspaceWindow, id: string) {
  const active = host
  const operation = rememberingSession.then(async () => {
    if (!active || active !== host || !liveWindow(record)) return record.sessionId
    // A refresh is not navigation. Rewriting shared Settings for every page
    // refresh would make different windows continually invalidate each other.
    if (record.sessionId === id) return id
    const location = await invoke('rove:sessions:location', id) as { sessionId: string; workspace: string }
    await closingProjects.get(location.workspace)
    if (active !== host || !liveWindow(record)) return record.sessionId
    const owner = projectOwner(location.workspace)
    if (owner && owner !== record) {
      focusWindow(owner, location.workspace)
      return record.sessionId
    }
    record.workspace = location.workspace
    record.sessionId = id
    record.projects.add(location.workspace)
    scheduleWindowSave()
    if (workspaces.last() !== location.workspace || workspaces.session(location.workspace) !== id) await workspaces.opened(location.workspace, id)
    if (focusedWindow() === record) {
      process.env.ROVE_WORKSPACE = location.workspace
      process.env.ROVE_SESSION_ID = id
    }
    return id
  })
  rememberingSession = operation.then(() => undefined, () => undefined)
  return operation
}

async function stopHost() {
  await desktopModels?.models.settled()
  await rememberingSession
  events?.abort()
  const active = host
  if (!active) return
  drainingClient = true
  try {
    const results = await Promise.allSettled([...windows.values()].map(stopClient))
    const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
    if (errors.length) throw new AggregateError(errors, 'Some Client windows could not finish closing')
  }
  finally {
    drainingClient = false; host = undefined
    try { await sshConnections?.releaseHost(active) } finally { await active.stop() }
  }
}

/** Drain the original Client context while its Remote transport is still available. */
async function stopClient(record: WorkspaceWindow) {
  const page = record.window.webContents
  if (page.isDestroyed() || record.pageGeneration !== generation) return
  await drainClientPage(page)
}

/** Switch the complete application composition, retaining the previous project on failure. */
async function reopenWorkspace(record: WorkspaceWindow, path: unknown, importing = false, reconcile?: readonly LegacyDataRevision[], newWindow = false) {
  const t = windowTranslator(record.window.webContents.id)
  if (switching || mutating || stopping || startingRuntime || creatingWindow || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
  let reload = false
  const operation = (async () => {
    await rememberingSession
    const target = await workspaceDirectory(path)
    legacyReviewWorkspaces.add(target)
    const previous = record.workspace
    const owner = projectOwner(target)
    if (owner && owner !== record) { focusWindow(owner, target); return { changed: true } }
    if (target === previous && host && !importing) return { changed: false }
    const state = host ? await invoke('rove:activity') as ApplicationActivity : undefined
    if (state?.agentBusy) throw new Error(t("Finish or cancel all agent tasks before importing project data or restarting the workspace."))
    if (state) {
      const answer = await dialog.showMessageBox(record.window, { type: 'question', title: importing ? t("Import project data") : t("Restart workspace"),
        message: importing ? newWindow ? t("Import existing conversations and open a new window?") : t("Import existing conversations and reopen this project?") : t("Restart in another workspace?"), detail: t("Open {value1}\n\n{value2}Restarting closes terminals and background jobs in all workspace windows, and discards temporary plugins and queued messages. Saved modules, conversation history and saved text and attachment drafts remain available. Use Save layout before restarting to keep layout changes.", { value1: target, value2: importing ? t('Importing legacy project data requires a restart. Original data stays in place. Conflicting histories or plugin data will stop the import.\n\n') : '' }),
        buttons: [importing ? newWindow ? t("Import and open") : t("Import and reopen") : t("Restart workspace"), t("Cancel")], defaultId: 1, cancelId: 1,
      })
      if (answer.response !== 0) return { changed: false }
      // The dialog is asynchronous; another retained Agent may have started.
      if ((await invoke('rove:activity') as { agentBusy: boolean }).agentBusy) throw new Error(t("Finish or cancel all agent tasks before restarting the workspace."))
      if (record.sessionId) await workspaces.rememberSession(previous, record.sessionId)
    }
    const previousSession = record.sessionId
    const previousGeneration = generation
    workspaceWarning = undefined
    send('rove:workspace:changing', true)
    try {
      await stopHost()
      if (!newWindow) { record.workspace = target; record.projects.add(target) }
      process.env.ROVE_WORKSPACE = record.workspace
      const resume = newWindow ? previousSession : workspaces.session(target)
      record.sessionId = resume
      if (resume) process.env.ROVE_SESSION_ID = resume
      else delete process.env.ROVE_SESSION_ID
      await startRuntime({ reconcile, ...(newWindow ? { importWorkspace: target } : {}) })
      await rememberActiveWorkspace()
      startupError = undefined
      scheduleWindowSave()
      return { changed: true }
    } catch (error) {
      await stopHost()
      record.workspace = process.env.ROVE_WORKSPACE = previous
      record.sessionId = previousSession
      if (previousSession) process.env.ROVE_SESSION_ID = previousSession
      else delete process.env.ROVE_SESSION_ID
      const message = error instanceof Error ? error.message : String(error)
      if (state) {
        try {
          await startRuntime({ existingOnly: true })
          workspaceWarning = `Could not open ${target}. Returned to the previous workspace. ${message}`
          startupError = undefined
        } catch (recovery) {
          startupError = new AggregateError([error, recovery], `The new workspace and previous workspace could not start. ${message}`)
        }
      } else startupError = error instanceof Error ? error : new Error(message)
      throw error
    } finally {
      reload = generation !== previousGeneration || Boolean(state && startupError)
    }
  })()
  switching = operation
  try { return await operation } finally {
    switching = undefined
    if (!stopping && reload) reloadWindows()
    else send('rove:workspace:changing', false)
  }
}

/** Keep the local SSH carrier alive throughout admitted remote transactions and confirmation. */
async function remoteMutation<T>(operation: () => Promise<T>): Promise<T> {
  if (mutating || switching || stopping || startingRuntime || creatingWindow || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
  const task = Promise.resolve().then(operation)
  mutating = task; remotePackageOperation = true
  try { return await task } finally { if (mutating === task) { mutating = undefined; remotePackageOperation = false } }
}

/** Native confirmation owns the restart; canonical readers and the original transaction own data deletion. */
async function deleteConversation(record: WorkspaceWindow, id: unknown) {
  const t = windowTranslator(record.window.webContents.id)
  if (typeof id !== 'string' || !id || id.length > 1024 || /[\u0000-\u001f]/.test(id)) throw new Error('Invalid session identifier')
  if (!host || switching || mutating || stopping || startingRuntime || creatingWindow || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
  let restarted = false
  const operation = (async () => {
    await rememberingSession
    const reviewed = await invoke('rove:sessions:deletion-review', id) as Awaited<ReturnType<typeof reviewDesktopConversationDeletion>>
    const children = reviewed.review.entries.length - 1
    const answer = await dialog.showMessageBox(record.window, {
      type: 'warning', title: t("Delete conversation"), message: t("Permanently delete “{value1}”?", { value1: reviewed.title }),
      detail: t("Conversation: {value1}\n{consequences}\n\nThis removes their stored history, search entries and drafts from this application. Shared attachments, saved modules, copies in other conversations, legacy source homes and external backups remain. This cannot be undone.\n\nRove will restart its workspace, closing terminals and background jobs and discarding temporary plugins and queued messages. Save your layout before continuing.", { value1: id, consequences: t("Dependent child conversations to delete: {children}. Independent branches to keep: {branches}.", { children, branches: reviewed.review.retainedBranches.length }) }),
      buttons: [t("Delete and restart"), t("Cancel")], defaultId: 1, cancelId: 1, noLink: true,
    })
    if (answer.response !== 0) return { deleted: false }
    const current = await invoke('rove:sessions:deletion-review', id) as typeof reviewed
    if (current.dataHome !== reviewed.dataHome) throw new Error(t("The application data directory changed. Review the deletion again."))
    assertConversationDeletionReview(reviewed.review, current.review)
    send('rove:workspace:changing', true)
    restarted = true
    let failure: unknown
    try {
      await stopHost()
      await deleteConversationHistory({ dataHome: reviewed.dataHome, transactions: join(app.getPath('userData'), 'conversation-deletions'), review: reviewed.review })
    } catch (error) { failure = error }
    // Recovery and selection cleanup happen after the data lock has been released.
    // If deletion committed before a cleanup failure, never reopen the removed ID.
    let deleted = false
    try {
      deleted = (await readConversationDeletions(reviewed.dataHome))?.sessionIds.includes(id) ?? false
      await startRuntime({ existingOnly: true })
      await rememberActiveWorkspace()
      startupError = undefined
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      startupError = new Error(`${deleted ? 'Conversation history was deleted, but cleanup or workspace recovery is incomplete.' : 'Conversation deletion could not finish.'} Correct the error below and retry.\n\n${message}`, { cause: error })
      await stopHost()
      throw failure ? new AggregateError([failure, error], 'Conversation deletion and workspace recovery require attention.') : error
    }
    if (failure) {
      const message = failure instanceof Error ? failure.message : String(failure)
      workspaceWarning = deleted ? `Conversation deleted. Recovery completed after an interrupted cleanup. ${message}` : `The conversation was kept. ${message}`
      if (!deleted) throw failure
    } else workspaceWarning = undefined
    return { deleted }
  })()
  switching = operation
  try { return await operation } finally {
    switching = undefined
    if (!stopping && restarted) reloadWindows()
    else send('rove:workspace:changing', false)
  }
}

// Like Harness Desktop, the app and its Host resources share a native origin.
// Opaque document previews cannot use that origin's native request routes.
protocol.registerSchemesAsPrivileged([{ scheme: 'rove-plugin', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: true, codeCache: true,
} }])

function send(channel: string, payload: unknown) {
  for (const record of windows.values()) if (!record.window.isDestroyed()) record.window.webContents.send(channel, payload)
}
function authorized(event: IpcMainEvent | IpcMainInvokeEvent, target = windows.get(event.sender.id)?.window, file = rendererFile) {
  try {
    return Boolean(target && !target.isDestroyed() && event.sender === target.webContents && event.senderFrame === target.webContents.mainFrame && event.senderFrame?.url === (file === rendererFile ? rendererUrl : pathToFileURL(file).href))
  } catch { return false }
}
async function invoke(channel: string, ...args: unknown[]) {
  return invokeFromPage(undefined, channel, ...args)
}
function selectedPage(record: WorkspaceWindow, address = record.pageAddress): NativeClientAddress | undefined {
  return address && { ...address, selection: { workspace: record.workspace, sessionId: record.sessionId } }
}
/** Serialize native creation so two gestures cannot own the same canonical project. */
function openWorkspaceWindow(record: WorkspaceWindow, path?: unknown) {
  const t = windowTranslator(record.window.webContents.id)
  const operation = openingWindow.then(async () => {
    if (!host || switching || mutating || stopping || startingRuntime || updates?.busy) throw new Error(t("Wait for the desktop operation to finish"))
    if (path === undefined) {
      const result = await dialog.showOpenDialog(record.window, { title: t("Open workspace in new window"), properties: ['openDirectory'], defaultPath: record.workspace })
      if (result.canceled || !result.filePaths[0]) return { changed: false }
      path = result.filePaths[0]
    }
    const target = await workspaceDirectory(path)
    await closingProjects.get(target)
    if (!host || switching || mutating || stopping || startingRuntime || updates?.busy) throw new Error(t("Wait for the desktop operation to finish"))
    const owner = projectOwner(target)
    if (owner) { focusWindow(owner, target); return { changed: true } }
    legacyReviewWorkspaces.add(target)
    if (configuredDataHome === undefined && await legacyApplicationDataStatus(process.env.ROVE_DATA_HOME!, target, legacyData.read()) === 'import') {
      const imported = await reopenWorkspace(record, target, true, undefined, true)
      if (!imported.changed) return imported
    }
    if (!host || switching || mutating || stopping || startingRuntime || updates?.busy) throw new Error(t("Wait for the desktop operation to finish"))
    creatingWindow = true
    try {
      const current = generation
      const selected = await invoke('rove:workspace:select', target, workspaces.session(target)) as string | null
      if (current !== generation || switching || mutating || stopping) throw new Error(t("The workspace changed. Open the folder again."))
      // Original sidebar navigation may have claimed the project while its
      // conversation was being prepared. Respect that window's terminal owner.
      const owner = projectOwner(target)
      if (owner) { focusWindow(owner, target); return { changed: true } }
      await createWindow(target, selected ?? workspaces.session(target))
      await workspaces.opened(target, selected ?? undefined)
      scheduleWindowSave()
      return { changed: true }
    } finally { creatingWindow = false }
  })
  openingWindow = operation.catch(() => undefined)
  return operation
}
function newWindowMenuItem() {
  return { id: 'rove-new-window', label: t("Open Workspace in New Window…"), accelerator: 'CmdOrCtrl+Shift+O', click: () => {
    const focused = BrowserWindow.getFocusedWindow()
    if (focused && remoteWindows.has(focused.webContents.id)) {
      focused.webContents.send('rove:workspaces:show', null)
      return
    }
    const record = focusedWindow()
    if (record) void openWorkspaceWindow(record).catch(error => dialog.showErrorBox(t("Could not open workspace"), error instanceof Error ? error.message : String(error)))
  } }
}
async function invokeFromPage(client: NativeClientAddress | undefined, channel: string, ...args: unknown[]) {
  // Remote streams are polled by the renderer. During shutdown, or after the
  // child has already closed its pipes, let those polls finish as ordinary
  // transport results instead of throwing through Electron's IPC dispatcher.
  // This gives the renderer's abort/finally paths a chance to settle cleanly.
  if (channel.startsWith('rove:remote:') && (stopping || drainingClient || host?.isUnavailable)) {
    return closedRemoteResult(channel, args)
  }
  // The Client still owns live streams while admitted writes delay shutdown.
  // stopHost releases this transport only after the original kernel drains.
  if (!host) {
    if (channel === 'rove:remote:close') return
    throw startupError ?? new Error('Rove Host is unavailable')
  }
  return invokeHost(host, client, channel, ...args)
}

function closedRemoteResult(channel: string, args: readonly unknown[]) {
  if (channel === 'rove:remote:close') return
  const error = { code: 'host-closing', message: 'Rove Host is closing', details: {} }
  if (channel === 'rove:remote:next') return { ok: true, value: { done: true } }
  if (channel === 'rove:remote:open') return { ok: false, error }
  if (channel === 'rove:remote:request') {
    const message = args[2]
    const rpcId = message && typeof message === 'object' && 'rpcId' in message && typeof message.rpcId === 'string' ? message.rpcId : ''
    return { type: 'server-response', rpcId, result: { ok: false, error } }
  }
}

/** Route the existing preload API to the window's Host before any local native action. */
function handleNative(channel: string, handler: Parameters<typeof ipcMain.handle>[1]) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!remoteWindows.has(event.sender.id)) {
      const action = () => handler(event, ...args)
      if (!channel.startsWith('rove:remote:')) return action()
      return Promise.resolve().then(action).catch(error => {
        // A request that was already inside the Host when shutdown began can
        // reject after the lifecycle gate ran. Convert that expected teardown
        // rejection to the same wire-level result as a late request.
        if ((stopping || drainingClient || host?.isUnavailable) && isHostLifecycleError(error)) return closedRemoteResult(channel, args)
        throw error
      })
    }
    const action = () => remoteWindows.handle(channel, event, args)
    return channel === 'rove:sessions:delete' ? remoteMutation(action) : action()
  })
}

function isHostLifecycleError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /^dsh desktop host\b/iu.test(message)
}
function onNative(channel: string, handler: (event: IpcMainEvent, ...args: unknown[]) => void) {
  ipcMain.on(channel, (event, ...args) => {
    if (remoteWindows.has(event.sender.id)) void remoteWindows.handle(channel, event, args).catch(error => console.error('Remote workspace:', error instanceof Error ? error.message : String(error)))
    else handler(event, ...args)
  })
}
function registerIpc() {
  const connectionOwner = (event: IpcMainInvokeEvent) => {
    if (remoteWindows.has(event.sender.id)) { remoteWindows.status(event); return BrowserWindow.fromWebContents(event.sender)! }
    return senderWindow(event).window
  }
  ipcMain.handle('rove:module:import-file', async event => {
    const owner = connectionOwner(event)
    const t = windowTranslator(event.sender.id)
    const result = await dialog.showOpenDialog(owner, { title: t("Import saved module source"), properties: ['openFile'], filters: [{ name: t('Rove module manifest'), extensions: ['json'] }] })
    if (result.canceled || !result.filePaths[0]) return null
    connectionOwner(event)
    return selectedModuleSource(result.filePaths[0])
  })
  ipcMain.handle('rove:client:flush-storage', event => {
    connectionOwner(event)
    event.sender.session.flushStorageData()
  })
  ipcMain.handle('rove:document:pdf', (event, input: unknown) => {
    connectionOwner(event)
    return renderDocumentPdf(event.sender, input)
  })
  ipcMain.handle('rove:document:clipboard-images', async (event, input: unknown) => {
    connectionOwner(event)
    const result = await readClipboardImages(input, async () => {
      const item = (await clipboard.read()).find(item => item.types.includes('text/html'))
      return item ? (await item.getType('text/html')).text() : ''
    }, bytes => {
      const image = nativeImage.createFromBuffer(bytes), size = image.getSize()
      return !image.isEmpty() && size.width * size.height <= 40_000_000
    })
    connectionOwner(event)
    return result
  })
  ipcMain.handle('rove:document:complete-clipboard', (event, input: unknown) => {
    connectionOwner(event)
    return completeDocumentClipboard(input, clipboard, data => new ClipboardItem(data))
  })
  ipcMain.handle('rove:document:cancel-pdf', (event, id: unknown) => {
    connectionOwner(event)
    cancelDocumentPdf(event.sender, id)
  })
  ipcMain.handle('rove:updates:check', event => {
    connectionOwner(event)
    return updates!.check(true)
  })
  ipcMain.handle('rove:connections:status', async event => { connectionOwner(event); return remoteWindows.has(event.sender.id) ? remoteWindows.status(event) : { kind: 'local', restoring: remoteWindows.restoringSaved(), pendingCleanup: await remoteWindows.pendingCleanup() } })
  ipcMain.handle('rove:connections:connect', (event, input: unknown) => remoteWindows.connect(input, connectionOwner(event)))
  ipcMain.handle('rove:connections:ssh-connect', (event, input: unknown, target: unknown) => remoteWindows.connect(input, connectionOwner(event), undefined, undefined, target))
  ipcMain.handle('rove:connections:ssh-project', (event, target: unknown, project: unknown) => remoteWindows.connect('', connectionOwner(event), undefined, undefined, target, project))
  ipcMain.handle('rove:connections:ssh-status', event => { connectionOwner(event); return remoteWindows.sshProgress(event.sender.id) })
  ipcMain.handle('rove:connections:ssh-answer', (event, id: unknown, answer: unknown) => { connectionOwner(event); return remoteWindows.answerSsh(event.sender.id, id, answer) })
  ipcMain.handle('rove:connections:cancel', event => { connectionOwner(event); remoteWindows.cancel(event.sender.id) })
  ipcMain.handle('rove:connections:disconnect', event => remoteWindows.disconnect(event))
  ipcMain.handle('rove:connections:stop-host', event => remoteWindows.stopHost(event))
  ipcMain.handle('rove:connections:reconnect', (event, input?: unknown) => remoteWindows.reconnect(event, input))
  ipcMain.handle('rove:connections:list', event => { connectionOwner(event); return remoteWindows.savedSnapshot() })
  ipcMain.handle('rove:connections:save', (event, input) => remoteWindows.save(event, input))
  ipcMain.handle('rove:connections:open', (event, id: string, input?: unknown) => remoteWindows.connect(input, connectionOwner(event), id))
  ipcMain.handle('rove:connections:forget', (event, id: string, revision: number) => { connectionOwner(event); return remoteWindows.forget(id, revision) })
  ipcMain.handle('rove:connections:startup', (event, id: string, enabled: boolean, revision: number) => { connectionOwner(event); return remoteWindows.setSavedStartup(id, enabled, revision) })
  ipcMain.handle('rove:connections:forget-cleanup', (event, row) => remoteWindows.forgetCleanup(connectionOwner(event), row))
  handleNative('rove:workspaces:new-window', (event, path?: unknown) => openWorkspaceWindow(senderWindow(event), path))
  handleNative('rove:client:startup', event => {
    const record = senderWindow(event)
    return { pending: Boolean(startingRuntime || record.loading), stopping, progress: packageProgress.read() }
  })
  handleNative('rove:client:copy-startup', event => {
    senderWindow(event)
    copyPackageProgress()
  })
  onNative('rove:client:quit', event => { if (authorized(event)) app.quit() })
  const dataReview = async () => {
    await rememberingSession
    return reviewApplicationData({ userData: app.getPath('userData'), workspaces: [process.env.ROVE_WORKSPACE!, ...workspaces.paths(), ...legacyReviewWorkspaces],
      dataHome: configuredDataHome, deferred: legacyData.read() })
  }
  const assertDataOperation = (event: IpcMainInvokeEvent, allowWindowCreation = false) => {
    const record = senderWindow(event)
    if (switching || mutating || stopping || startingRuntime || (creatingWindow && !allowWindowCreation) || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
    return record
  }
  handleNative('rove:data:review', async event => { assertDataOperation(event); return dataReview() })
  handleNative('rove:data:import', async (event, input: unknown) => {
    const record = assertDataOperation(event)
    const revisions = reviewedLegacyRevisions(input, await dataReview())
    return reopenWorkspace(record, record.workspace, true, revisions)
  })
  handleNative('rove:data:continue', async (event, input: unknown) => {
    assertDataOperation(event)
    const previousGeneration = generation
    const operation = (async () => {
      const review = await dataReview()
      if (!review.canContinue) throw new Error(t("There is no existing shared data home to continue using. Import legacy data first."))
      const revisions = reviewedLegacyRevisions(input, review)
      await legacyData.defer(revisions)
      if (!host) {
        try {
          await startRuntime()
          await rememberActiveWorkspace()
          startupError = undefined
        } catch (error) {
          startupError = error instanceof Error ? error : new Error(String(error))
          await stopHost()
          throw error
        }
      }
    })()
    switching = operation
    try { await operation; return { changed: generation !== previousGeneration } } finally {
      switching = undefined
      if (!stopping && generation !== previousGeneration) reloadWindows()
    }
  })
  onNative('rove:client:retry', (event, freshConversation?: unknown) => {
    if (!authorized(event) || stopping || mutating || switching || startingRuntime) return
    const record = senderWindow(event)
    if (host) {
      if (!record.failure) { record.window.webContents.reload(); return }
      if (freshConversation === true) record.sessionId = undefined
      void restoreWindow(record).then(() => { if (liveWindow(record)) record.window.webContents.reload(); scheduleWindowSave() })
      return
    }
    process.env.ROVE_WORKSPACE = record.workspace
    if (freshConversation === true) { record.sessionId = undefined; delete process.env.ROVE_SESSION_ID }
    void startWorkspace(record.window.loadURL(rendererUrl).then(() => waitForStartupPaint(record.window)))
  })
  handleNative('rove:file:open', async (event, path: unknown) => {
    const record = senderWindow(event)
    if (switching) throw new Error(t("Wait for the workspace to open"))
    if (typeof path !== 'string' || !path.trim() || path.includes('\0')) throw new Error(t("Invalid file path"))
    await rememberingSession
    const error = await shell.openPath(resolve(record.workspace, path))
    if (error) throw new Error(error)
  })
  handleNative('rove:file:reveal', async (event, path: unknown) => {
    const record = senderWindow(event)
    if (switching) throw new Error(t("Wait for the workspace to open"))
    if (typeof path !== 'string' || !path.trim() || path.includes('\0')) throw new Error(t("Invalid file path"))
    await rememberingSession
    const target = resolve(record.workspace, path)
    await stat(target)
    shell.showItemInFolder(target)
  })
  for (const channel of ['rove:file:save', 'rove:file:download-state', 'rove:file:cancel-download', 'rove:file:open-download']) {
    handleNative(channel, event => { senderWindow(event); throw new Error(t("Remote file downloads belong to a remote workspace window.")) })
  }
  handleNative('rove:workspaces:list', async event => {
    const record = senderWindow(event)
    await rememberingSession
    return workspaces.snapshot(record.workspace)
  })
  handleNative('rove:workspaces:prepare', async (event, path: unknown) => {
    const record = senderWindow(event)
    if (!host || switching || mutating || stopping || startingRuntime) throw new Error(t("Wait for the desktop operation to finish"))
    const target = await workspaceDirectory(path)
    await openingWindow
    await closingProjects.get(target)
    const owner = projectOwner(target)
    if (owner && owner !== record) { focusWindow(owner, target); return { path: target, status: 'focused' } }
    record.projects.add(target)
    legacyReviewWorkspaces.add(target)
    const status = configuredDataHome === undefined ? await legacyApplicationDataStatus(process.env.ROVE_DATA_HOME!, target, legacyData.read()) : 'ready'
    await rememberingSession
    return { path: target, status, sessionId: workspaces.session(target) }
  })
  handleNative('rove:workspaces:reopen', async (event, path?: unknown, importing = false) => {
    const record = senderWindow(event)
    if (path === undefined) {
      const result = await dialog.showOpenDialog(record.window, { title: t("Open workspace"), properties: ['openDirectory'], defaultPath: record.workspace })
      if (result.canceled || !result.filePaths[0]) return { changed: false }
      path = result.filePaths[0]
    }
    return reopenWorkspace(record, path, importing === true)
  })
  handleNative('rove:workspaces:forget', async (event, path: unknown) => {
    const record = senderWindow(event)
    if (switching || mutating || stopping) throw new Error(t("Wait for the desktop operation to finish"))
    if (typeof path !== 'string') throw new Error(t("Choose a recent workspace"))
    await workspaces.forget(path, record.workspace)
    return workspaces.snapshot(record.workspace)
  })
  handleNative('rove:sessions:remember', async (event, id: unknown) => {
    const record = senderWindow(event)
    if (switching || mutating || stopping) throw new Error(t("Wait for the desktop operation to finish"))
    if (typeof id !== 'string' || !id || id.length > 1024 || /[\u0000-\u001f]/.test(id)) throw new Error('Invalid session identifier')
    return rememberSession(record, id)
  })
  handleNative('rove:sessions:delete', (event, id: unknown) => {
    const record = senderWindow(event)
    return deleteConversation(record, id)
  })
  handleNative('rove:sessions:deleted', async event => {
    // Sibling windows and update checks leave committed deletion records intact.
    // Reconnecting Clients need this read before restoring their drafts.
    senderWindow(event)
    if (switching || mutating || stopping || startingRuntime) throw new Error(t("Another desktop operation is in progress."))
    if (!host) throw startupError ?? new Error('The workspace is not ready. Retry startup before loading conversation drafts.')
    return (await readConversationDeletions(process.env.ROVE_DATA_HOME!))?.sessionIds ?? []
  })
  for (const channel of invokeChannels) handleNative(channel, async (event, ...args) => {
    const record = senderWindow(event)
    const cleanupRequest = drainingClient && (channel === 'rove:remote:request' || channel === 'rove:terminal:close')
    if (mutating && !remotePackageOperation && !cleanupRequest && !['rove:state', 'rove:remote:next', 'rove:remote:close', 'rove:sessions:list', 'rove:sessions:summaries', 'rove:client:boot'].includes(channel)) throw new Error(t("Plugin packages are changing. Wait for the workspace to reopen."))
    if (switching && !cleanupRequest && !['rove:remote:next', 'rove:remote:close'].includes(channel)) throw new Error(t("The workspace is changing. Wait for it to reopen."))
    // The page can load while the initial Host is still installing. Its
    // ownership starts when it requests that Host's actual Client bootstrap.
    if (channel === 'rove:client:boot') {
      if (record.failure) throw record.failure
      record.pageGeneration = generation
      record.pageAddress ??= { windowId: String(event.sender.id), pageId: crypto.randomUUID() }
    }
    const admittedPage = record.pageAddress
    if (channel !== 'rove:client:boot' && !channel.startsWith('rove:remote:')) await rememberingSession
    const caller = selectedPage(record, admittedPage)
    if (channel === 'rove:model:configure') {
      await desktopModels!.models.temporary(args[0] as ModelProfile | null, caller?.selection?.sessionId)
      send('rove:model:changed', null)
      return invoke('rove:model:status')
    }
    if (channel === 'rove:state') return { ...await invokeFromPage(caller, channel, ...args) as object, modelWarning: desktopModels!.models.warningMessage(), workspaceWarning }
    if (channel === 'rove:sessions:select') {
      const selected = await invokeFromPage(caller, channel, ...args) as string
      return await rememberSession(record, selected) ?? selected
    }
    if (channel === 'rove:module:export') {
      const [name, digest, options] = args as [string, string, { name: string; version: string }]
      if (typeof options?.name !== 'string' || typeof options.version !== 'string') throw new Error(t("Package name and version are required"))
      const current = generation
      const result = await dialog.showSaveDialog(record.window, { title: t("Export module as a plugin"),
        defaultPath: join(app.getPath('downloads'), `${options.name.replace(/[^a-z0-9.-]/gi, '-')}-${options.version.replace(/[^a-z0-9.-]/gi, '-')}.tgz`),
        filters: [{ name: 'npm package', extensions: ['tgz'] }],
      })
      if (result.canceled || !result.filePath) return null
      if (mutating || switching || current !== generation) throw new Error(t("The workspace changed. Open export again."))
      return invokeFromPage(caller, channel, name, digest, options, result.filePath)
    }
    return invokeFromPage(caller, channel, ...args)
  })
  const models = desktopModels!.models
  const profileRoutes: Record<string, (...args: any[]) => unknown> = {
    'rove:model:profiles': () => models.snapshot(),
    'rove:model:save': (input: SaveModelProfile) => models.save(input),
    'rove:model:remove': (id: string, revision: number) => models.remove(id, revision),
    'rove:model:test': input => models.test(input),
    'rove:model:migration:review': (id: string, revision: number) => models.reviewMigration(id, revision),
    'rove:model:migrate': (id: string, revision: number, providerRevision: number, confirmed: boolean) => models.migrate(id, revision, providerRevision, confirmed),
  }
  for (const [channel, handler] of Object.entries(profileRoutes)) handleNative(channel, async (event, ...args) => {
    senderWindow(event)
    if (mutating || switching || stopping || startingRuntime) throw new Error(t("The workspace is changing. Wait for it to reopen."))
    try { return await handler(...args) }
    finally { if (['rove:model:save', 'rove:model:select', 'rove:model:remove', 'rove:model:use', 'rove:model:migrate'].includes(channel)) send('rove:model:changed', null) }
  })
  for (const channel of ['rove:model:select', 'rove:model:use']) handleNative(channel, async (event, ...args) => {
    const record = senderWindow(event)
    if (mutating || switching || stopping || startingRuntime) throw new Error(t("The workspace is changing. Wait for it to reopen."))
    const admittedPage = record.pageAddress
    await rememberingSession
    const target = selectedPage(record, admittedPage)?.selection?.sessionId
    try {
      return channel === 'rove:model:select' ? await models.select(args[0], args[1], target) : await models.use(args[0], target)
    } finally { send('rove:model:changed', null) }
  })
  for (const channel of sendChannels) onNative(channel, (event, ...args) => {
    if (!authorized(event) || stopping || (mutating && !remotePackageOperation) || switching) return
    void invokeFromPage(selectedPage(senderWindow(event)), channel, ...args).catch(error => console.error(`${channel}:`, error))
  })
}
async function watchEvents(active: DesktopHostProcess, signal: AbortSignal) {
  const response = await active.fetch(new Request('http://rove/events', { signal }))
  if (!response.ok || !response.body) throw new Error('Host event stream unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done || signal.aborted) break
      pending += decoder.decode(value, { stream: true })
      let end: number
      while ((end = pending.indexOf('\n')) >= 0) {
        const message = JSON.parse(pending.slice(0, end)) as { channel: string; payload: unknown }
        pending = pending.slice(end + 1)
        if (message.channel === 'rove:ssh:changed') {
          const owner = BrowserWindow.getAllWindows().find(window => window.webContents.id === message.payload)
          if (owner && !owner.isDestroyed()) owner.webContents.send('rove:connections:changed')
        } else if (message.channel === 'rove:module:views') {
          const projection = message.payload as { workspace: string; views: unknown[] }
          for (const record of windows.values()) if (projection.workspace === record.workspace) record.window.webContents.send(message.channel, projection.views)
        } else send(message.channel, message.payload)
      }
    }
  } finally { reader.releaseLock() }
}
function attachEvents(active: DesktopHostProcess) {
  events?.abort()
  const controller = events = new AbortController()
  void watchEvents(active, controller.signal).catch(error => {
    if (!stopping && !controller.signal.aborted) { console.error('Host events:', error); app.quit() }
  })
}

/** Present initial startup and retries while the original installer and Host retain ownership. */
function startWorkspace(windowReady: Promise<void> = Promise.resolve()) {
  packageProgress.beginMessage('Start Rove')
  startingRuntime = windowReady.then(() => startRuntime()).then(async () => {
    if (!stopping) await rememberActiveWorkspace()
    startupError = undefined
    packageProgress.finish()
  }).catch(async error => {
    packageProgress.finish(error)
    startupError = new Error(packageProgress.read()!.error)
    await stopHost()
  }).finally(() => { startingRuntime = undefined })
  return startingRuntime
}

function copyPackageProgress() {
  const progress = packageProgress.read()
  clipboard.writeText(progress ? [progress.operation, progress.phase, progress.error, progress.output].filter(Boolean).join('\n') : '')
}

/** Bind the original desktop transactions to Rove's selected conversation and model. */
async function startRuntime(options: { reconcile?: readonly LegacyDataRevision[]; existingOnly?: boolean; importWorkspace?: string } = {}) {
  process.env.ROVE_WORKSPACE = await workspaceDirectory(process.env.ROVE_WORKSPACE)
  const data = await prepareDesktopApplicationData({ userData: app.getPath('userData'), workspace: options.importWorkspace ?? process.env.ROVE_WORKSPACE,
    recent: workspaces.paths(), dataHome: configuredDataHome, deferred: legacyData.read(), ...options })
  process.env.ROVE_DATA_HOME = data.home
  const deleted = new Set((await readConversationDeletions(data.home))?.sessionIds ?? [])
  await workspaces.forgetSessions(deleted)
  if (process.env.ROVE_SESSION_ID && deleted.has(process.env.ROVE_SESSION_ID)) delete process.env.ROVE_SESSION_ID
  for (const record of windows.values()) if (record.sessionId && deleted.has(record.sessionId)) { record.sessionId = undefined; record.initialized = false }
  const runtimeDir = app.isPackaged ? join(process.resourcesPath, 'runtime') : process.env.ROVE_RUNTIME_DIR
  if (app.isPackaged) process.env.ROVE_REMOTE_HOST_PACKAGE = join(process.resourcesPath, 'remote-host')
  const node = runtimeDir ? join(resolve(runtimeDir), 'node', process.platform === 'win32' ? 'node.exe' : 'node') : (process.env.ROVE_NODE_BINARY ?? 'node')
  const paths = resolveDesktopPaths(app.getPath('userData'))
  const project = runtimeDir ? paths.profile : resolve(here, '../..')
  hasManagedRuntime = Boolean(runtimeDir)
  const manager = runtimeDir ? new DesktopProjectManager(paths, { node, pnpm: join(resolve(runtimeDir), 'pnpm/bin/pnpm.mjs') }, chunk => {
    // The original manager also verifies an unchanged installation. Only its
    // package subprocess output (or later transaction hooks) implies setup.
    if (packageProgress.read()?.phase === 'preparing') packageProgress.phase('installing')
    packageProgress.append(chunk)
  }) : undefined
  const startHost = async () => {
    const next = new DesktopHostProcess(node, project)
    try { await next.start() } catch (error) { await next.stop(); throw error }
    host = next
    generation++
    try {
      if (windows.size > 1 && process.env.ROVE_SESSION_ID) {
        // A damaged focused conversation must not prevent another saved
        // workspace from starting. Read through the original persistence API.
        for (const record of windows.values()) {
          if (!record.sessionId || record.failure) continue
          try { await invoke('rove:sessions:restore-selection', record.sessionId, record.workspace); break }
          catch (error) { record.failure = error instanceof Error ? error : new Error(String(error)) }
        }
      }
      if (desktopModels) {
        const configuration = await desktopModels.models.configuration()
        await invoke('rove:model:configure', configuration.profile, configuration.catalog, false)
      }
    }
    catch (error) { host = undefined; await next.stop(); throw error }
    await restoreWindows()
    attachEvents(next)
  }
  const hooks: DesktopProjectHooks = {
    ...profileMigrationHooks,
    async healthCheck(projectDir) {
      packageProgress.phase('checking')
      const hadActive = host !== undefined
      if (hadActive) {
        const state = await invoke('rove:activity') as { agentBusy: boolean }
        if (state.agentBusy) throw new Error(t("Finish or cancel all agent tasks before changing plugin packages."))
      }
      await stopHost()
      const probe = new DesktopHostProcess(node, projectDir)
      let failure: unknown
      try { await probe.start() } catch (error) { failure = error }
      finally { await probe.stop() }
      if (hadActive) {
        try { await startHost() }
        catch (error) { if (failure) throw new AggregateError([failure, error], 'Candidate check and active Host restart failed'); throw error }
      }
      if (failure) throw failure
    },
    async beforeActivate() { packageProgress.phase('activating'); await stopHost() },
    async afterActivate() { packageProgress.phase('restarting'); await startHost() },
  }
  if (!managementRegistered) {
    managementRegistered = true
    const t = languageTranslator(managerLanguage)
    const profileEditor = new CoreProfileEditor(project, undefined, t)

    const managementTarget = (event: IpcMainInvokeEvent) => {
      if (!authorized(event, pluginWindow, managerFile)) throw new Error('Untrusted management renderer')
      return pluginRemoteTarget
    }
    const assertManager = (event: IpcMainInvokeEvent) => {
      if (managementTarget(event)) throw new Error(t("Core configuration editing is available for the local desktop profile."))
      if (!manager) throw new Error(t("Plugin package changes require the managed runtime. Run pnpm desktop:managed."))
      return manager
    }
    const mutate = async (event: IpcMainInvokeEvent, mutation: DesktopProjectMutation, transactionHooks = hooks) => {
      const remote = managementTarget(event)
      if (remote) {
        if (mutation.type === 'profile-refresh') throw new Error(t("Apply remote core configuration through its loaded editor."))
        return remoteMutation(() => remote.mutate(mutation))
      }
      const owner = assertManager(event)
      if (mutating || switching || stopping || startingRuntime || creatingWindow || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
      const previousGeneration = generation
      packageProgress.beginMutation(mutation)
      const operation = (async () => {
        const state = host ? await invoke('rove:activity') as ApplicationActivity : undefined
        if (state?.agentBusy) throw new Error(t("Finish or cancel all agent tasks before changing plugin packages or core configuration."))
        await rememberingSession
        send('rove:runtime:changing', true)
        packageProgress.phase('installing')
        await owner.mutate(mutation, transactionHooks)
        startupError = undefined
      })()
      mutating = operation
      try { await operation; packageProgress.finish() }
      catch (error) {
        packageProgress.finish(error)
        throw new Error(packageProgress.read()!.error)
      }
      finally {
        mutating = undefined
        if (generation !== previousGeneration) reloadWindows()
        else send('rove:runtime:changing', false)
      }
    }
    ipcMain.handle(DESKTOP_IPC.localeGet, event => {
      const remote = managementTarget(event)
      if (!remote) assertManager(event)
      const native = managerLanguage()
      const t = languageTranslator(() => native)
      const presentation = remote?.presentation(t)
      const locale = { id: native.id, messages: native.desktop }
      return { ...locale, rove: native.messages, capabilities: { coreProfile: true }, messages: { ...locale.messages,
        ...(remote ? { pluginManagerTitle: presentation!.title, operationComplete: t("Done. The remote workspace is ready."), noPlugins: t("No extensions are installed in this workspace.") } : {}),
        pluginManagerDescription: presentation?.description ?? t("Install Rove-compatible npm bundles. Changes restart the workspace, close terminals and background jobs, and discard unsaved temporary plugins. Conversation history and saved project modules remain available.") } }
    })
    ipcMain.handle(DESKTOP_IPC.pluginsList, event => managementTarget(event)?.list() ?? assertManager(event).listPlugins())
    ipcMain.handle('rove:profile:read', event => {
      const remote = managementTarget(event)
      if (remote) return remote.profile.read()
      assertManager(event); return profileEditor.read()
    })
    ipcMain.handle('rove:profile:edit', (event, revision: unknown, source: unknown) => {
      const remote = managementTarget(event)
      if (remote) return remote.profile.edit(revision, source)
      assertManager(event)
      profileEditor.edit(revision, source)
    })
    ipcMain.handle('rove:profile:reload', event => {
      const remote = managementTarget(event)
      if (mutating || switching || stopping || startingRuntime || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
      if (remote) return remote.profile.reload()
      assertManager(event)
      return profileEditor.reload()
    })
    ipcMain.handle('rove:profile:apply', async (event, revision: unknown, source: unknown) => {
      const remote = managementTarget(event)
      if (remote) {
        let result: Awaited<ReturnType<typeof remote.profile.apply>> | undefined
        await remoteMutation(async () => { result = await remote.profile.apply(revision, source) })
        return result!
      }
      assertManager(event)
      await mutate(event, { type: 'profile-refresh' }, profileEditor.prepare(revision, source, hooks))
      return profileEditor.reload()
    })
    ipcMain.handle('rove:plugins:progress', event => {
      const remote = managementTarget(event)
      if (remote) return remote.progress()
      assertManager(event); return packageProgress.read()
    })
    ipcMain.handle('rove:plugins:copy-progress', async event => {
      const remote = managementTarget(event)
      if (remote) {
        const progress = await remote.progress()
        clipboard.writeText(progress ? [progress.operation, progress.phase, progress.error, progress.output].filter(Boolean).join('\n') : '')
        return
      }
      assertManager(event)
      copyPackageProgress()
    })
    ipcMain.handle(DESKTOP_IPC.pluginsAdd, (event, spec: unknown) => {
      if (typeof spec !== 'string') throw new Error('Plugin package must be a string')
      return mutate(event, { type: 'plugin-add', spec })
    })
    ipcMain.handle('rove:plugins:add-archive', async (event, expectedName?: unknown) => {
      const remote = managementTarget(event)
      const plugins = remote ? await remote.list() : assertManager(event).listPlugins()
      if (expectedName !== undefined && (typeof expectedName !== 'string' || !plugins.some(plugin => plugin.name === expectedName))) throw new Error(t("Select an installed plugin to replace."))
      if (mutating || switching || stopping || startingRuntime || updates?.busy) throw new Error(t("Another desktop operation is in progress."))
      const selected = await dialog.showOpenDialog(pluginWindow!, { title: expectedName ? t("Replace {value1} from a package file", { value1: expectedName }) : t("Install a plugin package"), properties: ['openFile'], filters: [{ name: t('npm plugin packages'), extensions: ['tgz', 'tar.gz'] }] })
      if (selected.canceled || !selected.filePaths[0]) return false
      if (managementTarget(event) !== remote) throw new Error(t("The plugin target changed. Select the package again."))
      if (remote) await remoteMutation(() => remote.addArchive(selected.filePaths[0]!, expectedName as string | undefined))
      else await mutate(event, { type: 'plugin-archive', path: selected.filePaths[0], expectedName: expectedName as string | undefined })
      return true
    })
    ipcMain.handle(DESKTOP_IPC.pluginsRemove, (event, name: unknown) => {
      if (typeof name !== 'string') throw new Error('Plugin name must be a string')
      return mutate(event, { type: 'plugin-remove', name })
    })
    ipcMain.handle(DESKTOP_IPC.pluginsUpdate, (event, name: unknown, version: unknown) => {
      if (typeof name !== 'string' || typeof version !== 'string') throw new Error('Plugin name and version must be strings')
      return mutate(event, { type: 'plugin-update', name, version })
    })
    const openPluginWindow = (remote?: ReturnType<RemoteWorkspaceWindows['pluginManager']>) => {
      if (pluginWindow && !pluginWindow.isDestroyed()) {
        if (mutating || pluginRemoteTarget?.id === remote?.id) { pluginWindow.focus(); return }
        pluginWindow.destroy()
      }
      pluginRemoteTarget = remote
      const next = pluginWindow = new BrowserWindow({ autoHideMenuBar: true, width: 900, height: 640, minWidth: 560, minHeight: 420, icon: desktopIcon, backgroundColor: appearanceBackground(appearance?.read()), title: t("Rove — {value1}", { value1: remote?.presentation(languageTranslator(managerLanguage)).title ?? t('Desktop Plugins') }), webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: join(here, 'preload-plugins.cjs') } })
      next.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      next.webContents.on('will-navigate', event => event.preventDefault())
      next.on('closed', () => { if (pluginWindow === next) { pluginWindow = undefined; pluginRemoteTarget = undefined } })
      void next.loadFile(managerFile)
    }
    ipcMain.handle('rove:packages:open', event => {
      // The application may request the existing shell window. Package mutations
      // still admit only its management renderer and original transactions.
      if (remoteWindows.has(event.sender.id)) {
        remoteWindows.status(event)
        if (mutating) throw new Error(t("Wait for the current package operation to finish."))
        openPluginWindow(remoteWindows.pluginManager(event.sender.id))
      } else {
        senderWindow(event)
        if (!manager) throw new Error(t("Package installation requires the managed desktop. Start it with pnpm desktop:managed, then open Modules again."))
        if (mutating) throw new Error(t("Wait for the current package operation to finish."))
        openPluginWindow()
      }
    })
    remoteWindows.configurePluginManagement(openPluginWindow, id => {
      if (pluginRemoteTarget?.id === id && pluginWindow && !pluginWindow.isDestroyed()) pluginWindow.close()
    })
    installApplicationMenu(Menu.buildFromTemplate([{ label: 'Rove', submenu: [
      { id: 'rove-open-workspace', label: t("Open Workspace…"), accelerator: 'CmdOrCtrl+O', click: () => BrowserWindow.getFocusedWindow()?.webContents.send('rove:workspaces:show', null) },
      newWindowMenuItem(),
      { id: 'local-plugins', label: manager ? t("Desktop Plugins…") : t("Desktop Plugins… (requires managed runtime)"), accelerator: 'CmdOrCtrl+Shift+,', enabled: Boolean(manager), click: () => openPluginWindow() },
      { id: 'remote-plugins', label: t("Remote Plugins…"), enabled: false, click: () => {
        const focused = BrowserWindow.getFocusedWindow()
        if (focused && remoteWindows.canManagePlugins(focused.webContents.id)) openPluginWindow(remoteWindows.pluginManager(focused.webContents.id))
      } },
      updates!.menuItem(),
      { type: 'separator' }, { role: 'quit' },
    ] }, { role: 'editMenu' }, { role: 'viewMenu' }]))
    refreshNativeLanguage()
    app.on('browser-window-focus', (_event, focused) => {
      if (windows.has(focused.webContents.id) || remoteWindows.has(focused.webContents.id)) lastLanguageOwner = focused.webContents.id
      const menu = Menu.getApplicationMenu(), isRemote = remoteWindows.has(focused.webContents.id)
      const local = menu?.getMenuItemById('local-plugins'), remote = menu?.getMenuItemById('remote-plugins')
      if (local) local.enabled = Boolean(manager) && !isRemote
      if (remote) remote.enabled = remoteWindows.canManagePlugins(focused.webContents.id)
      refreshNativeLanguage()
    })
  }
  if (manager) {
    await manager.applyRelease(join(resolve(runtimeDir!), 'seed'), app.getVersion(), {
      ...hooks, async beforeActivate() { packageProgress.phase('activating') }, async afterActivate() {},
    })
  }
  packageProgress.phase('restarting')
  await startHost()
}
async function createWindow(workspace = process.env.ROVE_WORKSPACE!, sessionId?: string, saved?: SavedWorkspaceWindow) {
  const primary = screen.getPrimaryDisplay()
  const areas = [primary.workArea, ...screen.getAllDisplays().filter(display => display.id !== primary.id).map(display => display.workArea)]
  const bounds = fitWindowBounds(saved?.bounds, areas)
  const activeWindow = window = new BrowserWindow({
    autoHideMenuBar: true,
    icon: desktopIcon,
    ...bounds, minWidth: Math.min(980, bounds.width), minHeight: Math.min(620, bounds.height), backgroundColor: appearanceBackground(appearance?.read()),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: join(here, 'preload.cjs') },
  })
  // X11 frame decoration can shift constructor coordinates. Apply the saved
  // normal bounds after mapping; Wayland still owns global window placement.
  if (saved) activeWindow.once('ready-to-show', () => {
    if (activeWindow.isDestroyed()) return
    activeWindow.setBounds(bounds)
    if (saved.maximized) activeWindow.maximize()
  })
  const record: WorkspaceWindow = { window: activeWindow, workspace, sessionId, initialized: Boolean(host),
    projects: new Set([workspace, ...saved?.projects ?? []]), pageGeneration: -1 }
  const t = windowTranslator(activeWindow.webContents.id)
  windows.set(activeWindow.webContents.id, record)
  activeWindow.on('focus', () => {
    window = activeWindow
    scheduleWindowSave()
    if (restoringWindowSet || switching || mutating || startingRuntime || stopping || record.failure) return
    process.env.ROVE_WORKSPACE = record.workspace
    if (record.sessionId) process.env.ROVE_SESSION_ID = record.sessionId
    else delete process.env.ROVE_SESSION_ID
    if (record.initialized && workspaces.last() !== record.workspace) void workspaces.opened(record.workspace, record.sessionId).catch(error => console.error('Workspace history:', error))
  })
  activeWindow.on('move', scheduleWindowSave)
  activeWindow.on('resize', scheduleWindowSave)
  activeWindow.on('maximize', scheduleWindowSave)
  activeWindow.on('unmaximize', scheduleWindowSave)
  let closingPage: Promise<void> | undefined
  activeWindow.on('close', event => {
    if (!stopping && !restoringWindowSet && windows.size === 1) {
      clearTimeout(windowSaveTimer)
      void windowState.save(windowSnapshot()).catch(error => console.error('Window restoration:', error))
    }
    // Closing a native window must finish the same original Client teardown as
    // application quit, while this page's Remote transport is still available.
    // Keep the window intact when its existing beforeunload guard refuses close.
    if (stopping || activeWindow.webContents.isDestroyed() || activeWindow.webContents.isCrashed()) return
    event.preventDefault()
    if (closingPage) return
    closingPage = (async () => {
      if (!await clientAllowsClose(activeWindow.webContents)) return
      await stopClient(record)
      activeWindow.webContents.session.flushStorageData()
      if (!activeWindow.isDestroyed()) activeWindow.destroy()
    })().catch(error => {
      console.error('Client window closure:', error)
    }).finally(() => { closingPage = undefined })
  })
  const windowId = String(activeWindow.webContents.id)
  activeWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && ['https:', 'http:'].includes(new URL(url).protocol)) {
      void shell.openExternal(url).catch(error => dialog.showErrorBox(t("Could not open link"), error instanceof Error ? error.message : String(error)))
    }
    return { action: 'deny' }
  })
  activeWindow.webContents.on('will-navigate', event => event.preventDefault())
  const releasePage = async () => {
    const ownsPage = record.pageGeneration === generation && !stopping
    const address = record.pageAddress
    record.pageGeneration = -1
    record.pageAddress = undefined
    if (ownsPage && address) await invokeFromPage(address, 'rove:release-page')
  }
  activeWindow.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) void releasePage().catch(error => console.error('Page cleanup:', error))
  })
  let recovering: Promise<void> | undefined
  let lastReload = -Infinity
  const needsRecovery = () => liveWindow(record) && !stopping
    && !drainingClient && activeWindow.webContents.isCrashed()
  activeWindow.webContents.on('render-process-gone', (_event, details) => {
    const released = releasePage().catch(error => console.error('Page cleanup:', error))
    if (recovering) return
    recovering = (async () => {
      // Finish the departing page's original Remote cleanup before the next
      // page can open subscriptions. Host replacement owns its own reload.
      await released
      await Promise.allSettled([mutating, switching])
      if (!needsRecovery()) return
      // A second failure within a minute needs an explicit gesture, so a
      // failing Client plugin cannot keep the window in an automatic loop.
      if (Date.now() - lastReload < 60000 || ['launch-failed', 'integrity-failure'].includes(details.reason)) {
        const answer = await dialog.showMessageBox(activeWindow, {
          type: 'error', title: t("Rove interface stopped"),
          message: t("The Rove interface stopped unexpectedly."),
          detail: t("Existing terminals and tasks are kept open. Reload the interface to reconnect. If it keeps failing, press {shortcut} to open Desktop Plugins and check your plugins.\n\nReason: {reason} (exit code {code})", { shortcut: process.platform === 'darwin' ? '⌘⇧,' : 'Ctrl+Shift+,', reason: details.reason, code: details.exitCode }),
          buttons: [t("Reload interface"), t("Keep window open"), t("Quit Rove")], defaultId: 0, cancelId: 1,
        })
        if (!needsRecovery()) return
        if (answer.response === 2) { app.quit(); return }
        if (answer.response !== 0) return
      }
      if (!needsRecovery()) return
      lastReload = Date.now()
      activeWindow.webContents.reload()
    })().catch(error => {
      console.error('Renderer recovery:', error)
      if (needsRecovery()) dialog.showErrorBox(t("Could not restore the Rove interface"), error instanceof Error ? error.message : String(error))
    }).finally(() => { recovering = undefined })
  })
  activeWindow.on('closed', () => {
    const current = generation
    const closed = releasePage().then(async () => {
      if (current === generation && !stopping && host) await invoke('rove:close-window', windowId)
    })
    for (const project of record.projects) closingProjects.set(project, closed)
    void closed.catch(error => console.error('Window cleanup:', error)).finally(() => {
      for (const project of record.projects) if (closingProjects.get(project) === closed) closingProjects.delete(project)
    })
    windows.delete(Number(windowId))
    if (window === activeWindow) window = [...windows.values()].at(-1)?.window
    scheduleWindowSave()
  })
  try {
    await activeWindow.loadURL(rendererUrl)
    await waitForStartupPaint(activeWindow)
  }
  catch (error) {
    // Chromium reports the failed navigation before render-process-gone in
    // the same native event cycle. Let that event establish recovery first.
    await new Promise<void>(resolve => setImmediate(resolve))
    // A renderer can terminate before the first load promise settles. Its
    // native recovery owns the replacement page; do not quit the application
    // or cancel Host initialization because that original navigation failed.
    if (!activeWindow.isDestroyed() && (recovering || activeWindow.webContents.isCrashed())) return record
    throw error
  }
  return record
}
const ownsInstance = claimDesktopSingleInstance(app, () => {
  if (window && !window.isDestroyed()) { if (window.isMinimized()) window.restore(); window.show(); window.focus() }
})
if (ownsInstance) app.whenReady().then(async () => {
  if (!app.isPackaged) app.dock?.setIcon(desktopIcon)
  const explicitWorkspace = process.env.ROVE_WORKSPACE
  process.env.ROVE_SETTINGS_PATH = join(app.getPath('userData'), 'settings.json')
  protocol.handle('rove-plugin', request => {
    const url = new URL(request.url)
    if (url.host === 'app' && (url.pathname === '/index.html' || url.pathname.startsWith('/assets/'))) return serveDesktopAsset(request, dirname(rendererFile))
    const upload = url.pathname === '/api/session/uploadFileBinary'
    const delivery = url.pathname === '/api/present.open' || url.pathname === '/api/present.host' || url.pathname === '/api/rove.media'
    if (url.host !== 'app' || (!url.pathname.startsWith('/plugins/') && !upload && !delivery)) return new Response('Unknown resource', { status: 404 })
    if (!host || stopping) return new Response('Rove Host is unavailable', { status: 503 })
    return host.fetch(new Request(`http://rove${url.pathname}${url.search}`, {
      method: request.method, signal: request.signal, headers: request.headers,
      ...(upload && request.body ? { body: request.body, duplex: 'half' as const } : {}),
    }))
  })
  desktopModels = await createDesktopModels({
    settingsPath: process.env.ROVE_SETTINGS_PATH,
    credentialsPath: join(app.getPath('userData'), 'credentials.json'),
    encryption: safeStorage, environment: { ...process.env },
    beforeChange: async () => {
      if (host && (await invoke('rove:activity') as ApplicationActivity).agentBusy) throw new Error(t("Wait for all running tasks to finish or cancel them before changing models"))
    },
    apply: async (profile, catalog, selectCurrent, targetSessionId) => {
      if (host) return invoke('rove:model:configure', profile, catalog, selectCurrent, targetSessionId)
    },
    test: profile => invoke('rove:model:test', profile) as Promise<ModelConnectionResult>,
    changed: () => send('rove:model:changed', null),
    migration: {
      review: async id => ({ ...await invoke('rove:model:migration:review', id) as { providerRevision: number },
        settingsPath: process.env.ROVE_SETTINGS_PATH!, credentialsPath: join(app.getPath('userData'), '.credentials.yaml') }),
      move: (id, profile, revision) => invoke('rove:model:migration:move', id, profile, revision) as Promise<{ route: string }>,
    },
  })
  localLanguage = await desktopLanguage(desktopModels.ctx, app.getLocale(), refreshNativeLanguage)
  ipcMain.on('rove:language:read', event => {
    const manager = authorized(event, pluginWindow, managerFile)
    const workspace = authorized(event) || (remoteWindows.has(event.sender.id) && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url === rendererUrl)
    event.returnValue = manager ? managerLanguage() : workspace ? clientLanguages.get(event.sender.id) ?? localLanguage() : null
  })
  ipcMain.on('rove:language:publish', (event, value: unknown) => {
    if (!authorized(event) && !(remoteWindows.has(event.sender.id) && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url === rendererUrl)) return
    const language = readLanguage(value)
    if (!language) return
    if (!clientLanguages.has(event.sender.id)) {
      const owner = event.sender.id
      event.sender.once('destroyed', () => {
        clientLanguages.delete(owner)
        if (lastLanguageOwner === owner) lastLanguageOwner = undefined
        refreshNativeLanguage()
      })
    }
    clientLanguages.set(event.sender.id, language)
    refreshNativeLanguage()
  })
  appearance = desktopAppearance(desktopModels.ctx, refreshManagerAppearance)
  ipcMain.on('rove:appearance:read', event => {
    const manager = authorized(event, pluginWindow, managerFile)
    const workspace = authorized(event) || (remoteWindows.has(event.sender.id) && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url === rendererUrl)
    event.returnValue = manager ? managerAppearance() : workspace ? appearance!.read() : null
  })
  ipcMain.on('rove:appearance:publish', (event, value: unknown) => {
    if (!authorized(event) && !(remoteWindows.has(event.sender.id) && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url === rendererUrl)) return
    const snapshot = readAppearance(value)
    if (!snapshot) return
    if (!clientAppearances.has(event.sender.id)) event.sender.once('destroyed', () => { clientAppearances.delete(event.sender.id); refreshManagerAppearance() })
    clientAppearances.set(event.sender.id, snapshot)
    refreshManagerAppearance()
  })
  workspaces = workspaceHistory(desktopModels.ctx)
  const ssh = sshConnections = new NativeSshConnections(() => {
    if (!host || startingRuntime || stopping || mutating || switching) throw new Error(t("Wait for the local Rove Host to finish starting before connecting over SSH."))
    return host
  }, owner => {
    const window = BrowserWindow.getAllWindows().find(window => window.webContents.id === owner)
    if (window && !window.isDestroyed()) window.webContents.send('rove:connections:changed')
  })
  desktopModels.ctx.effect(() => () => ssh.dispose())
  remoteWindows.configureSsh(ssh)
  remoteWindows.configureSaved(new SavedConnections(desktopModels.ctx, () => {
    for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send('rove:connections:changed')
  }))
  windowState = workspaceWindowState(desktopModels.ctx)
  legacyData = legacyDataDecisions(desktopModels.ctx)
  const readyToUpdate = async () => {
    const assertIdle = () => {
      if (mutating || switching || stopping || startingRuntime || creatingWindow) throw new Error(t("Wait for the current desktop operation to finish before installing an update."))
    }
    assertIdle()
    if (host && (await invoke('rove:activity') as ApplicationActivity).agentBusy) throw new Error(t("Finish or cancel all agent tasks before installing an update."))
    assertIdle()
  }
  updates = new DesktopUpdates(readyToUpdate, async () => {
    await readyToUpdate()
    stopping = true
    try {
      await saveWindowState()
      await remoteWindows.dispose()
      await stopHost()
      // Let electron-updater own quit and restart only after the original
      // Client, Host and admitted model writes have drained. Keep native
      // settings alive until its installer actually requests application exit.
      shellInstallerOwnsQuit = true
    } catch (error) {
      stopping = false
      throw error
    }
  }, async () => {
    shellInstallerOwnsQuit = false
    stopping = false
    if (!host) {
      await startWorkspace()
      reloadWindows()
    }
  })
  installApplicationMenu(Menu.buildFromTemplate([{ label: 'Rove', submenu: [
    { id: 'rove-open-workspace', label: t("Open Workspace…"), accelerator: 'CmdOrCtrl+O', click: () => BrowserWindow.getFocusedWindow()?.webContents.send('rove:workspaces:show', null) },
    newWindowMenuItem(),
    updates.menuItem(),
    { role: 'quit' },
  ] }, { role: 'editMenu' }, { role: 'viewMenu' }]))
  refreshNativeLanguage()
  const restored = explicitWorkspace === undefined && process.env.ROVE_SESSION_ID === undefined ? windowState.read() : []
  process.env.ROVE_WORKSPACE = resolve(explicitWorkspace ?? restored[0]?.workspace ?? workspaces.last() ?? process.cwd())
  registerIpc()
  // Serve the native page before the original installer performs synchronous
  // seed verification/extraction. Its loading UI needs no Host resources.
  const windowReady = createWindow(process.env.ROVE_WORKSPACE, process.env.ROVE_SESSION_ID ?? restored[0]?.sessionId, restored[0])
  const ready = startWorkspace(windowReady.then(async initial => {
    for (const saved of restored.slice(1)) await createWindow(saved.workspace, saved.sessionId, saved)
    // Settings key conversations by the canonical directory. Resolve aliases
    // before the initial selection; retries retain their explicit selection.
    let launch: WorkspaceWindow | undefined
    for (const record of windows.values()) {
      try {
        record.workspace = await workspaceDirectory(record.workspace)
        record.projects.add(record.workspace)
        record.sessionId ??= workspaces.session(record.workspace)
        launch ??= record
      } catch (error) { record.failure = error instanceof Error ? error : new Error(String(error)) }
    }
    if (!launch) throw initial.failure ?? new Error('No saved workspace is available. Choose a folder to continue.')
    process.env.ROVE_WORKSPACE = launch.workspace
    if (launch.sessionId) process.env.ROVE_SESSION_ID = launch.sessionId
    else delete process.env.ROVE_SESSION_ID
    focusWindow(initial)
    // Explicit overlays belong to the launch configuration across project switches.
    for (const name of ['ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) {
      if (process.env[name]) process.env[name] = resolve(process.env.ROVE_WORKSPACE, process.env[name]!)
    }
  }))
  await windowReady
  app.on('activate', () => {
    if (!window && !stopping) void (async () => {
      const workspace = process.env.ROVE_WORKSPACE!
      const id = host ? await invoke('rove:workspace:select', workspace, workspaces.session(workspace)) as string | null : null
      await createWindow(workspace, id ?? workspaces.session(workspace))
    })().catch(error => dialog.showErrorBox(t("Could not open workspace"), error instanceof Error ? error.message : String(error)))
  })
  await ready
  restoringWindowSet = false
  await saveWindowState()
  updates.start()
  void remoteWindows.restoreSaved((await windowReady).window).catch(error => console.error('Saved remote connections:', error instanceof Error ? error.message : String(error)))
}).catch(error => { console.error(error); app.quit() })
app.on('before-quit', event => {
  if (shellInstallerOwnsQuit) {
    if (!desktopModels) return
    event.preventDefault()
    updates?.dispose()
    installerSettingsDrain ??= desktopModels.dispose().then(() => {
      desktopModels = undefined
      app.quit()
    }, error => { console.error(error); app.exit(1) })
    return
  }
  if (!host && !desktopModels && !mutating && !startingRuntime && !switching && !stopping) return
  event.preventDefault()
  // Repeated quit gestures must wait for the same Host and settings drain.
  if (stopping || checkingQuit) return
  checkingQuit = true
  void (async () => {
    const allowed = await Promise.all(BrowserWindow.getAllWindows().map(window => clientAllowsClose(window.webContents)))
    if (allowed.some(value => !value)) return
    stopping = true
    updates?.dispose()
    try { await mutating } catch { /* The transaction reports its failure to the management window. */ }
    try { await switching } catch { /* Workspace selection reports the failed switch and recovery. */ }
    if (creatingWindow) await openingWindow
    await startingRuntime
    await saveWindowState()
    try { await remoteWindows.dispose(); await stopHost() } finally { await desktopModels?.dispose() }
    app.exit(0)
  })().catch(error => { console.error(error); if (stopping) app.exit(1) }).finally(() => { checkingQuit = false })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
