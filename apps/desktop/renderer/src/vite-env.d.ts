// Seat the original Client Context face before native bridge DTOs import Host declarations.
import type {} from '@deepseek-ai/dsh-cordis-client-runner/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { ModelProfile, RoveModule, ModuleView, ModuleManifest, SessionEvent, SavedSession, CreateModuleInput, ModuleDraftInfo, InspectedModuleDraft, AgentStatus, DynamicPlugin, DynamicPackage, TerminalContext, TerminalInfo, TerminalCommand } from '@rove/runtime'
import type { ModelProfilesSnapshot, SaveModelProfile, ModelProfileSaveResult, ModelConnectionResult } from '../../electron/model-types.js'

interface RoveApi {
  connections: {
    readonly remote: boolean
    status(): Promise<import('../../electron/connection-types.js').NativeConnectionStatus>
    connect(url: string): Promise<void>
    connectSsh(url: string, target: import('../../electron/ssh-types.js').SshTarget): Promise<void>
    openSshProject(target: import('../../electron/ssh-types.js').SshTarget, project: string): Promise<void>
    sshStatus(): Promise<import('../../electron/ssh-types.js').SshConnectionProgress | null>
    answerSsh(id: string, answer?: string): Promise<void>
    cancel(): Promise<void>
    disconnect(): Promise<void>
    stopHost(): Promise<void>
    reconnect(url?: string): Promise<void>
    list(): Promise<import('../../electron/saved-connection-types.js').SavedConnectionsSnapshot>
    save(input: import('../../electron/saved-connection-types.js').SaveRemoteConnection): Promise<void>
    open(id: string, url?: string): Promise<void>
    forget(id: string, revision: number): Promise<void>
    startup(id: string, enabled: boolean, revision: number): Promise<void>
    forgetCleanup(row: import('../../electron/remote-window-cleanup.js').PendingRemoteWindow): Promise<void>
    onChanged(callback: () => void): () => void
  }
  applicationData: {
    review(): Promise<import('../../electron/application-data-review.js').ApplicationDataReview>
    import(revisions: readonly import('../../electron/application-data-decisions.js').LegacyDataRevision[]): Promise<{ changed: boolean }>
    continue(revisions: readonly import('../../electron/application-data-decisions.js').LegacyDataRevision[]): Promise<{ changed: boolean }>
  }
  diagnostics: {
    read(): Promise<import('@rove/runtime').DiagnosticsSnapshot>
    clear(): Promise<void>
    onChanged(callback: () => void): () => void
  }
  workspaces: {
    openWindow(path?: string): Promise<{ changed: boolean }>
    onNavigate(callback: (path: string) => void): () => void
    list(): Promise<import('../../electron/workspaces.js').WorkspaceSnapshot>
    prepare(path: string): Promise<{ path: string; status: 'ready' | 'import' | 'focused'; sessionId?: string }>
    reopen(path?: string, importing?: boolean): Promise<{ changed: boolean }>
    forget(path: string): Promise<import('../../electron/workspaces.js').WorkspaceSnapshot>
    onShow(callback: () => void): () => void
    onChanging(callback: (busy: boolean) => void): () => void
  }
  layout: {
    remember(layout: string, workspace: string): Promise<void>
    read(workspace?: string): Promise<import('../../electron/workspace-layouts.js').WorkspaceLayoutSnapshot>
    save(layout: string, revision: number, workspace?: string, baseline?: { layout: string | null }): Promise<import('../../electron/workspace-layouts.js').WorkspaceLayoutSnapshot>
  }
  onRuntimeChange(callback: (busy: boolean) => void): () => void
  client: {
    /** Ask Chromium to flush this page's existing DOM storage in its own browser profile. */
    flushStorage(): Promise<void>
    startup(): Promise<{ pending: boolean; stopping: boolean; progress: import('../../electron/package-progress.js').PackageProgressSnapshot | null }>
    copyStartup(): Promise<void>
    quit(): void
    boot(): Promise<import('@rove/runtime').ClientBootInjections>
    retry(freshConversation?: boolean): void
    onStopping(callback: () => Promise<void>): void
    onInspectionRefresh(callback: () => void): () => void
  }
  files: {
    pathFor(file: File): string | undefined
    open(path: string): Promise<void>
    reveal(path: string): Promise<void>
    save(sessionId: string, path: string, open: boolean): Promise<void>
    downloadState(): Promise<import('../../electron/file-download-types.js').FileDownloadState | null>
    cancelDownload(): Promise<void>
    openDownload(): Promise<void>
    onDownloadChanged(callback: () => void): () => void
  }
  documents: {
    completeClipboard(input: { token: string; html: string }): Promise<boolean>
    clipboardImages(html: string): Promise<import('../../electron/document-clipboard.js').ClipboardImage[]>
    pdf(input: import('../../electron/document-pdf-types.js').DocumentPdfRequest): Promise<import('../../electron/document-pdf-types.js').DocumentPdfResult>
    cancelPdf(id: string): Promise<void>
  }
  remote: {
    request(id: string, path: string, message: unknown): Promise<unknown>
    open(id: string, endpoint: string, payload: unknown): Promise<import('@rove/runtime').TransportResult<null>>
    next(id: string): Promise<import('@rove/runtime').TransportResult<IteratorResult<unknown>>>
    close(id: string): Promise<void>
  }
  state(sessionId?: string): Promise<{ sessionId: string; sessionWarning?: string; workspaceWarning?: string; liveSessions: ReturnType<import('@rove/runtime').SessionStore['live']>; agentBusy: boolean; modelWarning?: string; workspace: { rootDir: string; name: string }; model: string; agent: AgentStatus; modules: RoveModule[]; plugins: DynamicPlugin[]; views: ModuleView[]; drafts: ModuleDraftInfo[]; events: SessionEvent[]; jobs: import('@rove/runtime').PublicJobSnapshot[] }>
  packages: { open(): Promise<void> }
  updates: { check(): Promise<void> }
  sessions: {
    deleted(): Promise<string[]>
    delete(id: string): Promise<{ deleted: boolean }>
    onProviderRestored(callback: () => void): () => void
    remember(id: string): Promise<string | undefined>
    list(): Promise<SavedSession[]>
    /** Native startup selection; null when conversation providers are absent. */
    current(): Promise<string | null>
    summaries(): ReturnType<import('@rove/runtime').SessionStore['clientSummaries']>
    select(id?: string, agentPreset?: string): Promise<string>
    rename(id: string, title: string): Promise<string>
    onChanged(callback: () => void): () => void
  }
  jobs: { stop(id: string, sessionId?: string): Promise<'requested' | 'already-finished'>; onChanged(callback: () => void): () => void }
  agent: { submit(input: string, sessionId: string, mode: 'queue' | 'steer', requestId: string, captures: TerminalContext[], content?: import("@deepseek-ai/dsh-api-session-controller/types").PromptContentPart[], address?: import('@deepseek-ai/dsh-subagent/client').SubagentAddress): Promise<{ accepted: true; local?: true }>; run(input: string, sessionId?: string, captures?: TerminalContext[]): Promise<{ text: string; mode: string; provider: string; model: string }>; cancel(sessionId?: string): Promise<boolean> }
  model: {
    configure(profile: ModelProfile | null): Promise<string>
    profiles(): Promise<ModelProfilesSnapshot>
    save(profile: SaveModelProfile): Promise<ModelProfileSaveResult>
    select(id: string | null, revision: number): Promise<ModelProfilesSnapshot>
    remove(id: string, revision: number): Promise<ModelProfilesSnapshot>
    reviewMigration(id: string, revision: number): Promise<import('../../electron/model-types.js').ModelMigrationReview>
    migrate(id: string, revision: number, providerRevision: number, confirmed: boolean): Promise<import('../../electron/model-types.js').ModelMigrationResult>
    test(input: { id?: string; profile?: ModelProfile; useSavedKey?: boolean }): Promise<ModelConnectionResult>
    use(input: { id?: string; profile?: ModelProfile; useSavedKey?: boolean }): Promise<ModelProfilesSnapshot>
    cancelTest(): Promise<void>
    onChanged(callback: () => void): () => void
  }
  modules: {
    importFile(): Promise<import('@rove/runtime').ModuleSourceSnapshot | null>
    importSource(value: import('@rove/runtime').ModuleSourceSnapshot, name: string, workspace: string): Promise<ModuleDraftInfo>
    create(input: CreateModuleInput): Promise<RoveModule>
    inspect(name: string): ReturnType<import('@rove/runtime').ModuleRegistry['inspect']>
    export(name: string, digest: string, options: import('@rove/runtime').ModulePackageOptions): Promise<Awaited<ReturnType<import('@rove/runtime').ModuleRegistry['exportPackage']>> | null>
    load(name: string, digest?: string): Promise<RoveModule>
    scan(): Promise<RoveModule[]>
    setStartup(name: string, enabled: boolean, digest?: string): Promise<void>
    startup(sessionId: string): ReturnType<import('@rove/runtime').ModuleRegistry['startupClients']>
    remove(name: string): Promise<boolean>
    stop(name: string): Promise<boolean>
    stopAll(): Promise<string[]>
    onChanged(callback: () => void): () => void
  }
  drafts: {
    inspect(id: string): Promise<InspectedModuleDraft>
    apply(id: string, digest: string, mode?: 'save' | 'run'): Promise<RoveModule>
    dismiss(id: string): Promise<ModuleDraftInfo>
  }
  plugins: {
    inspect(id: string, version: string): Promise<DynamicPackage>
    run(id: string, version: string): Promise<unknown>
    stop(id: string): Promise<void>
    remove(id: string): Promise<void>
    save(id: string, version: string, name: string): Promise<ModuleDraftInfo>
    activated(id: string): Promise<void>
  }
  terminal: {
    moduleState(workspace: string): Promise<import('../../electron/workspace-modules.js').TerminalModuleState & { sessions: { id: string; name: string }[] }>
    setEnabled(workspace: string, enabled: boolean): Promise<import('../../electron/workspace-modules.js').TerminalModuleState>
    onModuleChanged(callback: (error?: string) => void): () => void
    closeAll(): Promise<void>
    connect(id: string, tabId: string, workspace: string): Promise<import('../../electron/terminal-connection.js').NativeTerminalConnection>
    create(id: string, name?: string, history?: { tabId: string; restore: boolean; workspace?: string }): Promise<{ id: string; pty: boolean; directoryWarning?: string }>
    saveOutput(id: string): Promise<void>
    onHistoryStatus(callback: (payload: { id: string; error?: string }) => void): () => void
    list(workspace?: string): Promise<import('../../electron/terminal-connection.js').NativeTerminalInfo[]>
    commands(id: string): Promise<TerminalCommand[]>
    captureCommand(id: string, commandId: string): Promise<TerminalContext>
    onChanged(callback: (payload: { id: string }) => void): () => void
    capture(id: string, selection?: string): Promise<TerminalContext>
    rename(id: string, name: string): Promise<void>
    write(id: string, value: string): void
    resize(id: string, cols: number, rows: number): void
    close(id: string): Promise<void>
    onData(callback: (payload: { id: string; data: string; sequence?: number; restored?: boolean; cols?: number; rows?: number }) => void): () => void
    onExit(callback: (payload: { id: string; code: number; signal?: number | string }) => void): () => void
  }
  onModuleViews(callback: (views: ModuleView[]) => void): () => void
  onSessionEvent(callback: (event: SessionEvent) => void): () => void
}

declare global {
  interface Window {
    roveAppearance: { applyInitial(): void; publish(value: { palette: string; appearance: 'light' | 'dark'; colorScheme: 'light' | 'dark'; fontSize: number; tokens: Record<string, string> }): void }

    rove: RoveApi
  }
}

export {}


declare global {
  interface Window {
    roveLanguage: { initial: import('../../electron/locale.js').LanguageSnapshot; publish(value: unknown): void }
  }
}
