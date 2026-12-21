/** Methods inserted into the original ConversationController; never instantiated separately. */
class ConversationDraftMethods {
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
}
