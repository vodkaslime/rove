import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { documentAccessDenied, documentResourceDenied } from '../shared/document-access.js'
import type { LiveBlockRequest } from '../shared/live-blocks.js'
import type { LiveTextIdentity, LiveTextRequest } from '../shared/live-text.js'
import { documentText, type NoteAsset, type NoteSummary } from '../shared/document.js'
import { markdownSummary } from '../shared/markdown-library.js'
import { EditorService } from './service.js'
import { DocumentEditors } from './document-editors.js'
import type { EditorInfo, Request } from './controller.js'
import { DocumentCollaborationTransport } from './document-collaboration-transport.js'
import { acquireRecipientOwnership, type RecipientOwnership } from './recipient-ownership.js'
import { RecipientOfflineTransport, recipientPrivateConnection, seedRecipientPrivateCopy } from './recipient-offline-editor.js'
import type { RecipientSavedCopy } from './recipient-saved-copy.js'
import { documentAssetUrls } from '../shared/document-portability.js'
import { documentAsset, documentAssetFolder } from '../shared/media.js'
import { markdownResources } from '../shared/markdown-resources.js'

export const recipientWorkspaceAction = "This action requires the document owner's workspace."
export const recipientRetainedDraft = 'Review the retained draft before reconnecting.'
export const recipientUnstoredDraft = 'Draft recovery is unavailable. Save your file before closing or disabling this module.'

/** A capability adapter for the original editor service, not a workspace RPC
 * proxy. No incoming method name or authored path selects a network route. */
export class DocumentRecipient {
  readonly service = new EditorService(notes => { DocumentEditors.for(notes) })
  readonly editor: ReturnType<EditorService['create']>
  readonly info: EditorInfo
  readonly kind: 'native' | 'markdown'
  private accessRole: 'read' | 'write'
  private stopping?: Promise<void>
  private closed = false
  private constructor(public transport: DocumentCollaborationTransport | RecipientOfflineTransport, private readonly ownership: RecipientOwnership, private localFiles?: RecipientOfflineTransport) {
    const opened = transport.opened
    this.kind = opened.kind; this.accessRole = 'grant' in opened ? opened.grant.role : 'write'
    // A root-level Markdown file has no library folder; the single-document
    // bridge still opens its exact authorized path and never lists this default.
    const folder = documentAssetFolder(opened.record.path)
    this.info = { workspaceId: transport.recoveryIdentity, identity: 'recipient', root: '', name: 'Shared document', maxBytes: 1048576,
      fileSync: false, librarySync: false, documentOnly: true, privateDraft: transport instanceof RecipientOfflineTransport, settings: { revision: 0, writable: false, value: {
        libraryFolders: [folder], fontFamily: 'monospace', fontSize: 14, lineWrapping: true, lineNumbers: false, tabSize: 2,
        documentFontFamily: 'system-ui, sans-serif', documentFontSize: 16, documentLineHeight: 1.65, documentWidth: 850, autoSave: false,
      } } }
    this.editor = this.service.create(this.info, this.request, file => this.upload(file))
  }
  static async open(transport: DocumentCollaborationTransport | RecipientOfflineTransport, signal?: AbortSignal, seed?: RecipientSavedCopy) {
    let ownership: RecipientOwnership | undefined
    let localFiles: RecipientOfflineTransport | undefined
    try {
      ownership = await acquireRecipientOwnership(transport.recoveryIdentity, signal)
      signal?.throwIfAborted()
      if (seed) seedRecipientPrivateCopy(seed, location.origin)
      if (transport instanceof RecipientOfflineTransport) localFiles = transport
      else try { localFiles = await RecipientOfflineTransport.load(transport.recoveryIdentity, transport.opened) } catch { /* Online writing does not require optional browser binary storage. */ }
      if (seed && localFiles) await localFiles.retain()
      signal?.throwIfAborted()
      return new DocumentRecipient(transport, ownership, localFiles)
    } catch (error) { await localFiles?.dispose(); await ownership?.release(); await transport.dispose(); throw error }
  }
  get role() { return this.accessRole }
  get privateDraft() { return this.info.privateDraft === true }
  private network() { if (this.transport instanceof RecipientOfflineTransport) throw new Error(recipientPrivateConnection); return this.transport }
  static async openPrivate(copy: RecipientSavedCopy, signal?: AbortSignal) {
    const local = await RecipientOfflineTransport.load(copy.id, copy.document, copy)
    return this.open(local, signal, copy)
  }
  async publishPrivateMedia() {
    const transport = this.network(), source = this.editor.recoveryDraft(), native = this.editor.documents.getSnapshot().current
    // Optional binary storage must become available before a reviewed private
    // result can be published. A failed load is not evidence of zero files.
    this.localFiles ??= await RecipientOfflineTransport.load(transport.recoveryIdentity, transport.opened)
    const paths = new Set(this.kind === 'native' && native ? documentAssetUrls(native.document).map(url => documentAsset(url)!.path) : markdownResources(source.path, source.text).map(row => row.path))
    for (const { resource, blob } of this.localFiles.unpublished(paths)) {
      const { asset } = await transport.upload(new File([blob], resource.name, { type: resource.mediaType }))
      if (asset.path !== resource.path || asset.bytes !== blob.size) throw new Error(documentResourceDenied)
    }
    const base = native && this.editor.documents.document(native.document.id)?.base
    const before = new Set(this.kind === 'native' ? base ? documentAssetUrls(base.document).map(url => documentAsset(url)!.path) : [] : markdownResources(source.path, source.base).map(row => row.path))
    const available = new Set((await transport.resources()).map(row => row.path))
    if ([...paths].some(path => !before.has(path) && !available.has(path))) throw new Error(documentResourceDenied)
  }
  private path(path: unknown) { if (path !== this.transport.opened.record.path) throw new Error(documentAccessDenied) }
  private summary(): NoteSummary {
    const opened = this.transport.opened
    if (opened.kind === 'markdown') return markdownSummary(opened.record.path, opened.record.text)
    const { document, path } = opened.record
    return { id: document.id, path, title: document.title, updatedAt: document.updatedAt, tags: document.tags, excerpt: documentText(document.blocks).slice(0, 240) }
  }
  private async asset(ref: FileAttachmentRef): Promise<NoteAsset> {
    if (!ref || typeof ref.attachmentId !== 'string' || !/^[a-f0-9]{64}$/.test(ref.attachmentId)
      || typeof ref.name !== 'string' || !ref.name || /[\\/]/.test(ref.name) || !Number.isSafeInteger(ref.bytes)) throw new Error(documentResourceDenied)
    // The original publisher's managed path contains the verified content hash.
    // A recovered receipt can only resolve to an already authorized exact file;
    // claiming a storage ID never imports or grants a new workspace resource.
    const suffix = '/assets/' + ref.attachmentId + '/' + ref.name
    const resource = (await this.transport.resources()).find(row => row.path.endsWith(suffix) && row.bytes === ref.bytes && row.name === ref.name)
    if (!resource) throw new Error(documentResourceDenied)
    return { path: resource.path, name: resource.name, mediaType: resource.mediaType, bytes: resource.bytes }
  }
  private async upload(file: File): Promise<FileAttachmentRef> {
    const { asset } = await this.transport.upload(file), match = /\/assets\/([a-f0-9]{64})\/[^/]+$/.exec(asset.path)
    if (!match) throw new Error(documentResourceDenied)
    return { attachmentId: match[1] as FileAttachmentRef['attachmentId'], name: asset.name, bytes: asset.bytes }
  }
  readonly request: Request = async <T>(method: string, args: Record<string, unknown> = {}) => {
    if (this.closed) throw new Error('The editor has stopped.')
    let value: unknown
    switch (method) {
      case 'settings': value = this.info.settings; break
      case 'notes.list': {
        await this.transport.refresh()
        const summary = this.summary(), native = this.transport.opened.kind === 'native'
        value = { notes: native ? [summary] : [], markdown: native ? [] : [summary], errors: [], libraryFolders: this.info.settings.value.libraryFolders, folders: this.info.settings.value.libraryFolders }; break
      }
      case 'notes.open': {
        this.path(args.path); const opened = await this.transport.refresh()
        if (opened.kind !== 'native') throw new Error(documentAccessDenied)
        value = opened.record; break
      }
      case 'open': {
        this.path(args.path); const opened = await this.transport.refresh()
        if (opened.kind !== 'markdown' || args.create) throw new Error(documentAccessDenied)
        value = opened.record; break
      }
      case 'notes.resolveLink': {
        const opened = this.transport.opened
        if (opened.kind !== 'native' || args.id !== opened.record.document.id) throw new Error(documentAccessDenied)
        value = (await this.transport.refresh()).record; break
      }
      case 'notes.search': case 'library.search': {
        // The recipient library is exactly this authorized document. Link
        // completion cannot enumerate or infer any other workspace note.
        const summary = this.summary(), query = typeof args.text === 'string' ? args.text.trim().toLowerCase() : ''
        const notes = !query || [summary.path, summary.title].some(value => value.toLowerCase().includes(query)) ? [summary] : []
        value = { notes, total: notes.length, errors: [] }; break
      }
      case 'notes.importAsset': value = await this.asset(args.ref as FileAttachmentRef); break
      case 'notes.asset': case 'files.resource': {
        try { return await this.transport.resourceRequest<T>(method, args) }
        catch (error) {
          const native = this.editor.documents.getSnapshot(), source = this.editor.getSnapshot()
          if (!(native.anyDirty || source.anyDirty) || !this.localFiles?.has(String(args.path))) throw error
          return this.localFiles.resourceRequest<T>(method, args)
        }
      }
      case 'liveBlocks.join': this.path(args.path); value = await this.network().joinBlocks(args.fileVersion as string, args.role as 'read' | 'write'); break
      case 'liveBlocks.exchange': value = await this.network().exchangeBlocks(args as unknown as LiveBlockRequest); break
      case 'liveBlocks.leave': value = await this.network().leaveBlocks(args as unknown as LiveTextIdentity); break
      case 'liveText.join': this.path(args.path); value = await this.network().joinText(args.fileVersion as string, args.role as 'read' | 'write'); break
      case 'liveText.exchange': value = await this.network().exchangeText(args as unknown as LiveTextRequest); break
      case 'liveText.leave': value = await this.network().leaveText(args as unknown as LiveTextIdentity); break
      case 'save': case 'notes.save': throw new Error(recipientRetainedDraft)
      default: throw new Error(recipientWorkspaceAction)
    }
    return value as T
  }
  async initialize() {
    await this.editor.documents.initialize()
    const opened = this.transport.opened
    if (opened.kind === 'markdown') {
      // Original recovered source wins over a fresh open. A pending draft is
      // retained for review; joining must never flush it through another owner.
      const current = this.editor.getSnapshot()
      if (current.path !== opened.record.path) await this.editor.open(opened.record.path)
      this.editor.documents.selectSurface('source')
      if (this.privateDraft) this.editor.setReading(false)
    }
  }
  async prepareRecovery() {
    const previous = this.network(), opened = previous.opened
    if (opened.grant.role !== 'write') throw new Error(documentAccessDenied)
    if (opened.kind === 'native') await this.editor.documents.leaveLiveBlocks(opened.record.document.id)
    else await this.editor.leaveLiveText()
    const next = await previous.reconnect()
    if (this.stopping) { await next.dispose(); throw new Error('The editor has stopped.') }
    this.transport = next
    this.accessRole = next.opened.grant.role
    await previous.dispose()
    if (opened.kind === 'markdown') await this.editor.reviewLiveRecovery()
  }
  dispose() {
    return this.stopping ??= (async () => {
      // Original owners flush confirmed writes or persist unacknowledged
      // drafts before the carrier loses its credentials and resource scope.
      try { await this.service.dispose() }
      finally {
        this.closed = true
        try { await this.transport.dispose(); await this.localFiles?.dispose() } finally { await this.ownership.release() }
      }
    })()
  }
  async close() {
    await this.service.flush()
    if (this.service.hasUnstoredDrafts()) throw new Error(recipientUnstoredDraft)
    await this.dispose()
  }
}
