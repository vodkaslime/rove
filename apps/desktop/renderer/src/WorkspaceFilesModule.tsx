import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ClientRemote } from '@deepseek-ai/dsh-api-gateway/client'
import type { RemoteFailure } from '@deepseek-ai/dsh-api-remotes/client'
import type { WorkspaceDirectoryEntry, WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RoveFilesNavigation } from '../../../../packages/desktop-client/src/client/files-navigation.js'
import { useI18n } from './i18n.js'
import { Icon } from './WorkbenchControls.js'
import { friendlyErrorText } from './friendly-error.js'

type DirectoryState =
  | { kind: 'loading' }
  | { kind: 'ready'; entries: readonly WorkspaceDirectoryEntry[]; truncated: boolean }
  | { kind: 'error'; error: RemoteFailure | Error }

type FilesViewMode = 'explorer' | 'grid' | 'columns'
type FilePreviewTab = { path: string; line?: number }

export interface WorkspaceFilesModuleProps {
  workspaceRoot?: string
  sessionId?: SessionId
  remote: ClientRemote
  roveFiles: RoveFilesNavigation
}

function childPath(parent: string, name: string): string {
  return parent ? `${parent.replace(/[/\\\\]+$/, '')}/${name}` : name
}

function sortEntries(entries: readonly WorkspaceDirectoryEntry[]): WorkspaceDirectoryEntry[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  return [...entries].sort((left, right) => {
    const directories = Number(right.type === 'directory') - Number(left.type === 'directory')
    return directories || collator.compare(left.name, right.name)
  })
}

function errorMessage(error: RemoteFailure | Error, t: ReturnType<typeof useI18n>['t']): string {
  return friendlyErrorText(error, t)
}

function entryIcon(entry: WorkspaceDirectoryEntry): ReactNode {
  return <Icon name={entry.type === 'directory' ? 'folder' : 'grid'} />
}

function formatBytes(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return ''
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let amount = value / 1024, index = 0
  while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index++ }
  return `${amount >= 10 ? Math.round(amount) : amount.toFixed(1)} ${units[index]}`
}

function pathParts(path: string): string[] {
  return path.split('/').filter(Boolean)
}

function ancestorPaths(path: string): string[] {
  const paths = ['']
  let current = ''
  for (const part of pathParts(path)) {
    current = current ? `${current}/${part}` : part
    paths.push(current)
  }
  return paths
}

function readViewMode(root: string): FilesViewMode {
  try {
    const saved = localStorage.getItem(`rove.files.view-mode:${root}`)
    return saved === 'grid' || saved === 'columns' || saved === 'explorer' ? saved : 'explorer'
  } catch {
    return 'explorer'
  }
}

/** The system Files module owns browsing and its secondary preview tabs. */
export function WorkspaceFilesModule(props: WorkspaceFilesModuleProps) {
  return <WorkspaceFilesBrowser {...props} />
}

function WorkspaceFilesBrowser({ workspaceRoot, sessionId, remote, roveFiles }: WorkspaceFilesModuleProps) {
  const { t } = useI18n()
  const root = workspaceRoot ?? ''
  const [directories, setDirectories] = useState<Record<string, DirectoryState>>({})
  const [expanded, setExpanded] = useState<Set<string>>(() => root ? new Set(['']) : new Set())
  const [mode, setMode] = useState<FilesViewMode>(() => readViewMode(root))
  const [gridPath, setGridPath] = useState('')
  const [columnPath, setColumnPath] = useState('')
  const [previewTabs, setPreviewTabs] = useState<FilePreviewTab[]>([])
  const [activePreviewPath, setActivePreviewPath] = useState<string>()

  // Read the preference when a different workspace is mounted. Keep the
  // write effect keyed only by mode so a workspace switch never writes the
  // previous workspace's mode over the new workspace's saved preference.
  useEffect(() => {
    setMode(previous => {
      const next = readViewMode(root)
      return previous === next ? previous : next
    })
  }, [root])
  useEffect(() => {
    try { localStorage.setItem(`rove.files.view-mode:${root}`, mode) } catch { /* storage is optional */ }
  }, [mode])

  useEffect(() => {
    const controller = new AbortController()
    setDirectories({})
    setExpanded(root ? new Set(['']) : new Set())
    setGridPath('')
    setColumnPath('')
    setPreviewTabs([])
    setActivePreviewPath(undefined)
    if (!sessionId || !root) return () => controller.abort()
    void remote.workspaceFiles.list(sessionId, '.', controller.signal).then(result => {
      if (controller.signal.aborted) return
      setDirectories({ '': result.ok
        ? { kind: 'ready', entries: result.value.entries, truncated: result.value.truncated }
        : { kind: 'error', error: result.error } })
    }).catch(error => {
      if (!controller.signal.aborted) setDirectories({ '': { kind: 'error', error: error instanceof Error ? error : new Error(String(error)) } })
    })
    return () => controller.abort()
  }, [root, sessionId])

  const openPreview = useCallback((path: string, line?: number) => {
    setPreviewTabs(previous => {
      const index = previous.findIndex(tab => tab.path === path)
      if (index < 0) return [...previous, { path, ...(line && line > 0 ? { line } : {}) }]
      if (!line || line <= 0 || previous[index]!.line === line) return previous
      const next = [...previous]
      next[index] = { path, line }
      return next
    })
    setActivePreviewPath(path)
  }, [])

  const closePreview = useCallback((path: string) => {
    const index = previewTabs.findIndex(tab => tab.path === path)
    if (index < 0) return
    const next = previewTabs.filter(tab => tab.path !== path)
    setPreviewTabs(next)
    if (activePreviewPath === path) setActivePreviewPath(next[Math.min(index, next.length - 1)]?.path)
  }, [activePreviewPath, previewTabs])

  useEffect(() => {
    let handled = 0
    const reveal = () => {
      const request = roveFiles.store.getSnapshot()
      if (!request || request.workspaceRoot !== root || request.sessionId !== sessionId || request.sequence === handled) return
      handled = request.sequence
      openPreview(request.path, request.line)
    }
    reveal()
    return roveFiles.store.subscribe(reveal)
  }, [openPreview, root, roveFiles, sessionId])

  const loadDirectory = useCallback((path: string) => {
    if (!sessionId || directories[path]?.kind === 'loading') return
    const controller = new AbortController()
    setDirectories(previous => ({ ...previous, [path]: { kind: 'loading' } }))
    void remote.workspaceFiles.list(sessionId, path || '.', controller.signal).then(result => {
      setDirectories(previous => ({ ...previous, [path]: result.ok
        ? { kind: 'ready', entries: result.value.entries, truncated: result.value.truncated }
        : { kind: 'error', error: result.error } }))
    }).catch(error => {
      setDirectories(previous => ({ ...previous, [path]: { kind: 'error', error: error instanceof Error ? error : new Error(String(error)) } }))
    })
  }, [directories, remote, sessionId])

  const openFile = useCallback((path: string) => {
    if (!sessionId || !root) return
    roveFiles.open({ sessionId, workspaceRoot: root, path })
    openPreview(path)
  }, [openPreview, root, roveFiles, sessionId])

  const toggleDirectory = useCallback((path: string) => {
    setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else {
        next.add(path)
        if (!directories[path]) loadDirectory(path)
      }
      return next
    })
  }, [directories, loadDirectory])

  const openDirectory = useCallback((path: string, view: 'grid' | 'columns') => {
    if (view === 'grid') setGridPath(path)
    else setColumnPath(path)
    if (!directories[path]) loadDirectory(path)
  }, [directories, loadDirectory])

  const renderColumnEntry = useCallback((entry: WorkspaceDirectoryEntry, path: string): ReactNode => {
    const directory = entry.type === 'directory'
    const file = entry.type === 'file'
    const action = directory ? () => openDirectory(path, 'columns') : file ? () => openFile(path) : undefined
    return <li key={path} className="workspace-files-entry">
      {action ? <button type="button" className="workspace-files-column-row" onClick={action}>
        <span className="workspace-files-entry-icon">{entryIcon(entry)}</span>
        <span className="workspace-files-entry-name">{entry.name}</span>
        {file && <span className="workspace-files-entry-size">{formatBytes(entry.size)}</span>}
      </button> : <span className="workspace-files-column-row workspace-files-row-disabled" aria-disabled="true">
        <span className="workspace-files-entry-icon">{entryIcon(entry)}</span><span className="workspace-files-entry-name">{entry.name}</span>
      </span>}
    </li>
  }, [openDirectory, openFile])

  const renderColumnLevel = useCallback((path: string): ReactNode => {
    const state = directories[path]
    if (!state || state.kind === 'loading') return <li className="workspace-files-note" key={`${path}:loading`}>{t('Loading…')}</li>
    if (state.kind === 'error') return <li className="workspace-files-note workspace-files-error" key={`${path}:error`}>{errorMessage(state.error, t)}</li>
    return <>
      {state.entries.length === 0 && <li className="workspace-files-note" key={`${path}:empty`}>{t('Empty folder')}</li>}
      {sortEntries(state.entries).map(entry => renderColumnEntry(entry, childPath(path, entry.name)))}
      {state.truncated && <li className="workspace-files-note" key={`${path}:truncated`}>{t('Some entries are hidden.')}</li>}
    </>
  }, [directories, renderColumnEntry, t])

  const renderGridEntry = useCallback((entry: WorkspaceDirectoryEntry, path: string): ReactNode => {
    const directory = entry.type === 'directory'
    const file = entry.type === 'file'
    const action = directory ? () => openDirectory(path, 'grid') : file ? () => openFile(path) : undefined
    const content = <>
      <span className="workspace-files-entry-icon">{entryIcon(entry)}</span>
      <span className="workspace-files-entry-name">{entry.name}</span>
    </>
    return <div key={path} className="workspace-files-grid-entry">
      {action
        ? <button type="button" className="workspace-files-card" onClick={action}>{content}</button>
        : <div className="workspace-files-card workspace-files-row-disabled" aria-disabled="true">{content}</div>}
    </div>
  }, [openDirectory, openFile])

  const renderGridLevel = useCallback((path: string): ReactNode => {
    const state = directories[path]
    if (!state || state.kind === 'loading') return <div className="workspace-files-note" key={`${path}:loading`}>{t('Loading…')}</div>
    if (state.kind === 'error') return <div className="workspace-files-note workspace-files-error" key={`${path}:error`}>{errorMessage(state.error, t)}</div>
    return <>
      {state.entries.length === 0 && <div className="workspace-files-note" key={`${path}:empty`}>{t('Empty folder')}</div>}
      {sortEntries(state.entries).map(entry => renderGridEntry(entry, childPath(path, entry.name)))}
      {state.truncated && <div className="workspace-files-note" key={`${path}:truncated`}>{t('Some entries are hidden.')}</div>}
    </>
  }, [directories, renderGridEntry, t])

  const renderDirectory = useCallback((path: string, depth = 0): ReactNode => {
    const state = directories[path]
    if (!state || state.kind === 'loading') return <li key={`${path}:loading`} className="workspace-files-note">{t('Loading…')}</li>
    if (state.kind === 'error') return <li key={`${path}:error`} className="workspace-files-note workspace-files-error">{errorMessage(state.error, t)}</li>
    return <>
      {state.entries.length === 0 && <li key={`${path}:empty`} className="workspace-files-note">{t('Empty folder')}</li>}
      {sortEntries(state.entries).map(entry => {
        const fullPath = childPath(path, entry.name)
        const isExpanded = entry.type === 'directory' && expanded.has(fullPath)
        return <li key={fullPath} className="workspace-files-entry" style={{ paddingLeft: `${depth * 12}px` }}>
          <button type="button" className="workspace-files-row" aria-expanded={entry.type === 'directory' ? isExpanded : undefined}
            onClick={() => entry.type === 'directory' ? toggleDirectory(fullPath) : entry.type === 'file' ? openFile(fullPath) : undefined}>
            <span className="workspace-files-entry-icon">{entryIcon(entry)}</span><span className="workspace-files-entry-name">{entry.name}</span>{entry.type === 'file' && <span className="workspace-files-entry-size">{formatBytes(entry.size)}</span>}
          </button>
          {isExpanded && <ul>{renderDirectory(fullPath, depth + 1)}</ul>}
        </li>
      })}
      {state.truncated && <li key={`${path}:truncated`} className="workspace-files-note">{t('Some entries are hidden.')}</li>}
    </>
  }, [directories, expanded, openFile, t, toggleDirectory])

  const renderGrid = () => <div className="workspace-files-grid-view">
    <nav className="workspace-files-breadcrumb" aria-label={t('Current folder')}>
      {ancestorPaths(gridPath).map((path, index, paths) => <span key={path || '.'}>
        {index > 0 && <span className="workspace-files-breadcrumb-separator">/</span>}
        <button type="button" onClick={() => openDirectory(path, 'grid')} aria-current={index === paths.length - 1 ? 'page' : undefined}>{pathParts(path).at(-1) || '.'}</button>
      </span>)}
    </nav>
    <div className="workspace-files-grid">{renderGridLevel(gridPath)}</div>
  </div>

  const renderColumns = () => <div className="workspace-files-columns-view" aria-label={t('Columns view')}>
    {ancestorPaths(columnPath).map(path => <section className="workspace-files-column" key={path || '.'}>
      <header>{pathParts(path).at(-1) || '.'}</header>
      <ul>{renderColumnLevel(path)}</ul>
    </section>)}
  </div>

  const activePreview = previewTabs.find(tab => tab.path === activePreviewPath)
  const renderPreviewTabs = () => <nav className="workspace-files-preview-tabs" role="tablist" aria-label={t('Open files')}>
    <button type="button" role="tab" aria-selected={!activePreview} className={!activePreview ? 'active' : ''} onClick={() => setActivePreviewPath(undefined)}>{t('Files')}</button>
    {previewTabs.map(tab => <span className="workspace-files-preview-tab" key={tab.path}>
      <button type="button" role="tab" aria-selected={activePreview?.path === tab.path} className={activePreview?.path === tab.path ? 'active' : ''} title={tab.path} onClick={() => setActivePreviewPath(tab.path)}>{tab.path.split('/').at(-1) || tab.path}</button>
      <button type="button" className="workspace-files-preview-tab-close" aria-label={t('Close preview')} title={t('Close preview')} onClick={() => closePreview(tab.path)}>×</button>
    </span>)}
  </nav>

  return <section className="workspace-files-module" aria-label={t('Files')}>
    <header className="workspace-files-module-header">
      <div><span className="workspace-files-module-eyebrow">{t('WORKSPACE')}</span><h2><Icon name="folder" />{t('Files')}</h2></div>
      <div className="workspace-files-header-actions">
        <div className="workspace-files-view-switcher" role="group" aria-label={t('File browser view')}>
          {([['explorer', 'Explorer view', 'folder'], ['grid', 'Grid view', 'grid'], ['columns', 'Columns view', 'layout']] as const).map(([value, label, icon]) => <button key={value} type="button" className="workspace-files-view-button" aria-label={t(label)} title={t(label)} aria-pressed={mode === value} onClick={() => setMode(value)}><Icon name={icon} /></button>)}
        </div>
        <button type="button" className="workbench-button" aria-label={t('Reload files')} title={t('Reload files')} onClick={() => {
          const paths = new Set([...Object.keys(directories), ...expanded, gridPath, columnPath])
          setDirectories(Object.fromEntries([...paths].map(path => [path, { kind: 'loading' as const }])))
          for (const path of paths) loadDirectory(path)
        }}><Icon name="refresh" /></button>
      </div>
    </header>
    <div className="workspace-files-module-path" title={root}>{root.split(/[\\/]/).filter(Boolean).at(-1) ?? root}</div>
    {renderPreviewTabs()}
    {!sessionId || !root ? <p className="workspace-files-empty" role="status">{t('Files are unavailable until a conversation is open.')}</p> : <div className="workspace-files-module-body">
      {activePreview ? <WorkspaceFilePreview {...{ workspaceRoot, sessionId, remote }} path={activePreview.path} fileLine={activePreview.line} /> : <>
        {mode === 'explorer' && <aside className="workspace-files-tree" aria-label={t('Workspace file tree')}><ul>{renderDirectory('')}</ul></aside>}
        {mode === 'grid' && renderGrid()}
        {mode === 'columns' && renderColumns()}
      </>}
    </div>}
  </section>
}

function WorkspaceFilePreview({ workspaceRoot, sessionId, remote, path, fileLine }: Pick<WorkspaceFilesModuleProps, 'workspaceRoot' | 'sessionId' | 'remote'> & { path: string; fileLine?: number }) {
  const { t } = useI18n()
  const [state, setState] = useState<{ value?: WorkspaceFileText; error?: RemoteFailure | Error; loading: boolean }>({ loading: true })
  const offset = fileLine && fileLine > 0 ? fileLine : 1
  useEffect(() => {
    const controller = new AbortController()
    setState({ loading: true })
    if (!sessionId || !workspaceRoot) {
      setState({ loading: false, error: new Error(t('Files are unavailable until a conversation is open.')) })
      return () => controller.abort()
    }
    void remote.workspaceFiles.read(sessionId, path, { offset, limit: 1200 }, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setState(result.ok ? { loading: false, value: result.value } : { loading: false, error: result.error })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ loading: false, error: error instanceof Error ? error : new Error(String(error)) })
    })
    return () => controller.abort()
  }, [offset, path, remote, sessionId, t, workspaceRoot])
  return <div className="workspace-files-preview workspace-file-document" aria-label={t('{title} view', { title: path })}>
    <header className="workspace-files-module-header">
      <div><span className="workspace-files-module-eyebrow">{t('File')}</span><h2 title={path}>{path.split('/').at(-1) || path}</h2></div>
      <span className="workspace-files-document-meta">{state.value ? `${state.value.lines} ${t('lines')}` : ''}</span>
    </header>
    <div className="workspace-files-module-path" title={path}>{path}{offset > 1 ? ` · ${t('Starting line')} ${offset}` : ''}</div>
    {state.loading && <p className="workspace-files-empty" role="status">{t('Loading file…')}</p>}
    {state.error && <p className="workspace-files-empty workspace-files-error" role="alert">{errorMessage(state.error, t)}</p>}
    {state.value && <pre className="workspace-files-document-content">{state.value.text}</pre>}
  </div>
}

