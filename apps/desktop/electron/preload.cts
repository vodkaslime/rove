import { contextBridge, ipcRenderer, webUtils } from 'electron'

let stopClient: (() => Promise<void>) | undefined
ipcRenderer.on('rove:client:stop', (_event, request: string) => {
  void Promise.resolve().then(() => stopClient?.()).then(
    () => ipcRenderer.send('rove:client:stopped', request),
    error => ipcRenderer.send('rove:client:stopped', request, error instanceof Error ? error.message : String(error)),
  )
})

const api = {
  packages: { open: () => ipcRenderer.invoke('rove:packages:open') },
  updates: { check: () => ipcRenderer.invoke('rove:updates:check') },
  connections: {
    remote: process.argv.includes('--rove-remote-workspace'),
    status: () => ipcRenderer.invoke('rove:connections:status'),
    connect: (url: string) => ipcRenderer.invoke('rove:connections:connect', url),
    connectSsh: (url: string, target: unknown) => ipcRenderer.invoke('rove:connections:ssh-connect', url, target),
    openSshProject: (target: unknown, project: string) => ipcRenderer.invoke('rove:connections:ssh-project', target, project),
    sshStatus: () => ipcRenderer.invoke('rove:connections:ssh-status'),
    answerSsh: (id: string, answer?: string) => ipcRenderer.invoke('rove:connections:ssh-answer', id, answer),
    cancel: () => ipcRenderer.invoke('rove:connections:cancel'),
    disconnect: () => ipcRenderer.invoke('rove:connections:disconnect'),
    stopHost: () => ipcRenderer.invoke('rove:connections:stop-host'),
    reconnect: (url?: string) => ipcRenderer.invoke('rove:connections:reconnect', url),
    list: () => ipcRenderer.invoke('rove:connections:list'),
    save: (input: unknown) => ipcRenderer.invoke('rove:connections:save', input),
    open: (id: string, url?: string) => ipcRenderer.invoke('rove:connections:open', id, url),
    forget: (id: string, revision: number) => ipcRenderer.invoke('rove:connections:forget', id, revision),
    startup: (id: string, enabled: boolean, revision: number) => ipcRenderer.invoke('rove:connections:startup', id, enabled, revision),
    forgetCleanup: (row: unknown) => ipcRenderer.invoke('rove:connections:forget-cleanup', row),
    onChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:connections:changed', listener)
      return () => ipcRenderer.removeListener('rove:connections:changed', listener)
    },
  },
  diagnostics: {
    read: () => ipcRenderer.invoke('rove:diagnostics:read'),
    clear: () => ipcRenderer.invoke('rove:diagnostics:clear'),
    onChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:diagnostics:changed', listener)
      return () => ipcRenderer.removeListener('rove:diagnostics:changed', listener)
    },
  },
  onRuntimeChange: (callback: (busy: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, busy: boolean) => callback(busy)
    ipcRenderer.on('rove:runtime:changing', listener)
    return () => ipcRenderer.removeListener('rove:runtime:changing', listener)
  },
  applicationData: {
    review: () => ipcRenderer.invoke('rove:data:review'),
    import: (revisions: unknown) => ipcRenderer.invoke('rove:data:import', revisions),
    continue: (revisions: unknown) => ipcRenderer.invoke('rove:data:continue', revisions),
  },
  workspaces: {
    openWindow: (path?: string) => ipcRenderer.invoke('rove:workspaces:new-window', path),
    onNavigate: (callback: (path: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, path: string) => callback(path)
      ipcRenderer.on('rove:workspaces:navigate', listener)
      return () => ipcRenderer.removeListener('rove:workspaces:navigate', listener)
    },
    list: () => ipcRenderer.invoke('rove:workspaces:list'),
    prepare: (path: string) => ipcRenderer.invoke('rove:workspaces:prepare', path),
    reopen: (path?: string, importing = false) => ipcRenderer.invoke('rove:workspaces:reopen', path, importing),
    forget: (path: string) => ipcRenderer.invoke('rove:workspaces:forget', path),
    onShow: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:workspaces:show', listener)
      return () => ipcRenderer.removeListener('rove:workspaces:show', listener)
    },
    onChanging: (callback: (busy: boolean) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, busy: boolean) => callback(busy)
      ipcRenderer.on('rove:workspace:changing', listener)
      return () => ipcRenderer.removeListener('rove:workspace:changing', listener)
    },
  },
  client: {
    flushStorage: () => ipcRenderer.invoke('rove:client:flush-storage'),
    startup: () => ipcRenderer.invoke('rove:client:startup'),
    copyStartup: () => ipcRenderer.invoke('rove:client:copy-startup'),
    quit: () => ipcRenderer.send('rove:client:quit'),
    boot: () => ipcRenderer.invoke('rove:client:boot'),
    retry: (freshConversation?: boolean) => ipcRenderer.send('rove:client:retry', freshConversation),
    onStopping: (callback: () => Promise<void>) => { stopClient = callback },
    onInspectionRefresh: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:client:refresh-inspection', listener)
      return () => ipcRenderer.removeListener('rove:client:refresh-inspection', listener)
    },
  },
  files: {
    // Only a File supplied by a browser chooser/drop exposes its local path.
    pathFor: (file: File) => process.argv.includes('--rove-remote-workspace') ? undefined : webUtils.getPathForFile(file) || undefined,
    open: (path: string) => ipcRenderer.invoke('rove:file:open', path),
    reveal: (path: string) => ipcRenderer.invoke('rove:file:reveal', path),
    save: (sessionId: string, path: string, open: boolean) => ipcRenderer.invoke('rove:file:save', sessionId, path, open),
    downloadState: () => ipcRenderer.invoke('rove:file:download-state'),
    cancelDownload: () => ipcRenderer.invoke('rove:file:cancel-download'),
    openDownload: () => ipcRenderer.invoke('rove:file:open-download'),
    onDownloadChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:file:download-changed', listener)
      return () => ipcRenderer.removeListener('rove:file:download-changed', listener)
    },
  },
  documents: {
    completeClipboard: (input: unknown) => ipcRenderer.invoke('rove:document:complete-clipboard', input),
    clipboardImages: (html: string) => ipcRenderer.invoke('rove:document:clipboard-images', html),
    pdf: (input: unknown) => ipcRenderer.invoke('rove:document:pdf', input),
    cancelPdf: (id: string) => ipcRenderer.invoke('rove:document:cancel-pdf', id),
  },
  remote: {
    request: (id: string, path: string, message: unknown) => ipcRenderer.invoke('rove:remote:request', id, path, message),
    open: (id: string, endpoint: string, payload: unknown) => ipcRenderer.invoke('rove:remote:open', id, endpoint, payload),
    next: (id: string) => ipcRenderer.invoke('rove:remote:next', id),
    close: (id: string) => ipcRenderer.invoke('rove:remote:close', id),
  },
  state: (sessionId?: string) => sessionId === undefined ? ipcRenderer.invoke('rove:state') : ipcRenderer.invoke('rove:state', sessionId),
  layout: {
    remember: (layout: string, workspace: string) => ipcRenderer.invoke('rove:layout:remember', layout, workspace),
    read: (workspace?: string) => workspace === undefined ? ipcRenderer.invoke('rove:layout:read') : ipcRenderer.invoke('rove:layout:read', workspace),
    save: (layout: string, revision: number, workspace?: string, baseline?: { layout: string | null }) => baseline === undefined
      ? workspace === undefined ? ipcRenderer.invoke('rove:layout:save', layout, revision) : ipcRenderer.invoke('rove:layout:save', layout, revision, workspace)
      : ipcRenderer.invoke('rove:layout:save', layout, revision, workspace, baseline),
  },
  sessions: {
    deleted: () => ipcRenderer.invoke('rove:sessions:deleted'),
    delete: (id: string) => ipcRenderer.invoke('rove:sessions:delete', id),
    onProviderRestored: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:sessions:provider-restored', listener)
      return () => ipcRenderer.removeListener('rove:sessions:provider-restored', listener)
    },
    remember: (id: string) => ipcRenderer.invoke('rove:sessions:remember', id),
    list: () => ipcRenderer.invoke('rove:sessions:list'),
    current: () => ipcRenderer.invoke('rove:sessions:current'),
    summaries: () => ipcRenderer.invoke('rove:sessions:summaries'),
    select: (id?: string, agentPreset?: string) => agentPreset !== undefined ? ipcRenderer.invoke('rove:sessions:select', id ?? null, agentPreset)
      : id === undefined ? ipcRenderer.invoke('rove:sessions:select') : ipcRenderer.invoke('rove:sessions:select', id),
    rename: (id: string, title: string) => ipcRenderer.invoke('rove:sessions:rename', id, title),
    onChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:sessions:changed', listener)
      return () => ipcRenderer.removeListener('rove:sessions:changed', listener)
    },
  },
  agent: {
    submit: (input: string, sessionId: string, mode: 'queue' | 'steer', requestId: string, captures: unknown[], content?: unknown[], address?: unknown) => ipcRenderer.invoke('rove:agent:submit', input, sessionId, mode, requestId, captures, content, address),
    run: (input: string, sessionId?: string, captures?: unknown[]) => captures === undefined
      ? sessionId === undefined ? ipcRenderer.invoke('rove:agent', input) : ipcRenderer.invoke('rove:agent', input, sessionId)
      : ipcRenderer.invoke('rove:agent', input, sessionId ?? null, captures),
    cancel: (sessionId?: string) => sessionId === undefined ? ipcRenderer.invoke('rove:agent:cancel') : ipcRenderer.invoke('rove:agent:cancel', sessionId),
  },
  model: {
    configure: (profile: unknown) => ipcRenderer.invoke('rove:model:configure', profile),
    profiles: () => ipcRenderer.invoke('rove:model:profiles'),
    save: (profile: unknown) => ipcRenderer.invoke('rove:model:save', profile),
    select: (id: string | null, revision: number) => ipcRenderer.invoke('rove:model:select', id, revision),
    remove: (id: string, revision: number) => ipcRenderer.invoke('rove:model:remove', id, revision),
    reviewMigration: (id: string, revision: number) => ipcRenderer.invoke('rove:model:migration:review', id, revision),
    migrate: (id: string, revision: number, providerRevision: number, confirmed: boolean) => ipcRenderer.invoke('rove:model:migrate', id, revision, providerRevision, confirmed),
    test: (input: unknown) => ipcRenderer.invoke('rove:model:test', input),
    use: (input: unknown) => ipcRenderer.invoke('rove:model:use', input),
    cancelTest: () => ipcRenderer.invoke('rove:model:test:cancel'),
    onChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:model:changed', listener)
      return () => ipcRenderer.removeListener('rove:model:changed', listener)
    },
  },
  jobs: {
    stop: (id: string, sessionId?: string) => sessionId === undefined ? ipcRenderer.invoke('rove:job:stop', id) : ipcRenderer.invoke('rove:job:stop', id, sessionId),
    onChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:jobs:changed', listener)
      return () => ipcRenderer.removeListener('rove:jobs:changed', listener)
    },
  },
  modules: {
    importFile: () => ipcRenderer.invoke('rove:module:import-file'),
    importSource: (value: unknown, name: string, workspace: string) => ipcRenderer.invoke('rove:module:import', value, name, workspace),
    create: (input: { name: string; description: string; template?: 'note' | 'system-metrics' }) => ipcRenderer.invoke('rove:module:create', input),
    remove: (name: string) => ipcRenderer.invoke('rove:module:remove', name),
    inspect: (name: string) => ipcRenderer.invoke('rove:module:inspect', name),
    export: (name: string, digest: string, options: { name: string; version: string }) => ipcRenderer.invoke('rove:module:export', name, digest, options),
    load: (name: string, digest?: string) => digest === undefined
      ? ipcRenderer.invoke('rove:module:load', name)
      : ipcRenderer.invoke('rove:module:load', name, digest),
    scan: () => ipcRenderer.invoke('rove:module:scan'),
    setStartup: (name: string, enabled: boolean, digest?: string) => ipcRenderer.invoke('rove:module:startup:set', name, enabled, digest),
    startup: (sessionId: string) => ipcRenderer.invoke('rove:module:startup:read', sessionId),
    stop: (name: string) => ipcRenderer.invoke('rove:module:stop', name),
    stopAll: () => ipcRenderer.invoke('rove:module:stop-all'),
    onChanged: (callback: () => void) => {
      const listener = () => callback()
      ipcRenderer.on('rove:module:changed', listener)
      return () => ipcRenderer.removeListener('rove:module:changed', listener)
    },
  },
  drafts: {
    inspect: (id: string) => ipcRenderer.invoke('rove:draft:inspect', id),
    apply: (id: string, digest: string, mode?: 'save' | 'run') => ipcRenderer.invoke('rove:draft:apply', id, digest, mode),
    dismiss: (id: string) => ipcRenderer.invoke('rove:draft:dismiss', id),
  },
  plugins: {
    inspect: (id: string, version: string) => ipcRenderer.invoke('rove:plugin:inspect', id, version),
    run: (id: string, version: string) => ipcRenderer.invoke('rove:plugin:run', id, version),
    stop: (id: string) => ipcRenderer.invoke('rove:plugin:stop', id),
    remove: (id: string) => ipcRenderer.invoke('rove:plugin:remove', id),
    save: (id: string, version: string, name: string) => ipcRenderer.invoke('rove:plugin:save', id, version, name),
    activated: (id: string) => ipcRenderer.invoke('rove:plugin:activated', id),
  },
  terminal: {
    moduleState: (workspace: string) => ipcRenderer.invoke('rove:terminal:module-read', workspace),
    setEnabled: (workspace: string, enabled: boolean) => ipcRenderer.invoke('rove:terminal:module-set', workspace, enabled),
    onModuleChanged: (callback: (error?: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, error: string | null) => callback(error ?? undefined)
      ipcRenderer.on('rove:terminal:module-changed', listener)
      return () => ipcRenderer.removeListener('rove:terminal:module-changed', listener)
    },
    closeAll: () => ipcRenderer.invoke('rove:terminal:close-all'),
    connect: (id: string, tabId: string, workspace: string) => ipcRenderer.invoke('rove:terminal:connect', id, tabId, workspace),
    create: (id: string, name?: string, history?: { tabId: string; restore: boolean; workspace?: string }) => {
      // The Host transport is JSON: omit absent arguments instead of turning
      // undefined array entries into null before the Host validates them.
      if (history !== undefined) return ipcRenderer.invoke('rove:terminal:create', id, name ?? id, history)
      return name === undefined ? ipcRenderer.invoke('rove:terminal:create', id) : ipcRenderer.invoke('rove:terminal:create', id, name)
    },
    saveOutput: (id: string) => ipcRenderer.invoke('rove:terminal:history-save', id),
    onHistoryStatus: (callback: (payload: { id: string; error?: string }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { id: string; error?: string }) => callback(payload)
      ipcRenderer.on('rove:terminal:history-status', listener)
      return () => ipcRenderer.removeListener('rove:terminal:history-status', listener)
    },
    list: (workspace?: string) => workspace === undefined ? ipcRenderer.invoke('rove:terminal:list') : ipcRenderer.invoke('rove:terminal:list', workspace),
    commands: (id: string) => ipcRenderer.invoke('rove:terminal:commands', id),
    captureCommand: (id: string, commandId: string) => ipcRenderer.invoke('rove:terminal:command-capture', id, commandId),
    onChanged: (callback: (payload: { id: string }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { id: string }) => callback(payload)
      ipcRenderer.on('rove:terminal:changed', listener)
      return () => ipcRenderer.removeListener('rove:terminal:changed', listener)
    },
    capture: (id: string, selection?: string) => selection === undefined ? ipcRenderer.invoke('rove:terminal:capture', id) : ipcRenderer.invoke('rove:terminal:capture', id, selection),
    rename: (id: string, name: string) => ipcRenderer.invoke('rove:terminal:rename', id, name),
    write: (id: string, value: string) => ipcRenderer.send('rove:terminal:write', { id, value }),
    resize: (id: string, cols: number, rows: number) => ipcRenderer.send('rove:terminal:resize', { id, cols, rows }),
    close: (id: string) => ipcRenderer.invoke('rove:terminal:close', id),
    onData: (callback: (payload: { id: string; data: string; sequence?: number; restored?: boolean; cols?: number; rows?: number }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { id: string; data: string; sequence?: number; restored?: boolean; cols?: number; rows?: number }) => callback(payload)
      ipcRenderer.on('rove:terminal:data', listener)
      return () => ipcRenderer.removeListener('rove:terminal:data', listener)
    },
    onExit: (callback: (payload: { id: string; code: number; signal?: number | string }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { id: string; code: number; signal?: number | string }) => callback(payload)
      ipcRenderer.on('rove:terminal:exit', listener)
      return () => ipcRenderer.removeListener('rove:terminal:exit', listener)
    },
  },
  onModuleViews: (callback: (views: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload)
    ipcRenderer.on('rove:module:views', listener)
    return () => ipcRenderer.removeListener('rove:module:views', listener)
  },
  onSessionEvent: (callback: (event: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload)
    ipcRenderer.on('rove:session:event', listener)
    return () => ipcRenderer.removeListener('rove:session:event', listener)
  },
}

contextBridge.exposeInMainWorld('rove', api)


// Pre-Host appearance reads already-loaded original settings; no disk/network work in this IPC.
const initialAppearance = ipcRenderer.sendSync('rove:appearance:read') as {
  palette: string; appearance: 'light' | 'dark'; colorScheme: 'light' | 'dark'; fontSize: number; tokens: Record<string, string>
} | null
let appliedAppearanceTokens: string[] = []
function applyAppearance(value: typeof initialAppearance) {
  if (!value || !document.body) return
  document.documentElement.style.colorScheme = value.colorScheme
  document.body.toggleAttribute('data-ds-dark-theme', value.colorScheme === 'dark')
  document.body.dataset.rovePalette = value.palette
  document.body.dataset.roveAppearance = value.appearance
  document.body.style.setProperty('--dsh-content-font-size', `${value.fontSize}px`)
  for (const name of appliedAppearanceTokens) document.body.style.removeProperty(name)
  appliedAppearanceTokens = Object.keys(value.tokens)
  for (const [name, token] of Object.entries(value.tokens)) document.body.style.setProperty(name, token)
}
contextBridge.exposeInMainWorld('roveAppearance', {
  applyInitial: () => applyAppearance(initialAppearance),
  publish: (value: unknown) => ipcRenderer.send('rove:appearance:publish', value),
})

// Read the original persisted preference before the first paint.
contextBridge.exposeInMainWorld('roveLanguage', {
  initial: ipcRenderer.sendSync('rove:language:read'),
  publish: (value: unknown) => ipcRenderer.send('rove:language:publish', value),
})
