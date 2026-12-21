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
export class ConversationDraftStorage {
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
