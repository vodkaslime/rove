import type { Context } from '@deepseek-ai/cordis'
import { searchMatches, snapshotSearch, waitForSearchTarget, searchYield, type ApplicationSearch, type SearchItem, type SearchRequest } from '@rove/runtime/search'
import type { Translate } from '@rove/runtime/i18n'
import { TextSelection } from 'prosemirror-state'
import { DocumentSearchQuery } from './document-search-query.js'
import { revealMatch } from './document-search.js'
import { DocumentEditors } from './document-editors.js'
import { documentText } from '../shared/document.js'
import type { EditorService } from './service.js'

type Editor = ReturnType<EditorService['get']>
export const editorSearchId = (editor: Editor) => 'editor:' + editor.getSnapshot().id
const sourceVisible = (editor: Editor) => {
  const state = editor.documents.getSnapshot()
  return state.sourceSlots.includes(state.paneSlots[state.activePane]!) || state.navigation.surface === 'source'
}
const nativeView = (editor: Editor) => {
  const state = editor.documents.getSnapshot(), slot = state.paneSlots[state.activePane]!, current = state.current
  return current && DocumentEditors.for(editor.documents).peek(current.document.id, state.epoch, slot)?.editor
}
async function showEditor(search: ApplicationSearch, editor: Editor, signal: AbortSignal) {
  await search.navigate({ kind: 'view', id: editor.info.identity === 'builtin:text-editor' ? 'rove-builtin-text-editor' : editor.info.name + '-editor' }, signal)
}
async function revealNative(editor: Editor, query: string, signal: AbortSignal, expected?: { doc: import('prosemirror-model').Node; from: number; to: number }) {
  const view = await waitForSearchTarget(() => { const view = nativeView(editor); return view?.domElement?.isConnected && view }, signal)
  const state = view.prosemirrorState
  if (expected && !state.doc.eq(expected.doc)) throw new Error('This content changed. Refresh the search and try again.')
  const match = expected ?? new DocumentSearchQuery({ search: query, literal: true }).findNext(state)
  if (match) {
    view.prosemirrorView.dispatch(state.tr.setSelection(TextSelection.create(state.doc, match.from, match.to)).setMeta('addToHistory', false))
    view.prosemirrorView.focus(); revealMatch(view)
  } else {
    // Title/path-only hits still focus their actual document.
    const current = editor.documents.getSnapshot().current
    const blocks = [...current?.document.blocks ?? []]
    let blockId: string | undefined
    while (blocks.length) {
      const block = blocks.shift()!
      if (searchMatches(documentText([{ ...block, children: [] }]), query, 1).length) { blockId = block.id; break }
      blocks.push(...block.children ?? [])
    }
    const block = blockId && view.domElement!.querySelector<HTMLElement>(`[data-id="${CSS.escape(blockId)}"]`)
    if (block) { block.tabIndex = -1; block.focus(); block.scrollIntoView({ block: 'center' }); return }
    if (!current || !searchMatches(current.document.title + '\n' + current.path, query, 1).length) throw new Error('This content changed. Refresh the search and try again.')
    const title = view.domElement!.closest('[data-document-pane]')?.querySelector<HTMLElement>('textarea')
    ;(title ?? view.domElement!).focus(); (title ?? view.domElement!).scrollIntoView({ block: 'nearest' })
  }
}

export function installEditorSearch(ctx: Context, service: EditorService) {
  ctx.inject(['roveSearch'], scope => {
    const releases = new Map<string, () => void>(), search = scope.roveSearch
    const t = () => scope.locale.bind('rove') as Translate
    const synchronize = () => {
      const active = service.getSnapshot().filter(item => item.active && !!item.root)
      for (const [id, release] of releases) if (!active.some(item => item.id === id)) { release(); releases.delete(id) }
      for (const item of active) if (!releases.has(item.id)) {
        const editor = service.get(item.id), id = editorSearchId(editor)
        releases.set(item.id, search.register({ id, moduleId: editor.info.name, workspaceRoot: editor.info.root, viewIds: [id], label: () => t()('Documents') + ' · ' + editor.info.name,
          search: snapshotSearch(request => collect(search, editor, request, t())) }))
      }
    }
    scope.effect(() => service.subscribe(synchronize)); synchronize()
    scope.effect(() => () => { for (const release of releases.values()) release(); releases.clear() })
  })
}

async function collect(search: ApplicationSearch, editor: Editor, request: SearchRequest, t: Translate) {
  const items: SearchItem[] = [], notes = editor.documents, state = notes.getSnapshot(), warnings: string[] = [], openPaths = new Set<string>()
  const current = request.scope === 'current', query = request.query
  if (current && !sourceVisible(editor)) {
    const view = nativeView(editor)
    if (!view || !state.current) return { items }
    const captured = view.prosemirrorState, matcher = new DocumentSearchQuery({ search: query, literal: true }), path = state.current.path
    for (let pos = 0; pos < captured.doc.content.size && items.length < 2000;) {
      const match = matcher.findNext(captured, pos); if (!match) break
      pos = Math.max(match.to, pos + 1)
      if (items.length % 40 === 0) await searchYield(request.signal)
      items.push({ id: String(match.from), title: state.current.document.title || t('Untitled'), location: path,
        excerpt: captured.doc.textBetween(Math.max(0, match.from - 60), Math.min(captured.doc.content.size, match.to + 120), '\n'),
        reveal: async signal => { await showEditor(search, editor, signal); await notes.open(path); notes.selectSurface('document'); signal.throwIfAborted(); await revealNative(editor, query, signal, { doc: captured.doc, ...match }) } })
    }
  } else {
    for (const buffer of editor.searchBuffers().filter(buffer => !current || buffer.id === editor.getSnapshot().documentId)) {
      openPaths.add(buffer.path)
      for (const match of searchMatches(buffer.text, query, 2000)) {
        items.push({ id: 'source:' + buffer.id + ':' + match.from, title: buffer.path.split('/').at(-1) || t('Untitled'), location: buffer.path,
          excerpt: match.excerpt, reveal: async signal => {
            await showEditor(search, editor, signal); signal.throwIfAborted()
            notes.selectSurface('source'); const slot = notes.getSnapshot().paneSlots[notes.getSnapshot().activePane]!
            editor.prepareSourcePane(slot, buffer.id); editor.activateSourcePane(slot); editor.switchDocument(buffer.id)
            await waitForSearchTarget(() => document.querySelector(`[data-application-editor="${CSS.escape(editorSearchId(editor))}"] .cm-content`), signal)
            editor.revealSearchMatch(buffer.id, buffer.text, match.from, match.to)
          } })
      }
    }
    if (!current) {
      for (const tab of state.openDocuments) {
        const buffer = notes.document(tab.id); if (!buffer) continue
        openPaths.add(buffer.current.path)
        const text = buffer.current.document.title + '\n' + documentText(buffer.current.document.blocks), match = searchMatches(text, query, 1)[0]
        if (!match && !searchMatches(tab.path, query, 1).length) continue
        items.push({ id: 'native:' + tab.id, title: tab.title || t('Untitled'), location: tab.path, excerpt: match?.excerpt, reveal: async signal => {
          await showEditor(search, editor, signal); await notes.open(tab.path); notes.selectSurface('document'); signal.throwIfAborted(); await revealNative(editor, query, signal)
        } })
      }
      // Use the module's original saved library, replacing open files with their live buffers.
      for (let offset = 0; offset < 2000; offset += 200) {
        await searchYield(request.signal)
        const saved = await notes.searchLibrary({ text: query, literal: true, offset, limit: 200 })
        request.signal.throwIfAborted()
        warnings.push(...saved.errors.map(error => error.path + ': ' + error.message))
        for (const note of saved.notes) if (!openPaths.has(note.path)) items.push({ id: 'saved:' + note.path, title: note.title || t('Untitled'), location: note.path, excerpt: note.excerpt,
          reveal: async signal => {
            await showEditor(search, editor, signal); request.signal.throwIfAborted(); signal.throwIfAborted()
            const { openLibraryDocument } = await import('./library-navigation.js')
            const mode = await openLibraryDocument(notes, editor, note.path); signal.throwIfAborted(); notes.selectSurface(mode)
            if (mode === 'document') await revealNative(editor, query, signal)
            else {
              await waitForSearchTarget(() => document.querySelector(`[data-application-editor="${CSS.escape(editorSearchId(editor))}"] .cm-content`), signal)
              const file = editor.getSnapshot(), match = searchMatches(file.text, query, 1)[0]
              if (match) editor.revealSearchMatch(file.documentId, file.text, match.from, match.to)
              else editor.focusSourcePane(notes.getSnapshot().paneSlots[notes.getSnapshot().activePane]!)
            }
          } })
        if (offset + 200 >= saved.total) break
        if (offset === 1800) warnings.push(t('Showing the first 2000 matches. Refine the query to see fewer results.'))
      }
    }
  }
  if (items.length >= 2000) warnings.push(t('Showing the first 2000 matches. Refine the query to see fewer results.'))
  return { items: items.slice(0, 2000), warnings: [...new Set(warnings)], coverage: t('Saved native and Markdown documents in this module’s library, plus live editor buffers. Media bytes are not indexed.') }
}
