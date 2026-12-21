import React, { useSyncExternalStore, type ComponentType } from 'react'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import type { MemoRichTextProps } from '../../../editor/src/client/memo-rich-text.js'
import { Service, type Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@rove/runtime/search'
import { snapshotSearch } from '@rove/runtime/search'
import type { Translate } from '@rove/runtime/i18n'
import { memoSearchText, memoTitle, type MemoInfo, type MemoRequest, type MemoSource } from '../types.js'
import { MemoController } from './controller.js'
import { MemoView, MemoReminders } from './view.js'
import css from './memo.css?inline'

declare module '@deepseek-ai/cordis' {
  interface Context { roveMemoUi: MemoPresentation }
  interface Events { 'rove/client-flush'(): void | Promise<void>; 'rove/client-closing'(): void | Promise<void> }
}
export const inject = ['locale', 'theme', 'roveSearch', 'roveEditor']
export function apply(ctx: Context) { ctx.plugin(MemoPresentation) }

class MemoPresentation extends Service {
  static inject = ['locale', 'theme', 'roveSearch', 'roveEditor']
  private readonly controllers = new Map<string, MemoController>()
  private readonly listeners = new Set<() => void>()
  private roots: string[] = []
  getSnapshot = () => this.roots
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private changed() { this.roots = [...this.controllers.keys()]; for (const listener of this.listeners) listener() }
  capture(root: string, text: string, source: MemoSource) { const memo = this.controllers.get(root); if (!memo) throw new Error('Enable Memos in this workspace.'); return memo.capture(text, source) }
  available(root: string) { return this.controllers.has(root) }
  readonly View = (props: Omit<Parameters<typeof MemoView>[0], 'language' | 'theme' | 'rich'>) => {
    const locale = useSyncExternalStore(listener => this.ctx.locale.subscribe(listener), () => this.ctx.locale.getSnapshot())
    const theme = useSyncExternalStore(listener => this.ctx.on('theme/change', listener), () => this.ctx.theme.getTheme())
    return React.createElement(MemoView, { ...props, language: locale.active, theme: theme.active.colorScheme, rich: this.ctx.get('roveEditor') as unknown as MemoEditorCapability })
  }
  readonly Reminders = MemoReminders
  constructor(ctx: Context) { super(ctx, 'roveMemoUi') }
  create(info: MemoInfo, request: MemoRequest, upload: (file: File, signal?: AbortSignal) => Promise<FileAttachmentRef>) {
    const search = this.ctx.roveSearch, translate = () => this.ctx.locale.bind('rove') as Translate
    const notifications = new Set<Notification>()
    let live = true
    this.ctx.effect(() => () => { live = false; for (const notification of notifications) { notification.onclick = null; notification.close() } notifications.clear() })
    const memo = new MemoController(info, request, () => search.navigate({ kind: 'view', id: info.viewId }), items => {
      for (const item of items.slice(-3)) {
        if (!live) return
        const notification = new Notification(translate()('Memo reminder'), { body: item.text.slice(0, 240), tag: 'rove-memo-' + item.id })
        notifications.add(notification)
        notification.onclose = () => { notifications.delete(notification) }
        notification.onclick = () => { if (live) void memo.reveal(item.id).catch(() => {}); notification.close() }
      }
    }, upload)
    this.controllers.set(info.root, memo); this.changed()
    this.ctx.effect(() => () => { if (this.controllers.get(info.root) === memo) { this.controllers.delete(info.root); this.changed() } })
    const editor = this.ctx.get('roveEditor') as unknown as MemoEditorCapability
    const registerCapture = () => editor.registerEditorExtension({ workspaceId: info.workspaceId!, id: 'rove.memos', kind: 'action', label: translate()('Save to Memos'), surfaces: ['document', 'markdown'], run: async (source, signal) => {
      signal.throwIfAborted()
      await memo.capture(source.parts.map(part => part.text).join('\n\n'), { kind: 'editor', root: source.root, title: source.title, capturedAt: new Date().toISOString(), excerpt: source.parts.map(part => part.text).join('\n\n').slice(0, 20000), editorId: source.editorId, documentId: source.documentId, path: source.path }, false)
      return { kind: 'message', text: translate()('Saved to Memos.') }
    } })
    if (info.workspaceId) this.ctx.effect(() => {
      let off = registerCapture()
      const locale = this.ctx.locale.subscribe(() => { off(); off = registerCapture() })
      return () => { locale(); off() }
    })
    memo.openSource = async source => {
      if (source.root !== info.root) throw new Error(translate()('Open the original workspace to return to this source.'))
      if (source.kind === 'media') {
        const media = this.ctx.get('roveMediaUi') as unknown as { openReference(ref: { root: string; mediaId: string; title: string; start: number; end: number | null }): Promise<void> } | undefined
        if (!media || !source.mediaId || source.start === undefined) throw new Error(translate()('Enable Media player to open this moment.'))
        await media.openReference({ root: source.root, mediaId: source.mediaId, title: source.title, start: source.start, end: source.end ?? null }); return
      }
      if (source.kind === 'terminal') {
        const terminal = document.querySelector<HTMLElement>(`[data-terminal-id="${CSS.escape(source.terminalId ?? '')}"]`)
        const tab = terminal?.dataset.terminalTab
        if (!tab) throw new Error(translate()('The source is no longer open. Your captured copy is kept.'))
        await search.navigate({ kind: 'tab', id: tab }); return
      }
      const sourceDocument = editor.listDocuments(info.workspaceId ?? '').find(item => item.documentId === source.documentId)
      const editors = editor.listEditors(info.workspaceId ?? '')
      const candidate = editors.find(item => item.editorId === (sourceDocument?.editorId ?? source.editorId)) ?? editors.find(item => item.root === source.root)
      if (!candidate || !source.path && !sourceDocument) throw new Error(translate()('The source is no longer open. Your captured copy is kept.'))
      await editor.openDocument(candidate.editorId, sourceDocument?.path ?? source.path!)
      await search.navigate({ kind: 'view', id: candidate.viewId })
    }
    this.ctx.effect(() => { const style = document.createElement('style'); style.dataset.roveMemos = info.viewId; style.textContent = css; document.head.append(style); return () => style.remove() })
    memo.bindView = element => search.bindView({ id: info.viewId, workspaceRoot: info.root, element, label: () => translate()('Memos'), providerIds: [info.viewId] })
    this.ctx.on('rove/client-flush', () => memo.flush())
    this.ctx.on('rove/client-closing', () => { memo.cancel(); return memo.flush() })
    memo.ownSearch(search.register({ id: info.viewId, moduleId: 'package:@rove/memo', viewIds: [info.viewId], workspaceRoot: info.root, label: () => translate()('Memos'),
      search: snapshotSearch(async ({ query, signal }) => {
        await memo.refresh(); signal.throwIfAborted()
        if (memo.state.getSnapshot().error) throw new Error(memo.state.getSnapshot().error)
        return { items: memo.state.getSnapshot().snapshot.items.filter(item => !item.deletedAt && memoSearchText(item).toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item => ({
          id: item.id, title: memoTitle(item), excerpt: item.text.slice(Math.max(0, item.text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()) - 60), Math.max(0, item.text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()) - 60) + 240),
          location: item.date ?? translate()('Memos'), reveal: async signal => {
            signal.throwIfAborted(); await memo.refresh()
            if (!memo.state.getSnapshot().snapshot.items.some(current => current.id === item.id && !current.deletedAt)) throw new Error(translate()('This memo is no longer available.'))
            signal.throwIfAborted(); await memo.reveal(item.id)
          },
        })) }
      }),
    }))
    return memo
  }
}

export interface MemoEditorCapability {
  MemoRichText: ComponentType<MemoRichTextProps>
  MemoRichContent: ComponentType<{ text: string; format: 'plain' | 'markdown'; onChange?(text: string): void }>
  registerEditorExtension(input: { workspaceId: string; id: string; kind: 'action'; label: string; surfaces: ('document' | 'markdown')[]; run(context: { parts: { text: string }[]; root: string; title: string; editorId: string; documentId: string; path: string }, signal: AbortSignal): Promise<{ kind: 'message'; text: string }> }): () => void
  listDocuments(workspaceId: string): { editorId: string; documentId: string; path: string }[]
  listEditors(workspaceId: string): { editorId: string; root: string; viewId: string }[]
  openDocument(id: string, path: string): Promise<unknown>
}
