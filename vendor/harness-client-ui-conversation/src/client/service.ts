/**
 * Scope-addressed conversation send, cancel, and history orchestration.
 *
 * Scope addressing rides the cordis Service tracker: property access through
 * `ctx.conversation` rebinds `this.ctx` to the caller's context, so methods
 * read the session tag with `scopeOf`. Mutable state must remain reachable
 * through one property read; assignment through the tracker proxy and `#`
 * private fields bypass that rebinding.
 */
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
// Type-only imports: a plugin-to-plugin value import is a bundle purity
// error, so scope resolution goes through the sessions service (scopeOf
// method) instead of the standalone helper.
import type {
  ISessions, PendingSubmissionRetirement, SessionFace,
} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-file-upload/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  ComposerAttachment, ComposerFileAttachment, ComposerImageAttachment, DraftFileUpload,
} from './contract/slots.ts'
import type { QueueAction, QueueItemId } from './contract/queue.ts'
import type { ComposerBlocks } from './contract/composer-blocks.ts'
import type {
  DraftAttachmentId, DraftAttachmentSerializationResult, SessionInputResolver, SubmitAttachment, SubmitOutcome,
} from './contract/input.ts'
import type { InputSubmitMode } from './contract/composer-submission.ts'

/**
 * The outward conversation face (`ctx.conversation`): the scope-addressed
 * verbs and the input registry other plugins may reach — and exactly what a
 * test fake must supply.
 */
export interface IConversation {
  /** Saved browser drafts; original upload admission and receipt ownership are unchanged. */
  readonly draftStatus: SnapshotStore<Record<string, { saving: boolean; restoring: boolean; error?: string }>>
  restoreDrafts(sessionId: SessionId): Promise<void>
  retryDrafts(sessionId: SessionId): Promise<void>
  discardDamagedDrafts(sessionId: SessionId): Promise<void>
  saveNativeDraft(sessionId: SessionId, id: DraftAttachmentId, data: unknown): void
  releaseSavedDraft(id: DraftAttachmentId): void
  markDraftSubmission(ids: readonly DraftAttachmentId[], requestId: string, text: string): Promise<void>

  /** The per-session input machine registry (SessionInputResolver face). */
  readonly input: SessionInputResolver
  /**
   * The per-session composer-block registry: how a plugin the composer
   * cannot import makes a session's input inert with its own reason.
   */
  readonly blocks: ComposerBlocks
  /**
   * Send a prompt into the caller scope's session (queued turn).
   * @param text - prompt text, sent verbatim as one text block.
   * @returns completion; business failures reject (and land in promptError).
   */
  send(text: string): Promise<void>
  /**
   * Apply one edit, remove, or Steer operation to a pending queue occurrence.
   * @param itemId - agent-owned inbox occurrence identity.
   * @param action - requested queue operation.
   * @returns completion; converged QueueDock races resolve, while other failures reject.
   */
  updateQueue(itemId: QueueItemId, action: QueueAction): Promise<void>
  /**
   * Cancel the scoped session's in-flight turn while preserving its pending Queue.
   * @returns completion; failures reject as in send.
   */
  cancel(): Promise<void>
  /**
   * Pull one older history page for the scoped session.
   * @returns completion of the page pull.
   */
  loadOlder(): Promise<void>
}

/** Create one browser-only image draft descriptor; only its id enters input state. */
function browserDraftAttachment(file: File): ComposerImageAttachment {
  return {
    kind: 'image',
    id: randomUUID() as DraftAttachmentId,
    previewUrl: URL.createObjectURL(file),
    file,
  }
}

/**
 * Fill the draft's intrinsic dimensions once the browser parses the image
 * header (a metadata read off the preview URL, not a full decode). Failures
 * and non-browser runtimes leave them absent — consumers size those images
 * from CSS constraints instead. The descriptors stay registry-owned; submit
 * reads the dimensions into an immutable echo snapshot, so this late write
 * does not require a store notification.
 */
function probeDimensions(attachment: ComposerImageAttachment): void {
  if (typeof Image !== 'function') return
  const probe = new Image()
  probe.onload = () => {
    attachment.width = probe.naturalWidth
    attachment.height = probe.naturalHeight
  }
  probe.src = attachment.previewUrl
}

/** Give the echo one paint opportunity without letting a throttled frame clock block admission. */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        setTimeout(resolve, 0)
        return
      }
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        clearTimeout(fallback)
        setTimeout(resolve, 0)
      }
      const fallback = setTimeout(finish, 100)
      requestAnimationFrame(finish)
    } else {
      setTimeout(resolve, 0)
    }
  })
}

/** Native canonical base64 of one browser image (FileReader data-URL encode; no main-thread byte loop). */
function base64ImageOf(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = reader.result as string
      resolve(url.slice(url.indexOf(',') + 1))
    }
    reader.onerror = () => {
      reject(reader.error ?? new Error('conversation: image read failed'))
    }
    reader.readAsDataURL(file)
  })
}

/** Unsupported browser-declared image type, localized by the UI boundary. */
export class UnsupportedImageMediaTypeError extends Error {
  /** Browser-declared MIME value, possibly empty. */
  readonly mediaType: string

  /** @param mediaType - Browser-declared MIME value, possibly empty. */
  constructor(mediaType: string) {
    super(`unsupported image media type: ${mediaType || '(empty)'}`)
    this.name = 'UnsupportedImageMediaTypeError'
    this.mediaType = mediaType
  }
}

/** Scope-addressed conversation service (root singleton, provided as `conversation`). */
export class ConversationController extends Service implements IConversation {

  readonly draftStatus = createSnapshotStore<Record<string, { saving: boolean; restoring: boolean; error?: string }>>({})
  private readonly savedDrafts = new ConversationDraftStorage()
  private readonly draftRecords = new Map<string, StoredConversationDraft>()
  private readonly draftWrites = new Map<string, { sessionId: string; run: () => Promise<void>; pending: boolean; error?: string }>()
  private readonly draftRestores = new Map<string, Promise<void>>()
  private readonly draftRestoreErrors = new Map<string, string>()
  private readonly restoredDraftSessions = new Set<string>()
  private readonly draftLifetime = new AbortController()
  private draftOrder = 0

  private rememberDraft(sessionId: SessionId, attachment: ComposerAttachment): void {
    if (!this.savedDrafts.available) return
    const previous = this.draftRecords.get(attachment.id)
    this.draftOrder = Math.max(Date.now(), this.draftOrder + 1)
    const record: StoredConversationDraft = {
      version: 1, id: attachment.id, sessionId, order: previous?.order ?? this.draftOrder,
      value: { kind: 'file', file: attachment.file },
    }
    this.draftRecords.set(record.id, record)
    this.writeDraft(record.id, sessionId, () => this.savedDrafts.put(record))
  }

  saveNativeDraft(sessionId: SessionId, id: DraftAttachmentId, data: unknown): void {
    if (!this.savedDrafts.available) return
    this.draftOrder = Math.max(Date.now(), this.draftOrder + 1)
    const record: StoredConversationDraft = { version: 1, id, sessionId, order: this.draftOrder,
      value: { kind: 'native', data: structuredClone(data) } }
    this.draftRecords.set(id, record)
    this.writeDraft(id, sessionId, () => this.savedDrafts.put(record))
  }

  releaseSavedDraft(id: DraftAttachmentId): void {
    const record = this.draftRecords.get(id)
    if (!record) return
    this.draftRecords.delete(id)
    this.writeDraft(id, record.sessionId, () => this.savedDrafts.remove([id]))
  }

  async markDraftSubmission(ids: readonly DraftAttachmentId[], requestId: string, text: string): Promise<void> {
    if (!this.savedDrafts.available || ids.length === 0) return
    await this.savedDrafts.flush()
    if (ids.some(id => this.draftWrites.get(id)?.error)) throw new Error('Could not save attachment drafts. Retry saving before sending.')
    await this.savedDrafts.mark(ids, requestId, text)
    for (const id of ids) {
      const record = this.draftRecords.get(id)
      if (record) { record.requestId = requestId; record.submissionText = text }
    }
  }

  private writeDraft(id: string, sessionId: string, run: () => Promise<void>): void {
    const write = { sessionId, run, pending: true } as { sessionId: string; run: () => Promise<void>; pending: boolean; error?: string }
    this.draftWrites.set(id, write)
    this.publishDraftStatus(sessionId)
    void run().then(() => {
      if (this.draftWrites.get(id) === write) this.draftWrites.delete(id)
      this.publishDraftStatus(sessionId)
    }, error => {
      if (this.draftWrites.get(id) !== write) return
      write.pending = false
      write.error = error instanceof Error ? error.message : String(error)
      this.publishDraftStatus(sessionId)
    })
  }

  private publishDraftStatus(sessionId: string, restoreError?: string): void {
    const writes = [...this.draftWrites.values()].filter(write => write.sessionId === sessionId)
    if (restoreError !== undefined) this.draftRestoreErrors.set(sessionId, restoreError)
    const error = this.draftRestoreErrors.get(sessionId) ?? writes.find(write => write.error)?.error
    this.draftStatus.update(draft => {
      draft[sessionId] = { saving: writes.some(write => write.pending), restoring: this.draftRestores.has(sessionId),
        ...(error === undefined ? {} : { error }) }
    })
  }

  async retryDrafts(sessionId: SessionId): Promise<void> {
    for (const [id, write] of this.draftWrites) {
      if (write.sessionId === sessionId && !write.pending) this.writeDraft(id, sessionId, write.run)
    }
    await this.restoreDrafts(sessionId)
  }

  async discardDamagedDrafts(sessionId: SessionId): Promise<void> {
    const removed = await this.savedDrafts.discardDamaged(sessionId, record => {
      if (record.value.kind === 'native') this.ctx.get('roveConversation')?.validateAttachment?.(record.id as DraftAttachmentId, record.value.data)
    })
    for (const id of removed) this.draftRecords.delete(id)
    this.restoredDraftSessions.delete(sessionId)
    await this.restoreDrafts(sessionId)
  }

  restoreDrafts(sessionId: SessionId): Promise<void> {
    if (!this.savedDrafts.available || this.draftLifetime.signal.aborted) return Promise.resolve()
    const pending = this.draftRestores.get(sessionId)
    if (pending) return pending
    if (this.restoredDraftSessions.has(sessionId) && ![...this.draftRecords.values()].some(record =>
      record.sessionId === sessionId && record.value.kind === 'native'
      && this.ctx.get('roveConversation')?.restoreAttachment
      && !this.ctx.get('roveConversation')?.hasAttachment(record.id as DraftAttachmentId))) return Promise.resolve()
    const binding = this.requireSessions().binding(sessionId)
    if (!binding) return Promise.resolve()
    const signal = this.draftLifetime.signal
    const restoring = (async () => {
      const live = this.restoredDraftSessions.has(sessionId)
      const records = live
        ? [...this.draftRecords.values()].filter(record => record.sessionId === sessionId)
        : await this.savedDrafts.list(sessionId)
      signal.throwIfAborted()
      const requestIds = new Set(records.flatMap(record => record.requestId ? [record.requestId] : []))
      // The resident InputHub restores its own failed send. Writing its text
      // early would let a late failure restore it again after a successful retry.
      const liveRequestIds = new Set(live ? binding.session.getSnapshot().pendingSubmissions.map(submission => submission.requestId as string) : [])
      const observed = new Set<string>()
      if (requestIds.size) {
        await new Promise<void>((resolve, reject) => {
          let unsubscribe = () => {}
          const abort = () => { unsubscribe(); reject(signal.reason) }
          const check = () => {
            const state = binding.session.getSnapshot()
            if (state.openState !== 'open' && state.openState !== 'error' && !state.removed) return
            if (state.openState === 'open' && state.pendingSubmissions.some(submission => requestIds.has(submission.requestId))) return
            unsubscribe(); signal.removeEventListener('abort', abort)
            if (state.openState === 'open') resolve()
            else reject(new Error(state.openError?.message ?? 'The conversation is unavailable'))
          }
          unsubscribe = binding.session.subscribe(check)
          signal.addEventListener('abort', abort, { once: true })
          check()
        })
        while (true) {
          signal.throwIfAborted()
          for (const row of binding.session.getSnapshot().queue) if (row.rpcId) observed.add(row.rpcId)
          const window = binding.eventSource.getSnapshot()
          for (const { event } of window.entries) {
            if (event.type !== 'user/message') continue
            const source = (event.data as { source?: { kind?: string; rpcId?: string } }).source
            if (source?.kind === 'user' && typeof source.rpcId === 'string') observed.add(source.rpcId)
          }
          if ([...requestIds].every(id => observed.has(id)) || !window.hasMore) break
          await binding.session.loadOlder()
          if (binding.eventSource.getSnapshot().revision === window.revision) throw new Error('Could not reconcile the previous attachment submission. Retry restoring drafts.')
        }
      }
      const ids: DraftAttachmentId[] = []
      const recoveredText = new Map<string, string>()
      for (const record of records) {
        signal.throwIfAborted()
        if (live && !this.draftRecords.has(record.id)) continue
        if (record.requestId && observed.has(record.requestId)) {
          await this.savedDrafts.remove([record.id])
          this.draftRecords.delete(record.id)
          continue
        }
        this.draftRecords.set(record.id, record)
        if (record.requestId && !liveRequestIds.has(record.requestId)) recoveredText.set(record.requestId, record.submissionText ?? '')
        this.draftOrder = Math.max(this.draftOrder, record.order)
        const id = record.id as DraftAttachmentId
        if (record.value.kind === 'native') {
          this.ctx.get('roveConversation')?.validateAttachment?.(id, record.value.data)
          if (this.ctx.get('roveConversation')?.restoreAttachment?.(sessionId, id, record.value.data)) ids.push(id)
          continue
        }
        if (!this.draftAttachments.has(id)) {
          const file = record.value.file
          const attachment: ComposerAttachment = isImageMediaType(file.type)
            ? { kind: 'image', id, file, previewUrl: URL.createObjectURL(file) }
            : { kind: 'file', id, file }
          this.draftAttachments.set(id, attachment)
          if (attachment.kind === 'image') probeDimensions(attachment)
          else this.beginFileUpload(sessionId, attachment)
        }
        ids.push(id)
      }
      signal.throwIfAborted()
      const input = this.input.for(binding.ctx)
      const existing = new Set(input.state.getSnapshot().attachmentIds)
      const added = ids.filter(id => !existing.has(id))
      if (added.length && !input.addAttachments(added)) throw new Error('Wait for the current input action, then retry restoring attachments.')
      if (recoveredText.size) {
        const text = [...recoveredText.values()].filter(Boolean).join('\n\n')
        const current = input.state.getSnapshot().draft
        if (text && current !== text) input.setDraft(current ? `${text}\n\n${current}` : text)
      }
      for (const record of records) {
        if (!this.draftRecords.has(record.id) || !record.requestId) continue
        delete record.requestId
        delete record.submissionText
        this.writeDraft(record.id, sessionId, () => this.savedDrafts.put(record))
      }
      this.restoredDraftSessions.add(sessionId)
    })()
    this.draftRestores.set(sessionId, restoring)
    this.blocks.set(sessionId, { reason: 'Restoring attachment drafts…', editable: true }, this.savedDrafts)
    this.publishDraftStatus(sessionId)
    void restoring.then(() => {
      this.draftRestores.delete(sessionId)
      this.draftRestoreErrors.delete(sessionId)
      this.blocks.set(sessionId, undefined, this.savedDrafts)
      this.publishDraftStatus(sessionId)
    }, error => {
      this.draftRestores.delete(sessionId)
      this.blocks.set(sessionId, undefined, this.savedDrafts)
      if (!signal.aborted) this.publishDraftStatus(sessionId, error instanceof Error ? error.message : String(error))
    })
    return restoring
  }

  /** The per-session input machine registry (SessionInputResolver face). */
  readonly input: SessionInputResolver
  /** The per-session composer-block registry. */
  readonly blocks: ComposerBlocks
  /** Live upload state per file-kind draft; images never appear here. */
  readonly fileUploads: SnapshotStore<Record<string, DraftFileUpload>> = createSnapshotStore<Record<string, DraftFileUpload>>({})
  private readonly draftAttachments = new Map<DraftAttachmentId, ComposerAttachment>()
  private readonly fileUploadOperations = new Map<DraftAttachmentId, {
    readonly controller: AbortController
    readonly done: Promise<void>
  }>()
  private readonly pendingFileUploads = new Set<Promise<void>>()
  private readonly fileUploadQueue: Array<{
    readonly run: () => Promise<void>
    readonly settle: () => void
  }> = []
  private activeFileUploads = 0
  private readonly maxConcurrentFileUploads: number

  /**
   * @param ctx - owning root context (the plugin apply context; the service
   * registers itself and follows that fiber's lifetime).
   * @param config - carries the SessionInputResolver and composer-block registry
   * constructed by the plugin apply (the same instances the slot inject
   * factories close over).
   */
  constructor(ctx: Context, config: {
    input: SessionInputResolver
    blocks: ComposerBlocks
    maxConcurrentFileUploads: number
  }) {
    super(ctx, 'conversation')
    this.input = config.input
    this.blocks = config.blocks
    this.maxConcurrentFileUploads = config.maxConcurrentFileUploads
    ctx.effect(() => async () => {
      this.draftLifetime.abort();
      await Promise.allSettled([...this.draftRestores.values()]);
      await this.savedDrafts.close();
      const operations = [...this.fileUploadOperations.values()]
      for (const operation of operations) operation.controller.abort()
      await Promise.allSettled([...this.pendingFileUploads])
      this.fileUploadOperations.clear()
      this.fileUploadQueue.length = 0
      for (const attachment of this.draftAttachments.values()) {
        if (attachment.kind === 'image') revokePreview(attachment.previewUrl)
      }
      this.draftAttachments.clear()
      this.fileUploads.set({})
    }, 'conversation draft attachments')
  }

  /**
   * Send a prompt into the scoped session. Business failures also land in the
   * session snapshot's promptError (object-layer state); the rejection here
   * exists for caller choreography (the composer restores the draft on it).
   * @param text - prompt text, sent verbatim as one text block.
   */
  async send(text: string): Promise<void> {
    const session = this.scopedSession('send')
    const result = await session.prompt([{ type: 'text', text }], 'queue')
    if (!result.ok) throw new Error(`conversation.send failed: ${result.error.code}: ${result.error.message}`)
  }

  /**
   * Submit ordered draft attachments with text through one host admission. A local
   * submission echo enters the session snapshot synchronously; serialization
   * and the prompt round-trip start after the browser can paint it. On the
   * echo's observed retirement seeds admitted image previews into the durable
   * cache and removes every attachment from the draft registry. On failure,
   * every attachment remains registered so the composer can restore it.
   * @param session - target session.
   * @param text - serialized prompt text.
   * @param attachmentIds - ordered draft-local attachment ids.
   * @param mode - queue or steer delivery selected by composer policy.
   * @param signal - optional cancellation for the complete Host admission.
   * @returns the Host admission outcome; local attachment preparation failures reject.
   */
  async sendSession(
    session: SessionFace,
    text: string,
    attachmentIds: readonly DraftAttachmentId[],
    mode: InputSubmitMode,
    signal?: AbortSignal,
  ): Promise<SubmitOutcome> {
    const attachments = this.resolveDraftAttachments(attachmentIds)
    if (attachments.length !== attachmentIds.length) {
      throw new Error('conversation.sendSession: one or more draft attachments are no longer available')
    }
    const uploads = this.fileUploads.getSnapshot()
    const uploadFor = (attachment: ComposerFileAttachment): Extract<DraftFileUpload, { status: 'ready' }> => {
      const upload = uploads[attachment.id]
      if (upload === undefined || upload.status !== 'ready') {
        throw new Error('conversation.sendSession: one or more files have not finished uploading')
      }
      return upload
    }
    const pendingAttachments = attachments.map(attachment => attachment.kind === 'image'
      ? {
        type: 'image' as const,
        value: {
          previewUrl: attachment.previewUrl,
          ...(attachment.file.name === '' ? {} : { name: attachment.file.name }),
          ...(attachment.width === undefined ? {} : { width: attachment.width }),
          ...(attachment.height === undefined ? {} : { height: attachment.height }),
        },
      }
      : { type: 'file' as const, value: uploadFor(attachment).file })
    const serializeAttachments = (): Promise<Parameters<SessionFace['prompt']>[0]> => Promise.all(
      attachments.map(async attachment => attachment.kind === 'image'
        ? { type: 'image' as const, ...await this.encodeImage(attachment.file) }
        : { type: 'file' as const, receiptId: uploadFor(attachment).receiptId }),
    )
    let finishRetirement: ((retirement: PendingSubmissionRetirement) => void) | undefined
    const retirement = attachments.length === 0
      ? undefined
      : new Promise<PendingSubmissionRetirement>((resolve) => { finishRetirement = resolve })
    const submission = session.beginSubmission({
      mode,
      text,
      attachments: pendingAttachments,
      onRetire: (settlement) => {
        this.settleSubmittedAttachments(session.sessionId, attachments, settlement)
        finishRetirement?.(settlement)
      },
    })
    let content: Parameters<SessionFace['prompt']>[0]
    try {
      await nextPaint()
      await this.markDraftSubmission(attachmentIds, submission.requestId, text);
      const uploaded = await serializeAttachments()
      content = [...uploaded, ...(text === '' ? [] : [{ type: 'text' as const, text }])]
    } catch (error) {
      submission.abandon()
      throw error
    }
    const result = await session.prompt(content, mode, signal, submission.requestId)
    if (!result.ok) return { kind: 'error' }
    if (retirement !== undefined && (await retirement).reason !== 'observed') return { kind: 'error' }
    return { kind: 'success' }
  }

  /**
   * Create draft attachments and save their file bytes in this browser profile. Files whose browser MIME is an
   * accepted image type become image drafts (object URL preview, bytes sent
   * with the prompt); every other file becomes a file draft whose background
   * upload starts immediately and remains owned by this service across Session
   * navigation until completion or explicit removal.
   * @param sessionId - target Agent-scope identity.
   * @param files - browser files to register.
   * @returns ordered draft descriptors.
   */
  createDrafts(sessionId: SessionId, files: readonly File[]): readonly ComposerAttachment[] {
    return files.map((file) => {
      if (isImageMediaType(file.type)) {
        const attachment = browserDraftAttachment(file)
        this.draftAttachments.set(attachment.id, attachment);
      this.rememberDraft(sessionId, attachment);
        probeDimensions(attachment)
        return attachment
      }
      const attachment: ComposerFileAttachment = {
        kind: 'file',
        id: randomUUID() as DraftAttachmentId,
        file,
      }
      this.draftAttachments.set(attachment.id, attachment);
      this.rememberDraft(sessionId, attachment);
      this.beginFileUpload(sessionId, attachment)
      return attachment
    })
  }

  /**
   * Restart one failed file upload.
   * @param sessionId - target Agent-scope identity.
   * @param id - draft attachment id whose upload previously failed.
   */
  retryFileUpload(sessionId: SessionId, id: DraftAttachmentId): void {
    const attachment = this.draftAttachments.get(id)
    if (attachment === undefined || attachment.kind !== 'file') return
    if (this.fileUploads.getSnapshot()[id]?.status !== 'error') return
    this.beginFileUpload(sessionId, attachment)
  }

  /**
   * Stage carried file drafts again for a new Session.
   * @param sessionId - target Agent-scope identity after a Workspace switch.
   * @param ids - carried draft attachment ids.
   */
  rebindDraftFiles(sessionId: SessionId, ids: readonly DraftAttachmentId[]): void {
    for (const id of ids) {
      const attachment = this.draftAttachments.get(id)
      if (attachment) this.rememberDraft(sessionId, attachment);
      if (attachment?.kind === "file") this.beginFileUpload(sessionId, attachment);
    }
  }

  private beginFileUpload(sessionId: SessionId, attachment: ComposerFileAttachment): void {
    this.fileUploadOperations.get(attachment.id)?.controller.abort()
    const controller = new AbortController()
    this.fileUploads.update((draft) => {
      draft[attachment.id] = { status: 'uploading', loaded: 0 }
    })
    let settle!: () => void
    const done = new Promise<void>((resolve) => { settle = resolve })
    this.fileUploadOperations.set(attachment.id, { controller, done })
    this.pendingFileUploads.add(done)
    void done.then(() => { this.pendingFileUploads.delete(done) })
    const run = async (): Promise<void> => {
      try {
        if (controller.signal.aborted
          || this.fileUploadOperations.get(attachment.id)?.controller !== controller) return
        const result = await this.ctx.fileUpload.upload(
          this.ctx.get('roveConversation')?.fileUploadSession?.(sessionId) ?? sessionId,
          attachment.file,
          attachment.file.name === '' ? undefined : attachment.file.name,
          controller.signal,
          (progress) => {
            if (this.fileUploadOperations.get(attachment.id)?.controller !== controller) return
            this.fileUploads.update((draft) => {
              if (!(attachment.id in draft)) return
              draft[attachment.id] = {
                status: 'uploading',
                loaded: progress.loaded,
                ...(progress.total === undefined ? {} : { total: progress.total }),
              }
            })
          },
        )
        if (this.fileUploadOperations.get(attachment.id)?.controller !== controller) return
        this.fileUploads.update((draft) => {
          if (!(attachment.id in draft)) return
          draft[attachment.id] = result.ok
            ? { status: 'ready', receiptId: result.value.receiptId, file: result.value.file }
            : { status: 'error', message: result.error.message }
        })
      } catch (error) {
        if (this.fileUploadOperations.get(attachment.id)?.controller !== controller) return
        this.fileUploads.update((draft) => {
          if (!(attachment.id in draft)) return
          draft[attachment.id] = {
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          }
        })
      } finally {
        if (this.fileUploadOperations.get(attachment.id)?.controller === controller) {
          this.fileUploadOperations.delete(attachment.id)
        }
      }
    }
    this.fileUploadQueue.push({ run, settle })
    this.pumpFileUploads()
  }

  /** Start queued upload Workers until the configured concurrency is occupied. */
  private pumpFileUploads(): void {
    while (this.activeFileUploads < this.maxConcurrentFileUploads) {
      const task = this.fileUploadQueue.shift()
      if (task === undefined) return
      this.activeFileUploads += 1
      void task.run().finally(() => {
        this.activeFileUploads -= 1
        task.settle()
        this.pumpFileUploads()
      })
    }
  }

  /**
   * Resolve ordered input-state ids to runtime-owned draft attachments.
   * @param ids - draft attachment ids.
   * @returns descriptors that remain live, in requested order.
   */
  resolveDraftAttachments(ids: readonly DraftAttachmentId[]): readonly ComposerAttachment[] {
    const attachments: ComposerAttachment[] = []
    for (const id of ids) {
      const attachment = this.draftAttachments.get(id)
      if (attachment !== undefined) attachments.push(attachment)
    }
    return attachments
  }

  /**
   * Serialize ordered draft attachments to command-submit wire payloads without
   * sending or releasing them. Images are encoded; generic files cite receipts
   * from their completed background uploads and never reread browser bytes.
   * @param attachmentIds - ordered draft-local attachment ids.
   * @returns wire payloads in id order.
   */
  async serializeDraftAttachments(
    attachmentIds: readonly DraftAttachmentId[],
  ): Promise<DraftAttachmentSerializationResult> {
    const attachments = this.resolveDraftAttachments(attachmentIds)
    if (attachments.length !== attachmentIds.length) {
      throw new Error('conversation.serializeDraftAttachments: one or more draft attachments are no longer available')
    }
    const uploads = this.fileUploads.getSnapshot()
    return {
      attachments: await Promise.all(attachments.map(async (attachment) => {
        if (attachment.kind === 'image') return { type: 'image' as const, ...await this.encodeImage(attachment.file) }
        const upload = uploads[attachment.id]
        if (upload === undefined || upload.status !== 'ready') {
          throw new Error('conversation.serializeDraftAttachments: one or more files have not finished uploading')
        }
        return { type: 'file' as const, receiptId: upload.receiptId }
      })),
    }
  }

  /**
   * Release one browser-owned draft attachment, aborting its active upload.
   * @param id - draft attachment id.
   */
  releaseDraftAttachment(id: DraftAttachmentId, retainSaved = false): void {
    if (!retainSaved) this.releaseSavedDraft(id);
    const attachment = this.draftAttachments.get(id)
    if (attachment === undefined) return
    const operation = this.fileUploadOperations.get(id)
    this.fileUploadOperations.delete(id)
    operation?.controller.abort()
    this.draftAttachments.delete(id)
    if (attachment.kind === 'image') {
      revokePreview(attachment.previewUrl)
      return
    }
    // The stored Host object stays durable; only the draft's upload state ends.
    this.fileUploads.set(Object.fromEntries(
      Object.entries(this.fileUploads.getSnapshot()).filter(([key]) => key !== id),
    ))
  }

  /**
   * Release a set of browser-owned draft attachments.
   * @param attachments - descriptors to release.
   */
  releaseDraftAttachments(attachments: readonly ComposerAttachment[]): void {
    for (const attachment of attachments) this.releaseDraftAttachment(attachment.id)
  }

  /** Apply one operation to a pending queue occurrence. */
  async updateQueue(itemId: QueueItemId, action: QueueAction): Promise<void> {
    const session = this.scopedSession('updateQueue')
    const result = await session.updateQueue(itemId, action)
    if (!result.ok) {
      if (
        action.kind === 'steer'
        && (result.error.code === 'session/steer-unavailable' || result.error.code === 'session/queue-item-not-found')
      ) return
      throw new Error(`conversation.updateQueue failed: ${result.error.code}: ${result.error.message}`)
    }
  }

  /** Cancel the scoped session's in-flight turn while preserving Queue (failures land in promptError and reject, as in send). */
  async cancel(): Promise<void> {
    const session = this.scopedSession('cancel')
    const result = await session.cancel()
    if (!result.ok) throw new Error(`conversation.cancel failed: ${result.error.code}: ${result.error.message}`)
  }

  /** Pull one older history page for the scoped Session. */
  async loadOlder(): Promise<void> {
    await this.scopedSession('loadOlder').loadOlder()
  }

  /** Resolve the caller scope's session face or throw on root contexts. */
  private scopedSession(op: string): SessionFace {
    const id = this.scopeId(op)
    const binding = this.requireSessions().binding(id)
    if (binding === undefined) throw new Error(`conversation.${op}: session "${id}" resolved no binding`)
    return binding.session
  }

  /** Read the caller's session scope tag via the sessions service; root contexts fail loud. */
  private scopeId(op: string): SessionId {
    const id = this.requireSessions().scopeOf(this.ctx)
    if (id === undefined) {
      throw new Error(`conversation.${op} requires a session scope — address one via ctx.sessions.scope(id).conversation`)
    }
    return id
  }

  private requireSessions(): ISessions {
    // Strict ctx.get, not the injection proxy: the scope-addressed pattern
    // reads the service off whatever context the tracker rebound.
    const sessions = this.ctx.get('sessions')
    if (sessions === undefined) throw new Error('conversation: sessions service unavailable')
    return sessions
  }

  /**
   * Settle one submission's draft attachments when its echo retires. Observed:
   * each image leaves the registry, handing its preview URL to the durable
   * image cache (seeded under the admitted reference so the transcript node
   * renders immediately while the cache reads canonical bytes) or revoking it
   * when the cache already holds that reference. Failed: nothing changes;
   * the ids stay registered for the composer's rail restore.
   */
  private settleSubmittedAttachments(
    sessionId: SessionId,
    attachments: readonly ComposerAttachment[],
    retirement: PendingSubmissionRetirement,
  ): void {
    if (retirement.reason !== 'observed') return
    const uiConversation = this.ctx.get('uiConversation')
    let observedIndex = 0
    for (const attachment of attachments) {
      const live = this.draftAttachments.get(attachment.id)
      const ref = retirement.attachments[observedIndex++]
      if (live === undefined) continue
      if (attachment.kind === 'file') {
        this.releaseDraftAttachment(attachment.id)
        continue
      }
      this.draftAttachments.delete(attachment.id)
      this.releaseSavedDraft(attachment.id);
      if (ref !== undefined && 'mediaType' in ref
        && uiConversation?.seedImageUrl(sessionId, ref, attachment.previewUrl) === true) continue
      revokePreview(attachment.previewUrl)
    }
  }

  /** Canonical base64 wire form of one browser image file. */
  private async encodeImage(file: File): Promise<Omit<Extract<SubmitAttachment, { type: 'image' }>, 'type'>> {
    return {
      mediaType: imageMediaType(file.type),
      data: await base64ImageOf(file),
      ...(file.name === '' ? {} : { name: file.name }),
    }
  }
}

function imageMediaType(value: string): ImageMediaType {
  switch (value) {
    case 'image/png':
    case 'image/jpeg':
    case 'image/webp':
    case 'image/gif':
      return value
    default:
      throw new UnsupportedImageMediaTypeError(value)
  }
}

/** Whether a browser-declared MIME selects the image draft path (all other files upload verbatim). */
export function isImageMediaType(value: string): boolean {
  return value === 'image/png' || value === 'image/jpeg' || value === 'image/webp' || value === 'image/gif'
}

function revokePreview(url: string): void {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
}

/** Browser-profile persistence appended to the original Conversation controller by the checked importer. */
interface StoredConversationDraft {
  version: 1
  id: string
  sessionId: string
  order: number
  value: { kind: 'file'; file: File } | { kind: 'native'; data: unknown }
  requestId?: string
  submissionText?: string
}

/** IndexedDB owns atomic writes; the Conversation controller owns draft admission and retirement. */
class ConversationDraftStorage {
  readonly available = typeof indexedDB !== 'undefined'
  private opening: Promise<IDBDatabase> | undefined
  private readonly pending = new Set<Promise<unknown>>()
  private closed = false

  list(sessionId: string): Promise<StoredConversationDraft[]> {
    return this.transaction('readonly', async store => {
      const values: unknown[] = await this.request(store.index('sessionId').getAll(sessionId))
      return values.map(value => this.parse(value, sessionId)).sort((a, b) => a.order - b.order)
    })
  }

  put(value: StoredConversationDraft): Promise<void> {
    return this.transaction('readwrite', async store => { await this.request(store.put(value)) })
  }

  remove(ids: readonly string[]): Promise<void> {
    return this.transaction('readwrite', async store => { await Promise.all(ids.map(id => this.request(store.delete(id)))) })
  }

  /** Remove cold drafts before the native Client restores any conversation. */
  removeSessions(sessionIds: readonly string[]): Promise<void> {
    return this.transaction('readwrite', async store => {
      for (const sessionId of sessionIds) {
        const keys = await this.request(store.index('sessionId').getAllKeys(sessionId))
        for (const key of keys) await this.request(store.delete(key))
      }
    })
  }

  mark(ids: readonly string[], requestId: string, text: string): Promise<void> {
    return this.transaction('readwrite', async store => {
      await Promise.all(ids.map(async id => {
        const value: unknown = await this.request(store.get(id))
        if (value === undefined) throw new Error('An attachment has not been saved. Retry saving before sending.')
        const record = this.parse(value)
        await this.request(store.put({ ...record, requestId, submissionText: text }))
      }))
    })
  }

  discardDamaged(sessionId: string, validate: (record: StoredConversationDraft) => void): Promise<string[]> {
    return this.transaction('readwrite', async store => {
      const keys = await this.request(store.index('sessionId').getAllKeys(sessionId))
      const removed: string[] = []
      for (const key of keys) {
        const value: unknown = await this.request(store.get(key))
        let damaged = false
        try { validate(this.parse(value, sessionId)) }
        catch { damaged = true }
        if (damaged) {
          await this.request(store.delete(key))
          if (typeof key === 'string') removed.push(key)
        }
      }
      return removed
    })
  }

  async flush(): Promise<void> { await Promise.all([...this.pending]) }

  async close(): Promise<void> {
    this.closed = true
    await Promise.allSettled([...this.pending])
    if (this.opening) (await this.opening.catch(() => undefined))?.close()
  }

  private transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Attachment draft storage is closing'))
    const work = this.open().then(database => new Promise<T>((resolve, reject) => {
      const transaction = database.transaction('attachments', mode)
      let result: T, failure: unknown
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Attachment draft transaction was aborted'))
      transaction.onerror = () => { failure ??= transaction.error }
      void operation(transaction.objectStore('attachments')).then(value => { result = value }, error => {
        failure = error
        try { transaction.abort() }
        catch { /* A failed IDB request may already have aborted this transaction. */ }
      })
    }))
    this.pending.add(work)
    void work.then(() => this.pending.delete(work), () => this.pending.delete(work))
    return work
  }

  private open(): Promise<IDBDatabase> {
    if (this.opening) return this.opening
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rove.conversation.drafts', 1)
      let failed = false
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('attachments', { keyPath: 'id' })
        store.createIndex('sessionId', 'sessionId')
      }
      request.onsuccess = () => {
        if (failed) { request.result.close(); return }
        request.result.onversionchange = () => request.result.close()
        resolve(request.result)
      }
      request.onerror = () => { failed = true; reject(request.error ?? new Error('Could not open attachment draft storage')) }
      request.onblocked = () => { failed = true; reject(new Error('Close other Rove pages before retrying attachment draft storage')) }
    })
    this.opening = opening
    void opening.catch(() => { if (this.opening === opening) this.opening = undefined })
    return opening
  }

  private request<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Could not read or save an attachment draft'))
    })
  }

  private parse(value: unknown, sessionId?: string): StoredConversationDraft {
    if (typeof value !== 'object' || value === null) throw new Error('Saved attachment draft is damaged')
    const record = value as Partial<StoredConversationDraft>
    if (record.version !== 1 || typeof record.id !== 'string' || !record.id
      || typeof record.sessionId !== 'string' || !record.sessionId
      || (sessionId !== undefined && record.sessionId !== sessionId)
      || !Number.isSafeInteger(record.order) || record.order! < 0
      || (record.requestId !== undefined && typeof record.requestId !== 'string')
      || (record.submissionText !== undefined && typeof record.submissionText !== 'string')
      || !record.value || (record.value.kind !== 'native' && (record.value.kind !== 'file' || !(record.value.file instanceof File)))) {
      throw new Error('Saved attachment draft is damaged; its original record was retained')
    }
    return record as StoredConversationDraft
  }
}
