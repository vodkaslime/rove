import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import type { Memo, MemoFields, MemoInfo, MemoRequest, MemoSnapshot, MemoAttachment, MemoSource } from '../types.js'
import { hasContent, memoFields, newFields } from '../types.js'
import { discardLegacyMemoWriting } from './legacy-writing.js'

export interface MemoForm { id: string; revision: number; fields: MemoFields }
export interface UploadState { id: string; name: string; url?: string; status: 'selected' | 'uploading' | 'failed'; error?: string }
export interface ViewState {
  snapshot: MemoSnapshot; busy: string[]; failures: Record<string, { code: string; message: string }>;
  selected?: string; reveal?: { id: string }; form?: MemoForm; error?: string;
  uploads: UploadState[]; notice?: 'archived' | 'deleted' | 'restored' | 'imported' | 'copied';
  undo?: { id: string; revision: number; method: string }; importing?: boolean; exporting?: boolean;
}
type SelectedFile = { file: File; asset?: MemoAttachment; abort: AbortController }

/** One explicit editing transaction. Unsubmitted fields and files exist only in memory. */
export class MemoController {
  bindView?: (element: HTMLElement) => () => void
  openSource?: (source: MemoSource) => Promise<void>
  readonly state
  private stopped = false
  private retry?: ReturnType<typeof setTimeout>
  private retryDone?: () => void
  private submission?: Promise<void>
  private readonly files = new Map<string, SelectedFile>()
  private readonly resources = new Map<string, { url: Promise<string>; count: number }>()
  private disposeSearch?: () => void
  constructor(readonly info: MemoInfo, readonly request: MemoRequest, readonly navigate: () => Promise<void>, readonly notify: (items: Memo[]) => void,
    readonly upload: (file: File, signal?: AbortSignal) => Promise<FileAttachmentRef>) {
    this.state = createSnapshotStore<ViewState>({ snapshot: info.snapshot, busy: [], failures: {}, uploads: [] })
    void discardLegacyMemoWriting(info.root).catch(error => this.fail('legacy', error))
    void this.deliverReminders(); void this.watch()
  }
  ownSearch(dispose: () => void) { this.disposeSearch = dispose }
  private patchState(patch: Partial<ViewState>) { this.state.set({ ...this.state.getSnapshot(), ...patch }) }
  openComposer() {
    if (this.submission || this.stopped) return
    this.cancel()
    this.patchState({ form: { id: crypto.randomUUID(), revision: 0, fields: newFields(this.info.timeZone) } })
  }
  edit(memo: Memo) {
    if (this.submission || this.stopped) return
    this.cancel()
    this.patchState({ form: { id: memo.id, revision: memo.revision, fields: memoFields(memo) } })
  }
  patch(patch: Partial<MemoFields>) {
    const form = this.state.getSnapshot().form
    if (!form || this.submission || this.stopped) return
    this.patchState({ form: { ...form, fields: { ...form.fields, ...patch } } })
    // Conflicts must be explicitly resolved, never cleared by typing.
    if (!['conflict', 'deleted', 'missing'].includes(this.state.getSnapshot().failures[form.id]?.code ?? '')) this.clearFailure(form.id)
  }
  cancel() {
    if (this.submission) return
    this.clearForm()
  }
  private clearForm() {
    const form = this.state.getSnapshot().form
    for (const file of this.files.values()) file.abort.abort()
    this.files.clear()
    for (const item of this.state.getSnapshot().uploads) if (item.url) URL.revokeObjectURL(item.url)
    if (form) this.clearFailure(form.id)
    this.patchState({ form: undefined, uploads: [] })
  }
  private publish(memo: Memo) {
    const state = this.state.getSnapshot(), known = state.snapshot.items.find(item => item.id === memo.id)
    if (known && known.revision > memo.revision) return
    this.patchState({ snapshot: { ...state.snapshot, items: [...state.snapshot.items.filter(item => item.id !== memo.id), memo] } })
  }
  private acceptSnapshot(snapshot: MemoSnapshot) {
    const before = this.state.getSnapshot().snapshot
    if (before.generation === snapshot.generation) {
      if (snapshot.revision < before.revision) return
      // A mutation reply can arrive before an older watch reply. Do not roll it back.
      const known = new Map(before.items.map(item => [item.id, item]))
      snapshot = { ...snapshot, items: snapshot.items.map(item => { const old = known.get(item.id); known.delete(item.id); return old && old.revision > item.revision ? old : item }) }
      snapshot.items.push(...known.values())
    }
    this.patchState({ snapshot, error: undefined })
  }
  private clearFailure(id: string) { const failures = { ...this.state.getSnapshot().failures }; delete failures[id]; this.patchState({ failures }) }
  private busy(id: string, active: boolean) { const before = this.state.getSnapshot().busy; this.patchState({ busy: active ? [...new Set([...before, id])] : before.filter(item => item !== id) }) }
  fail(id: string, error: unknown) {
    const failure = error as { code?: string; message?: string }
    this.patchState({ failures: { ...this.state.getSnapshot().failures, [id]: { code: failure.code ?? 'storage', message: failure.message ?? String(error) } } })
  }
  /** The only UI form commit path. Uploads start after this explicit action. */
  async submit(): Promise<void> {
    if (this.submission) return this.submission
    const form = this.state.getSnapshot().form
    if (!form || this.stopped) return
    if (['conflict', 'deleted', 'missing'].includes(this.state.getSnapshot().failures[form.id]?.code ?? '')) return
    if (!hasContent(form.fields) && !this.files.size) { this.fail(form.id, { code: 'empty', message: 'Write something to remember.' }); return }
    this.busy(form.id, true); this.clearFailure(form.id)
    this.submission = (async () => {
      try {
        const attachments = [...form.fields.attachments]
        for (const [id, owned] of this.files) {
          this.uploadStatus(id, 'uploading')
          try {
            owned.abort.signal.throwIfAborted()
            owned.asset ??= { file: await this.upload(owned.file, owned.abort.signal), mediaType: owned.file.type || 'application/octet-stream' }
            owned.abort.signal.throwIfAborted()
            if (!attachments.some(item => item.file.attachmentId === owned.asset!.file.attachmentId && item.file.name === owned.asset!.file.name)) attachments.push(owned.asset)
            this.uploadStatus(id, 'selected')
          } catch (error) { this.uploadStatus(id, 'failed', String(error)); throw error }
        }
        if (this.stopped) return
        const result = await this.request<Memo>(form.revision ? 'update' : 'create', {
          id: form.id, ...(form.revision ? { revision: form.revision } : {}), fields: { ...form.fields, attachments },
        })
        if (!this.stopped) { this.publish(result); this.clearForm() }
      } catch (error) { if (!this.stopped) this.fail(form.id, error) }
      finally { this.busy(form.id, false) }
    })()
    try { await this.submission } finally { this.submission = undefined }
  }
  useLatest() { this.cancel(); void this.refresh() }
  async keepCopy() {
    const form = this.state.getSnapshot().form
    if (!form || this.submission) return
    this.clearFailure(form.id)
    this.patchState({ form: { ...form, id: crypto.randomUUID(), revision: 0 } })
    await this.submit()
    if (!this.state.getSnapshot().form) this.patchState({ notice: 'copied' })
  }
  async act(method: 'delete' | 'restore' | 'dismiss' | 'archive' | 'unarchive' | 'snooze' | 'patch', memo: Memo, args: Record<string, unknown> = {}) {
    if (this.state.getSnapshot().busy.includes(memo.id)) return
    const latest = this.state.getSnapshot().snapshot.items.find(item => item.id === memo.id) ?? memo
    this.busy(memo.id, true); this.clearFailure(memo.id)
    try {
      const result = await this.request<Memo>(method, { id: memo.id, revision: latest.revision, ...args }); this.publish(result)
      if (method === 'delete' || method === 'archive' || method === 'restore') this.patchState({ notice: method === 'delete' ? 'deleted' : method === 'archive' ? 'archived' : 'restored', undo: method === 'restore' ? undefined : { id: result.id, revision: result.revision, method: method === 'delete' ? 'restore' : 'unarchive' } })
    } catch (error) { this.fail(memo.id, error) } finally { this.busy(memo.id, false) }
  }
  async undo() {
    const undo = this.state.getSnapshot().undo
    if (!undo) return
    try { this.publish(await this.request<Memo>(undo.method, { id: undo.id, revision: undo.revision })); this.patchState({ undo: undefined, notice: undefined }) }
    catch (error) { this.fail(undo.id, error) }
  }
  dismissNotice() { this.patchState({ notice: undefined, undo: undefined }) }
  async capture(text: string, source: MemoSource, reveal = true) {
    if (this.stopped) throw new Error('Enable Memos before capturing content.')
    const memo = await this.request<Memo>('create', { id: crypto.randomUUID(), fields: { ...newFields(this.info.timeZone), text, source, format: 'plain' } })
    this.publish(memo); if (reveal) await this.reveal(memo.id); return memo
  }
  async refresh() {
    try { const snapshot = await this.request<MemoSnapshot>('snapshot'); if (!this.stopped) this.acceptSnapshot(snapshot) }
    catch (error) { if (!this.stopped) this.patchState({ error: String(error) }) }
  }
  async reveal(id: string) { await this.navigate(); this.patchState({ selected: id, reveal: { id } }) }
  private async deliverReminders() {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || this.stopped) return
    try { const due = await this.request<Memo[]>('reminders'); if (!this.stopped) this.notify(due) } catch { /* Persistent in-app reminders remain authoritative. */ }
  }
  private async watch() {
    while (!this.stopped) {
      try {
        const before = this.state.getSnapshot().snapshot
        const snapshot = await this.request<MemoSnapshot>('watch', { generation: before.generation, revision: before.revision })
        if (this.stopped) return
        this.acceptSnapshot(snapshot); await this.deliverReminders()
      } catch (error) {
        if (this.stopped) return
        this.patchState({ error: String(error) })
        await new Promise<void>(resolve => { this.retryDone = resolve; this.retry = setTimeout(resolve, 2000) })
      }
    }
  }
  attach(files: File[]) {
    const form = this.state.getSnapshot().form
    if (!form || this.submission || this.stopped) return
    for (const file of files) {
      if (file.size > 32 * 1024 * 1024) { this.fail(form.id, new Error('Memo attachments are limited to 32 MiB.')); continue }
      if (form.fields.attachments.length + this.files.size >= 20) { this.fail(form.id, new Error('A memo can hold up to 20 attachments.')); break }
      const id = crypto.randomUUID()
      this.files.set(id, { file, abort: new AbortController() })
      this.patchState({ uploads: [...this.state.getSnapshot().uploads, { id, name: file.name, status: 'selected', url: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined }] })
    }
  }
  private uploadStatus(id: string, status: UploadState['status'], error?: string) {
    this.patchState({ uploads: this.state.getSnapshot().uploads.map(item => item.id === id ? { ...item, status, error } : item) })
  }
  removeUpload(id: string) {
    if (this.submission) return
    this.files.get(id)?.abort.abort(); this.files.delete(id)
    const item = this.state.getSnapshot().uploads.find(item => item.id === id)
    if (item?.url) URL.revokeObjectURL(item.url)
    this.patchState({ uploads: this.state.getSnapshot().uploads.filter(item => item.id !== id) })
  }
  resource(attachment: MemoAttachment) {
    const key = attachment.file.attachmentId + '/' + attachment.file.name
    let entry = this.resources.get(key)
    if (!entry) {
      const url = this.request<{ data: string }>('attachment', attachment).then(result => URL.createObjectURL(new Blob([Uint8Array.from(atob(result.data), char => char.charCodeAt(0))], { type: attachment.mediaType })))
      entry = { url, count: 0 }; this.resources.set(key, entry)
    }
    entry.count++
    return { url: entry.url, release: () => { if (--entry!.count === 0) { this.resources.delete(key); void entry!.url.then(URL.revokeObjectURL, () => {}) } } }
  }
  async export(ids?: string[]) {
    this.patchState({ exporting: true }); this.clearFailure('transfer')
    try { const file = await this.request<FileAttachmentRef>('export', ids ? { ids } : {}); await this.download({ file, mediaType: 'application/zip' }) }
    catch (error) { this.fail('transfer', error) } finally { this.patchState({ exporting: false }) }
  }
  async download(asset: MemoAttachment) {
    const resource = this.resource(asset)
    try { const url = await resource.url, link = document.createElement('a'); link.href = url; link.download = asset.file.name; link.click() }
    finally { setTimeout(resource.release, 1000) }
  }
  async import(file: File) {
    this.patchState({ importing: true }); this.clearFailure('transfer')
    try { const ref = await this.upload(file); await this.request('import', { file: ref, mediaType: 'application/zip' }); await this.refresh(); this.patchState({ notice: 'imported', undo: undefined }) }
    catch (error) { this.fail('transfer', error) } finally { this.patchState({ importing: false }) }
  }
  // App shutdown can wait for an explicit submission, but never initiates one.
  async flush() { await this.submission }
  async dispose() {
    this.stopped = true; clearTimeout(this.retry); this.retryDone?.(); this.disposeSearch?.()
    this.clearForm()
    await this.submission
    for (const entry of this.resources.values()) void entry.url.then(URL.revokeObjectURL, () => {})
    this.resources.clear()
  }
}
