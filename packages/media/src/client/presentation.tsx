import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-cordis-client-runner/client'
import type {} from '@rove/runtime/search'
import { snapshotSearch } from '@rove/runtime/search'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentBlockProvider, DocumentBlockRenderProps } from '../../../editor/src/client/document-block-providers.js'
import type { MediaInfo, MediaReference, MediaRequest } from '../types.js'
import { mediaTime, referenceText, parseMediaReference } from '../types.js'
import { MediaController } from './controller.js'
import { MediaMini, MediaPreferences, MediaView } from './view.js'
import css from './media.css?inline'

declare module '@deepseek-ai/cordis' {
  interface Context { roveMediaUi: MediaPresentation }
  interface Events { 'rove/client-flush'(): void | Promise<void>; 'rove/client-closing'(): void | Promise<void> }
}
interface EditorCapability { registerDocumentBlock(provider: DocumentBlockProvider): () => void }
interface MemoCapability { capture(root: string, text: string, source: unknown): Promise<unknown>; available?(root: string): boolean; subscribe?(listener: () => void): () => void }
type NativeFiles = { files?: { pathFor?(file: File): string | undefined } }

function ReferenceBlock({ player, t, ...props }: DocumentBlockRenderProps & { player: MediaController; t: Translate }) {
  const [error, setError] = useState('')
  const state = useSyncExternalStore(player.state.subscribe, player.state.getSnapshot)
  const ref = parseMediaReference(props.block.props?.mediaReference)
  const valid = ref && ref.root === player.info.root && state.snapshot.library.items.some(item => item.id === ref.mediaId)
  return <div className="media-reference-block"><span>{ref ? referenceText(ref) : t('Capture the current media moment.')}{error && <small role="alert">{error}</small>}</span>
    {valid && <button onClick={() => void player.openReference(ref).catch(() => setError(t('Could not open this media moment. Try again.')))}>{t('Open media moment')}</button>}
    {props.editable && <button onClick={() => { const next = player.reference(); if (!next) { setError(t('Open an audio or video file first.')); return } if (!props.update({ props: { mediaReference: { ...next } }, text: referenceText(next) })) setError(t('The document changed. Try again.')) }}>{t(ref ? 'Replace with current moment' : 'Use current moment')}</button>}
    {ref && !valid && <small>{t('Open the original media workspace to use this reference.')}</small>}
  </div>
}
export const inject = ['locale', 'theme', 'roveSearch']
export function apply(ctx: Context) { ctx.plugin(MediaPresentation) }

export class MediaPresentation extends Service {
  static inject = ['locale', 'theme', 'roveSearch']
  private readonly players = new Map<string, MediaController>()
  constructor(ctx: Context) {
    super(ctx, 'roveMediaUi')
    ctx.inject(['cordisInspect'], scope => scope.effect(() => scope.cordisInspect.register({
      manifest: { id: 'RoveMedia', description: 'Live media players and reusable media/time references.', methods: [
        { name: 'contract', description: 'Read Client media composition methods.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
        { name: 'players', description: 'Inspect connected players without opening files or playing anything.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} },
      ] }, query: async method => {
        if (method === 'players') return this.list()
        if (method !== 'contract') throw new Error('Unknown media inspection method.')
        return { service: 'roveMediaUi', apiVersion: 1, methods: [
          'list(): {root,playerId,viewId,state}[]', 'get(root): MediaController | undefined', 'openReference({root,mediaId,title,start,end:number|null}): Promise<void>',
        ], controller: 'state is an original Client Snapshot Store: subscribe/getSnapshot. command(select|play|pause|seek|next|previous|loop|clearLoop|subtitle) returns a Promise. configure(patch) persists original preferences. reference() reads the current moment/segment. bookmark(name), openReference(ref), queue(ids), addFiles(File[]), addUrl(url) are explicit actions. All methods belong to this player/workspace and fail after disposal. Own consumers through Cordis effects; recheck the active controller before acting.' }
      },
    })))
  }
  list() { return [...this.players.values()].map(player => ({ root: player.info.root, playerId: player.id, viewId: player.info.viewId, state: player.state.getSnapshot().playback })) }
  get(root: string) { return this.players.get(root) }
  async openReference(ref: MediaReference) { const player = this.get(ref.root); if (!player) throw new Error('Enable Media player in the original workspace.'); await player.openReference(ref) }
  readonly View = MediaView
  readonly Mini = MediaMini
  readonly Preferences = MediaPreferences
  async create(info: MediaInfo, request: MediaRequest, upload: (file: File, signal: AbortSignal) => Promise<FileAttachmentRef>) {
    const search = this.ctx.roveSearch, translate = () => this.ctx.locale.bind('rove') as Translate
    const player = new MediaController(info, request, {
      navigate: () => search.navigate({ kind: 'view', id: info.viewId }),
      pathFor: file => (window as unknown as { rove?: NativeFiles }).rove?.files?.pathFor?.(file), upload,
    })
    this.players.set(info.root, player)
    player.disposers.push(() => { if (this.players.get(info.root) === player) this.players.delete(info.root) })
    const style = document.createElement('style'); style.dataset.roveMedia = info.viewId; style.textContent = css; document.head.append(style); player.disposers.push(() => style.remove())
    player.disposers.push(this.ctx.on('rove/client-flush', () => player.flush()), this.ctx.on('rove/client-closing', () => player.dispose()))
    player.bindView = element => search.bindView({ id: info.viewId, workspaceRoot: info.root, element, label: () => translate()('Media player'), providerIds: [info.viewId] })
    player.disposers.push(search.register({ id: info.viewId, moduleId: 'package:@rove/media', viewIds: [info.viewId], workspaceRoot: info.root, label: () => translate()('Media player'),
      search: snapshotSearch(({ query }) => {
        const match = (text: string) => text.toLocaleLowerCase().includes(query.toLocaleLowerCase())
        const items = player.state.getSnapshot().snapshot.library.items.flatMap(item => {
          const reference = (start: number, end: number | null = null): MediaReference => ({ root: info.root, mediaId: item.id, title: item.name, start, end })
          const result = match(item.name) ? [{ id: item.id, title: item.name, excerpt: `${mediaTime(item.position)} / ${mediaTime(item.duration ?? 0)}`, location: translate()('Media player'), reveal: () => player.openReference(reference(item.position)) }] : []
          for (const bookmark of item.bookmarks) if (match(bookmark.name)) result.push({ id: item.id + '/' + bookmark.id, title: bookmark.name, excerpt: item.name, location: mediaTime(bookmark.start), reveal: () => player.openReference(reference(bookmark.start, bookmark.end)) })
          for (const track of item.subtitles) for (const [index, cue] of track.cues.entries()) if (query.trim() && match(cue.text) && result.length < 200) result.push({ id: item.id + '/' + track.id + '/' + index, title: cue.text.slice(0, 120), excerpt: item.name, location: mediaTime(cue.start), reveal: async () => { await player.openReference(reference(cue.start)); await player.command({ type: 'subtitle', id: track.id }) } })
          return result
        })
        return { items }
      }),
    }))
    const attachMemo = (scope: Context) => {
      const memos = scope.get('roveMemoUi') as unknown as MemoCapability
      const refresh = () => {
        player.integrations.capture = !memos.available || memos.available(info.root) ? async (ref, text) => {
          await memos.capture(info.root, text || referenceText(ref), { kind: 'media', root: ref.root, title: ref.title, capturedAt: new Date().toISOString(), excerpt: referenceText(ref), mediaId: ref.mediaId, start: ref.start, end: ref.end })
        } : undefined
        player.integrationsChanged()
      }
      refresh(); const off = memos.subscribe?.(refresh)
      scope.effect(() => () => { off?.(); player.integrations.capture = undefined })
    }
    const memoFork = this.ctx.inject(['roveMemoUi'], attachMemo)
    player.disposers.push(() => { void memoFork.dispose() })
    if (info.workspaceId) {
      const editorFork = this.ctx.inject(['roveEditor'], scope => {
        const editor = scope.get('roveEditor') as unknown as EditorCapability
        const register = () => editor.registerDocumentBlock({ workspaceId: info.workspaceId!, type: 'rove.media-reference', label: translate()('Media moment'), description: translate()('A playable reference to an audio or video moment.'),
          create: () => { const ref = player.reference(); return ref ? { props: { mediaReference: { ...ref } }, text: referenceText(ref) } : { text: translate()('Capture the current media moment.') } },
          render: props => <ReferenceBlock {...props} player={player} t={translate()} />,
        })
        let off = register()
        const locale = scope.locale.subscribe(() => { off(); off = register() })
        scope.effect(() => () => { locale(); off() })
      })
      player.disposers.push(() => { void editorFork.dispose() })
    }
    const click = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="rove-media:"]')
      if (!link) return
      try {
        const url = new URL(link.href), ref = { root: url.searchParams.get('root') ?? '', mediaId: url.searchParams.get('id') ?? '', title: link.textContent ?? '', start: Number(url.searchParams.get('start')), end: url.searchParams.has('end') ? Number(url.searchParams.get('end')) : null }
        if (ref.root !== info.root) return
        event.preventDefault(); event.stopPropagation()
        if (!parseMediaReference(ref)) throw new Error('Invalid media reference.')
        void player.openReference(ref).catch(error => player.fail(error))
      } catch (error) { player.fail(error) }
    }
    document.addEventListener('click', click, true); player.disposers.push(() => document.removeEventListener('click', click, true))
    try { await player.start(); return player } catch (error) { await player.dispose(); throw error }
  }
}
