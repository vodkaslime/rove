import { randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-attachment'
import { createSchema, editSchema, fieldsSchema, memoDomain, patchSchema, refSchema, snoozeSchema, attachmentSchema } from './schema.js'
import type { Memo, MemoSnapshot } from './types.js'
import { calendarAt, nextReminder } from './calendar.js'
import { memoFields } from './types.js'
import { exportMemos, importMemos, importSignature, importCopyId } from './backup.js'
import { registerMemoTools } from './tools.js'
import type {} from '@rove/runtime'

export class MemoError extends Error {
  constructor(readonly code: string, message: string, readonly current?: Memo) { super(message) }
}
declare module '@deepseek-ai/cordis' { interface Context { roveMemos: MemoService } }

/** One personal library per application profile; live modules own access and tools. */
export class MemoService extends Service {
  static inject = ['storageDomain', 'tools', 'attachments', 'proactive']
  private domain?: Domain<typeof memoDomain>
  private opening?: Promise<Domain<typeof memoDomain>>
  private tail: Promise<unknown> = Promise.resolve()
  private readonly owners = new Map<string, string>()
  private readonly waiters = new Map<string, Set<() => void>>()
  private readonly host: Context
  private undoTools?: () => void
  private revision = 0
  private readonly generation = randomUUID()
  private stopped = false
  private timer?: ReturnType<typeof setTimeout>
  constructor(ctx: Context) {
    super(ctx, 'roveMemos'); this.host = ctx
    ctx.effect(() => () => this.dispose())
  }
  private serial<T>(action: () => Promise<T>): Promise<T> {
    const result = this.tail.then(action, action)
    this.tail = result.catch(() => {})
    return result
  }
  private async ready() {
    if (this.stopped) throw new MemoError('stopped', 'The memo module has stopped.')
    this.opening ??= this.host.storageDomain.open(memoDomain).then(domain => this.domain = domain).catch(error => { this.opening = undefined; throw error })
    return this.opening
  }
  async open(root: string) {
    await this.ready()
    if (this.stopped) throw new MemoError('stopped', 'The memo module has stopped.')
    const lease = randomUUID(); this.owners.set(lease, root)
    try { this.undoTools ??= registerMemoTools(this.host, this) }
    catch (error) { this.owners.delete(lease); throw error }
    this.armReminder()
    return { lease, root, viewId: 'rove-memos-' + encodeURIComponent(root), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, snapshot: this.snapshot(lease) }
  }
  async close(lease: string) {
    this.owners.delete(lease)
    for (const wake of this.waiters.get(lease) ?? []) wake()
    this.waiters.delete(lease)
    if (!this.owners.size) { this.undoTools?.(); this.undoTools = undefined; clearTimeout(this.timer) }
    await this.tail
  }
  private check(lease: string) {
    if (this.stopped || !this.owners.has(lease)) throw new MemoError('stopped', 'The memo module has stopped.')
  }
  forAgent(root: string | undefined) {
    const lease = [...this.owners].find(([, owner]) => owner === root)?.[0]
    if (!lease) throw new MemoError('disabled', 'Enable Memos in this workspace before using its tools.')
    return lease
  }
  snapshot(lease: string): MemoSnapshot {
    this.check(lease)
    return { generation: this.generation, revision: this.revision, items: [...this.domain!.table('memos').entries()].map(([, value]) => structuredClone(value)), now: new Date().toISOString() }
  }
  async watch(lease: string, generation: string, after: number) {
    this.check(lease)
    if (generation === this.generation && after === this.revision) await new Promise<void>(resolve => {
      const complete = () => { clearTimeout(timer); this.waiters.get(lease)?.delete(complete); resolve() }
      const timer = setTimeout(complete, 25000)
      if (!this.waiters.has(lease)) this.waiters.set(lease, new Set())
      this.waiters.get(lease)!.add(complete)
    })
    return this.snapshot(lease)
  }
  private changed() {
    this.revision++
    for (const callbacks of this.waiters.values()) for (const wake of [...callbacks]) wake()
    this.armReminder()
  }
  private armReminder() {
    clearTimeout(this.timer)
    if (!this.owners.size || this.stopped || !this.domain) return
    const now = Date.now()
    const next = [...this.domain.table('memos').entries()].map(([, memo]) => memo)
      .filter(memo => !memo.deletedAt && !memo.archivedAt && memo.remindAt && Date.parse(memo.remindAt) > now)
      .reduce((time, memo) => Math.min(time, Date.parse(memo.remindAt!)), Infinity)
    if (Number.isFinite(next)) this.timer = setTimeout(() => this.changed(), Math.min(2147483647, Math.max(1, next - now)))
  }
  private current(id: string, revision: number) {
    const current = this.domain!.table('memos').get(id)
    if (!current) throw new MemoError('missing', 'This memo is no longer available.')
    if (current.revision !== revision) throw new MemoError('conflict', 'This memo changed elsewhere. Your writing is kept; review the newer version.', structuredClone(current))
    return current
  }
  async mutate(lease: string, method: string, input: unknown, signal?: AbortSignal) {
    return this.serial(async () => {
      this.check(lease); signal?.throwIfAborted()
      const table = this.domain!.table('memos'), now = new Date().toISOString()
      let next: Memo
      if (method === 'create') {
        const { id, fields } = createSchema.parse(input)
        if (fields.repeat && !fields.repeatAnchor) fields.repeatAnchor = fields.remindAt
        const existing = table.get(id)
        if (existing) {
          if (!existing.deletedAt && JSON.stringify(memoFields(existing)) === JSON.stringify(memoFields(fields))) return structuredClone(existing)
          throw new MemoError('conflict', 'This memo already exists. Reload before changing it.', structuredClone(existing))
        }
        next = { ...fields, id, revision: 1, createdAt: now, updatedAt: now, deletedAt: null, archivedAt: null, notifiedFor: null }
      } else if (method === 'update' || method === 'patch') {
        const parsed = method === 'patch' ? patchSchema.parse(input) : editSchema.parse(input)
        const { id, revision } = parsed
        const old = this.current(id, revision)
        if (old.deletedAt) throw new MemoError('deleted', 'This memo was deleted. Restore it before editing.', structuredClone(old))
        const fields = 'patch' in parsed ? fieldsSchema.parse({ ...memoFields(old), ...parsed.patch }) : parsed.fields
        if (fields.remindAt !== old.remindAt || fields.repeat !== old.repeat) fields.repeatAnchor = fields.repeat ? fields.remindAt : null
        next = { ...old, ...fields, revision: old.revision + 1, updatedAt: now, notifiedFor: fields.remindAt === old.remindAt ? old.notifiedFor : null }
      } else {
        if (!['delete', 'restore', 'dismiss', 'archive', 'unarchive', 'snooze'].includes(method)) throw new MemoError('invalid', 'Unknown memo operation.')
        const args = method === 'snooze' ? snoozeSchema.parse(input) : refSchema.parse(input)
        const { id, revision } = args, old = this.current(id, revision)
        if (method !== 'restore' && old.deletedAt) throw new MemoError('deleted', 'This memo was deleted.', structuredClone(old))
        next = { ...old, revision: old.revision + 1, updatedAt: now }
        if (method === 'delete') next.deletedAt = now
        if (method === 'restore') Object.assign(next, { deletedAt: null, remindAt: null, repeat: null, repeatAnchor: null })
        if (method === 'archive') next.archivedAt = now
        if (method === 'unarchive') next.archivedAt = null
        if (method === 'snooze') {
          const until = snoozeSchema.parse(input).until
          if (Date.parse(until) <= Date.now()) throw new MemoError('invalid', 'Choose a future reminder time.')
          Object.assign(next, { remindAt: until, date: old.date ?? calendarAt(until, old.timeZone), notifiedFor: null })
        }
        if (method === 'dismiss') {
          const at = nextReminder(old, Date.now())
          Object.assign(next, { remindAt: at, notifiedFor: null,
            ...(at ? { date: calendarAt(at, old.timeZone), at: old.at ? at : null, repeatAnchor: old.repeatAnchor ?? old.remindAt } : { repeat: null, repeatAnchor: null }) })
        }
      }
      if (next.repeat && !next.repeatAnchor) next.repeatAnchor = next.remindAt
      const previous = table.get(next.id)
      for (const attachment of next.attachments) {
        if (!previous?.attachments.some(old => JSON.stringify(old) === JSON.stringify(attachment))) await this.readAttachment(lease, attachment, signal)
      }
      this.check(lease); signal?.throwIfAborted()
      await table.put(next.id, next)
      this.changed()
      return structuredClone(next)
    })
  }
  /** Claim delivery durably so multiple views do not repeat desktop notifications. */
  async reminders(lease: string) {
    return this.serial(async () => {
      this.check(lease)
      const due = this.snapshot(lease).items.filter(memo => !memo.deletedAt && !memo.archivedAt && memo.remindAt && Date.parse(memo.remindAt) <= Date.now() && memo.notifiedFor !== memo.remindAt)
      for (const memo of due) await this.domain!.table('memos').put(memo.id, { ...memo, notifiedFor: memo.remindAt })
      const root = this.owners.get(lease)!
      for (const memo of due) {
        // A reminder is an observation only. The optional agent-reactions
        // module decides whether it becomes passive context or a follow-up.
        this.host.proactive.observe({
          type: 'memo.reminder-due',
          source: 'memo',
          summary: 'A memo reminder is due',
          workspaceRoot: root,
          severity: 'info',
          context: { memoId: memo.id, remindAt: memo.remindAt, repeat: memo.repeat },
          dedupKey: `memo.reminder-due:${memo.id}:${memo.remindAt}`,
        })
      }
      return due
    })
  }
  /** The original attachment provider verifies immutable bytes; no second asset directory. */
  async readAttachment(lease: string, input: unknown, signal?: AbortSignal) {
    this.check(lease)
    const attachment = attachmentSchema.parse(input), chunks: Uint8Array[] = []
    let bytes = 0
    for await (const chunk of this.host.attachments.readFileStream(attachment.file, signal)) {
      bytes += chunk.length
      if (bytes > 32 * 1024 * 1024) throw new MemoError('large', 'Memo attachments are limited to 32 MiB.')
      chunks.push(chunk)
    }
    this.check(lease)
    return Buffer.concat(chunks)
  }
  async storeAttachment(lease: string, data: Uint8Array, name: string) {
    this.check(lease)
    if (data.length > 32 * 1024 * 1024) throw new MemoError('large', 'Memo attachments are limited to 32 MiB.')
    return this.host.attachments.saveFile({ data, name })
  }
  export(lease: string, ids?: string[]) { return exportMemos(this, lease, ids) }
  import(lease: string, file: unknown) { return importMemos(this, lease, file) }
  /** Serialize import decisions with Agent/UI edits; publish each record in its final state. */
  restoreBackup(lease: string, items: Memo[]) {
    return this.serial(async () => {
      this.check(lease)
      const table = this.domain!.table('memos'), result = { imported: 0, skipped: 0, copies: 0 }
      for (const memo of items) {
        this.check(lease)
        const signature = importSignature(memo)
        let id = memo.id, previous = table.get(id), attempt = 0
        const conflict = previous !== undefined && importSignature(previous) !== signature
        // Stable copies make retries idempotent without conflating two different
        // source notes that happen to contain exactly the same writing.
        while (previous && importSignature(previous) !== signature) { id = importCopyId(memo.id, signature, attempt++); previous = table.get(id) }
        if (previous) { result.skipped++; continue }
        const restored = { ...memo, id, revision: 1,
          remindAt: null, repeat: null, repeatAnchor: null, notifiedFor: null }
        await table.put(restored.id, restored)
        result.imported++; if (conflict) result.copies++
        this.changed()
      }
      return result
    })
  }
  private async dispose() {
    this.stopped = true; clearTimeout(this.timer); this.undoTools?.()
    for (const callbacks of this.waiters.values()) for (const wake of [...callbacks]) wake()
    this.owners.clear(); this.waiters.clear()
    await this.tail; await this.opening?.then(domain => domain.close())
  }
}
