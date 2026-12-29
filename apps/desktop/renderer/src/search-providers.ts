import { conversationSearch } from './conversation-search.js'
import { useEffect, useRef } from 'react'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import { searchMatches, type ApplicationSearch, type SearchItem, type SearchProvider, type SearchRequest } from '@rove/runtime/search'
import type { Translate } from '@rove/runtime/i18n'
import type { ClientRuntime, DesktopClient } from './client-types.js'
import type { ModuleLibraryData } from './ModulesLibrary.js'
import type { WorkspaceLayoutControls } from './Workspace.js'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-workspace-files/client'

export async function searchFrame(signal: AbortSignal) {
  signal.throwIfAborted(); await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); signal.throwIfAborted()
}
export async function waitSearchTarget<T>(read: () => T | undefined | null | false, signal: AbortSignal): Promise<T> {
  for (let index = 0; index < 120; index++) { signal.throwIfAborted(); const value = read(); if (value) return value; await searchFrame(signal) }
  throw new Error('The search destination is unavailable.')
}

export function useApplicationProviders(options: { search?: ApplicationSearch; root?: string; client: DesktopClient; navigationClient?: ClientRuntime; data?: ModuleLibraryData; controls?: WorkspaceLayoutControls; t: Translate }) {
  const current = useRef(options); current.current = options
  useEffect(() => {
    const { search, root } = current.current
    if (!search || !root) return
    const releases = [search.register({ id: 'app:modules', viewIds: ['app:modules-view'], workspaceRoot: root, label: () => current.current.t('Modules and views'), search(request) {
      const { data, controls, t } = current.current
      const items: SearchItem[] = []
      for (const source of controls?.sources ?? []) if (searchMatches(source.title + ' ' + source.key, request.query, 1).length) items.push({
        id: 'view:' + source.key, title: source.title, location: t('Open view'), reveal: signal => search.navigate({ kind: 'view', id: source.key }, signal),
      })
      const modules = [{ id: 'terminal', name: t('Terminal'), description: t('Your shell, in your workspace.') }, ...(data?.modules ?? []).filter(module => module.source !== 'builtin').map(module => ({ id: 'module:' + module.name, name: module.packageName === '@rove/editor' ? t('Text editor') : module.packageName === '@rove/agent-reactions' ? t('Active mode') : module.displayName ?? module.name, description: module.description }))]
      for (const plugin of data?.plugins ?? []) if (!plugin.projectName && plugin.workspaceRoot === root) modules.push({ id: 'plugin:' + plugin.pluginId, name: plugin.name, description: plugin.purpose })
      for (const module of modules) if (searchMatches(module.name + ' ' + module.description, request.query, 1).length) items.push({ id: module.id, title: module.name, excerpt: module.description, location: t('Modules'), reveal: signal => search.navigate({ kind: 'module', id: module.id }, signal) })
      return page(items, request)
    } }), search.register({ id: 'app:settings', workspaceRoot: root, label: () => current.current.t('Settings'), search(request) {
      const { client, t } = current.current, items: SearchItem[] = []
      for (const entry of client.slots.entriesOfSlot('settings.section')) {
        const section = entry.options.id!, title = resolveSlotLabel(entry.options.label) ?? section
        const fields = section === 'terminal' ? [['fontFamily', 'Font family'], ['fontSize', 'Terminal font size'], ['scrollback', 'Scrollback lines'], ['cursorStyle', 'Cursor style'], ['screenReaderMode', 'Screen reader support'], ['nativeShortcuts', 'Terminal native shortcuts']] as const : []
        if (searchMatches(title + ' ' + section, request.query, 1).length) items.push({ id: section, title, location: t('Settings'), reveal: signal => search.navigate({ kind: 'settings', id: section }, signal) })
        for (const [key, field] of fields) if (searchMatches(t(field) + ' ' + field + ' ' + title, request.query, 1).length) items.push({ id: section + ':' + field, title: t(field), location: title, reveal: signal => search.navigate({ kind: 'settings', id: section, field: key }, signal) })
      }
      return page(items, request)
    } })]
    const navigation = current.current.navigationClient
    if (navigation) { releases.push(search.register(workspaceFileProvider(search, root, navigation, () => current.current.t))); releases.push(search.register(conversationSearch(search, root, navigation, () => current.current.t))) }
    return () => { for (const release of releases) release() }
  }, [options.search, options.root, options.navigationClient])
}

export function page(items: SearchItem[], request: SearchRequest) {
  const offset = Number(request.cursor ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Refresh the search before loading more results.')
  return { items: items.slice(offset, offset + request.limit), total: items.length, ...(offset + request.limit < items.length ? { cursor: String(offset + request.limit) } : {}) }
}

export function workspaceFileProvider(search: ApplicationSearch, root: string, client: ClientRuntime, locale: () => Translate): SearchProvider {
  type Entry = { path: string; type: 'file' | 'directory' | 'other'; size?: number }
  type Scan = { query: string; sessionId: SessionId; pending: Entry[]; visited: Set<string>; warnings: Set<string>; scanned: number; ready: SearchItem[]; revision: number }
  const scans = new Map<string, Scan>()
  return { id: 'app:files', workspaceRoot: root, label: () => locale()('Files'), async search(request) {
    const t = locale(), remote = client.ctx.get('remote.workspaceFiles')
    if (!remote) throw new Error('File search is unavailable on this connection.')
    const selected = client.sessionList.store.getSnapshot(), id = selected.currentAddress?.childSessionId ?? selected.current
    if (!id) throw new Error('Wait for the conversation to open')
    const token = request.cursor?.slice(0, request.cursor.lastIndexOf(':')) ?? crypto.randomUUID()
    const scan: Scan | undefined = request.cursor ? scans.get(token) : { query: request.query, sessionId: id, pending: [{ path: '', type: 'directory' }], visited: new Set(), warnings: new Set(), scanned: 0, ready: [], revision: 0 }
    if (!scan || scan.query !== request.query || scan.sessionId !== id || request.cursor && Number(request.cursor.slice(request.cursor.lastIndexOf(':') + 1)) !== scan.revision) throw new Error('Refresh the search before loading more results.')
    if (!request.cursor) { scans.set(token, scan); request.signal.addEventListener('abort', () => scans.delete(token), { once: true }) }
    let budget = 40
    while (scan.pending.length && scan.ready.length < request.limit && budget-- > 0) {
      request.signal.throwIfAborted()
      const entry = scan.pending.shift()!
      if (scan.visited.has(entry.path)) continue
      scan.visited.add(entry.path); scan.scanned++
      if (scan.scanned > 10000) { scan.warnings.add(t('File search stopped after 10000 entries. Narrow the search in the file browser.')); scan.pending = []; break }
      if (entry.type === 'directory') {
        if (entry.path.split('/').length > 16) { scan.warnings.add(entry.path + ': ' + t('Folder depth limit reached.')); continue }
        const result = await remote.list(scan.sessionId, entry.path || '.', request.signal)
        if (!result.ok) { scan.warnings.add(t('Could not read this file.')); continue }
        if (result.value.truncated) scan.warnings.add(entry.path + ': ' + t('The folder listing is incomplete.'))
        for (const child of [...result.value.entries].sort((a, b) => a.name.localeCompare(b.name))) {
          if (['.git', '.rove', 'node_modules', '.venv', '.artifacts'].includes(child.name)) continue
          scan.pending.push({ ...child, path: entry.path ? entry.path + '/' + child.name : child.name })
        }
        continue
      }
      if (entry.type !== 'file' || entry.path.endsWith('.rove.json')) continue
      const path = entry.path, sessionId = scan.sessionId
      const add = (from: number, excerpt?: string, line?: number, version?: string) => scan.ready.push({ id: path + ':' + from, title: path.split('/').at(-1)!, location: path + (line ? ':' + line : ''), excerpt, reveal: async signal => {
        const stat = await remote.stat(sessionId, path, signal)
        if (!stat.ok) throw new Error(stat.error.message)
        if (version && stat.value.version !== version) throw new Error('This content changed. Refresh the search and try again.')
        signal.throwIfAborted()
        const files = client.ctx.get('roveFiles')
        if (!files) throw new Error('The Files module is unavailable.')
        files.open({ sessionId, workspaceRoot: root, path, ...(line ? { line } : {}) })
      } })
      let found = false
      if ((entry.size ?? 0) <= 1048576) {
        const result = await remote.readBytes(sessionId, path, { offset: 0, length: 1048576 }, request.signal)
        if (result.ok) {
          try {
            const bytes = Uint8Array.from(atob(result.value.data), char => char.charCodeAt(0)), text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
            if (!text.includes('\0')) {
              const matches = searchMatches(text, request.query, 2001)
              let previous = 0, line = 1
              for (const match of matches.slice(0, 2000)) { line += text.slice(previous, match.from).split('\n').length - 1; previous = match.from; add(match.from, match.excerpt, line, result.value.version); found = true }
              if (matches.length > 2000) scan.warnings.add(path + ': ' + t('Showing the first 2000 matches. Refine the query to see fewer results.'))
            }
            if (!result.value.eof) scan.warnings.add(path + ': ' + t('This content changed. Refresh the search and try again.'))
          } catch { /* Binary content is outside the text corpus; its name remains searchable. */ }
        } else scan.warnings.add(t('Could not read this file.'))
      }
      if (!found && searchMatches(path, request.query, 1).length) add(-1)
    }
    request.signal.throwIfAborted()
    const items = scan.ready.splice(0, request.limit), more = scan.pending.length > 0 || scan.ready.length > 0
    scan.revision++
    if (!more) scans.delete(token)
    return { items, ...(more ? { cursor: token + ':' + scan.revision } : {}), coverage: t('File names and text files up to 1 MiB; dependencies and application internals excluded. Load more to continue scanning.'), warnings: [...scan.warnings] }
  } }
}
