import { normalizeWorkspaceModel, type TabNode, type TabsetNode, type WorkspaceModel, type WorkspaceNode } from 'react-resizable-panels'

export type TerminalStatus = { phase: 'starting' | 'ready' | 'exited' | 'failed'; label: string; exit?: { code: number; signal?: string | number } }

export type WorkspaceTabData =
  | ({ kind: 'terminal' } & TerminalStatus)
  | { kind: 'slot' | 'module'; key: string; moduleName?: string; titleFromSource?: boolean }
export type WorkspaceTab = TabNode<WorkspaceTabData>
export type LayoutModel = WorkspaceModel<WorkspaceTabData>
export interface SavedLayout { model: LayoutModel; hiddenViews: string[] }
export interface WorkspaceView {
  kind: 'slot' | 'module'
  key: string
  title: string
  /** Canonical Rove module name that owns this view. */
  moduleName?: string
}
export const starting = { kind: 'terminal' as const, phase: 'starting' as const, label: 'Starting shell…' }

export function tabsets(node: WorkspaceNode<WorkspaceTabData>): TabsetNode<WorkspaceTabData>[] {
  return node.type === 'tabset' ? [node] : node.children.flatMap(tabsets)
}
export const viewKey = (view: Pick<WorkspaceView, 'kind' | 'key'>) => `${view.kind}:${view.key}`
export function newLayout(terminal = true): SavedLayout {
  return { model: { version: 1, root: { type: 'tabset', id: 'terminals', tabs: terminal ? [{ id: crypto.randomUUID(), title: 'Terminal 1', data: starting }] : [] } }, hiddenViews: [] }
}

/** The layout library validates its tree; Rove owns the serializable tab payload. */
export function parseLayout(text: string): SavedLayout {
  if (text.length > 512 * 1024) throw new Error('The saved layout is too large')
  const value = JSON.parse(text)
  if (value?.version !== 1 || !Array.isArray(value.hiddenViews) || value.hiddenViews.length > 1000
    || value.hiddenViews.some((key: unknown) => typeof key !== 'string' || key.length > 1000)) throw new Error('Unsupported workspace layout')
  let count = 0
  const model = normalizeWorkspaceModel<WorkspaceTabData>(value.model, { mapTab: tab => {
    if (++count > 100) throw new Error('Save at most 100 workspace tabs')
    if (typeof tab.title !== 'string' || tab.title.length > 200) throw new Error('Invalid saved workspace tab')
    const data = tab.data as WorkspaceTabData | { kind: 'file' }
    if (data?.kind === 'terminal') return { id: tab.id, title: tab.title, data: starting }
    // File previews belong to the Files module and are not workspace tabs.
    if (data?.kind === 'file') return null
    if ((data?.kind === 'slot' || data?.kind === 'module') && typeof data.key === 'string' && data.key.length > 0 && data.key.length <= 1000) {
      if (data.titleFromSource !== undefined && typeof data.titleFromSource !== 'boolean') throw new Error('Invalid workspace title preference')
      const moduleName = typeof data.moduleName === 'string' && (/^[a-z0-9][a-z0-9-]{1,48}$/.test(data.moduleName) || data.moduleName === 'files')
        ? data.moduleName : undefined
      return { id: tab.id, title: tab.title, data: { kind: data.kind, key: data.key,
        ...(moduleName === undefined ? {} : { moduleName }),
        ...(data.titleFromSource === undefined ? {} : { titleFromSource: data.titleFromSource }) } }
    }
    throw new Error('Unknown saved workspace view')
  } })
  if (!model || model.floating?.length) throw new Error('Unsupported workspace layout')
  return { model, hiddenViews: [...new Set<string>(value.hiddenViews)] }
}

/** Exclude process identities, output and transient status from the saved arrangement. */
export function serializeLayout(model: LayoutModel, hiddenViews: readonly string[]): string {
  const saved = normalizeWorkspaceModel<WorkspaceTabData>(model, { mapTab: tab => ({
    id: tab.id, title: tab.title ?? 'Untitled', data: tab.data.kind === 'terminal' ? starting : tab.data,
  }) })
  return JSON.stringify({ version: 1, model: saved, hiddenViews: [...hiddenViews].sort() })
}
