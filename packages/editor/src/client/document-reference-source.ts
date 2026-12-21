import type { NoteRecord } from '../shared/document.js'
import type { DocumentSession } from './documents.js'
import type { LibraryLinkRequest, ResolvedLibraryLink } from '../shared/markdown-links.js'

const owners = new WeakMap<DocumentSession, DocumentReferenceSource>()
/** One refresh clock and bounded read cache per original editor lifetime. Reads
 * use the existing guarded Host route; viewing never opens or writes a document.
 */
export class DocumentReferenceSource {
  private revision = 0
  private stopped = false
  private readonly listeners = new Set<() => void>()
  private readonly records = new Map<string, Promise<NoteRecord>>()
  private readonly files = new Map<string, Promise<{ text: string; version: string }>>()
  private readonly links = new Map<string, Promise<ResolvedLibraryLink>>()
  private timer?: ReturnType<typeof setInterval>
  private signature = ''
  private constructor(private readonly notes: DocumentSession) {
    const stop = notes.subscribe(() => {
      const signature = Object.values(notes.getSnapshot().documents).map(row => row.current.document.id + ':' + row.epoch + ':' + row.revision + ':' + row.current.version).join('|')
      if (signature !== this.signature) { this.signature = signature; this.refresh() }
    })
    notes.onDispose(() => { this.stopped = true; stop(); clearInterval(this.timer); this.clear(); this.listeners.clear(); owners.delete(notes) })
  }
  static for(notes: DocumentSession) {
    let value = owners.get(notes)
    if (!value) { value = new DocumentReferenceSource(notes); owners.set(notes, value) }
    return value
  }
  subscribe = (listener: () => void) => {
    if (this.stopped) return () => {}
    this.listeners.add(listener)
    this.timer ??= setInterval(this.refresh, 1800)
    return () => { this.listeners.delete(listener); if (!this.listeners.size) { clearInterval(this.timer); this.timer = undefined; this.clear() } }
  }
  getSnapshot = () => this.revision
  private clear() { this.records.clear(); this.files.clear(); this.links.clear() }
  refresh = () => { if (this.stopped) return; this.clear(); this.revision++; for (const listener of this.listeners) listener() }
  file(path: string, read: () => Promise<{ text: string; version: string }>) {
    if (this.stopped || this.files.size >= 64 && !this.files.has(path)) return Promise.reject(new Error('Too many embedded document sources.'))
    let pending = this.files.get(path)
    if (!pending) { pending = read(); this.files.set(path, pending) }
    return pending
  }
  link = (input: LibraryLinkRequest) => {
    const key = JSON.stringify(input)
    if (this.stopped || this.links.size >= 256 && !this.links.has(key)) return Promise.reject(new Error('Too many embedded document sources.'))
    let pending = this.links.get(key)
    if (!pending) { pending = this.notes.resolveLibraryLink(input); this.links.set(key, pending) }
    return pending
  }
  read = (id: string) => {
    if (this.stopped) return Promise.reject(new Error('This document view is no longer active. Reopen it before editing.'))
    let record = this.records.get(id)
    if (!record) {
      if (this.records.size >= 64) return Promise.reject(new Error('Too many embedded document sources.'))
      record = this.notes.resolveLink(id); this.records.set(id, record)
    }
    return record
  }
}
