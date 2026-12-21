import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { documentJson, type DocumentOperation } from '../shared/document-edits.js'
import type { NoteDocument } from '../shared/document.js'
import type { SelectionPart } from '../shared/document-agent.js'

export type EditorExtensionKind = 'action' | 'transform' | 'exporter'
export type EditorExtensionSurface = 'document' | 'markdown'
export interface EditorExtensionContext {
  workspaceId: string; editorId: string; documentId: string; root: string; path: string; title: string;
  language: string; theme: 'dark' | 'light'; surface: EditorExtensionSurface;
  parts: SelectionPart[]; document?: NoteDocument; source?: string;
}
export type EditorExtensionResult =
  | { kind: 'message'; text: string }
  | { kind: 'replace'; summary: string; parts: SelectionPart[] }
  | { kind: 'operations'; summary: string; operations: DocumentOperation[] }
  | { kind: 'file'; name: string; mediaType: string; data: string | Uint8Array }
export interface EditorExtensionInfo {
  workspaceId: string; id: string; kind: EditorExtensionKind; label: string; description?: string;
  surfaces: readonly EditorExtensionSurface[];
}
export interface EditorExtension extends EditorExtensionInfo {
  run(context: EditorExtensionContext, signal: AbortSignal): EditorExtensionResult | Promise<EditorExtensionResult>;
}
export interface RegisteredEditorExtension extends EditorExtension { readonly registration: number }
const text = (value: unknown, limit: number) => typeof value === 'string' && !!value.trim() && value.length <= limit
export const extensionUnavailable = 'This editor extension is no longer available.'

/** A discoverable Client capability owned by the existing Cordis module lifetime. */
export class EditorExtensions {
  private readonly entries = new Set<RegisteredEditorExtension>()
  private readonly running = new Map<AbortController, RegisteredEditorExtension>()
  private readonly state = createSnapshotStore<readonly EditorExtensionInfo[]>([])
  private sequence = 0
  private closed = false
  getSnapshot = () => this.state.getSnapshot()
  subscribe = (listener: () => void) => this.state.subscribe(listener)
  private emit() { this.state.set(Object.freeze([...this.entries].map(({ run: _, registration: __, ...info }) => Object.freeze({ ...info, surfaces: Object.freeze([...info.surfaces]) })))) }
  list(workspaceId: string, surface?: EditorExtensionSurface) { return this.getSnapshot().filter(row => row.workspaceId === workspaceId && (!surface || row.surfaces.includes(surface))).map(row => ({ ...row, surfaces: [...row.surfaces] })) }
  get(workspaceId: string, id: string) { return [...this.entries].find(row => row.workspaceId === workspaceId && row.id === id) }
  has(entry: RegisteredEditorExtension) { return !this.closed && this.entries.has(entry) }
  register(provider: EditorExtension) {
    if (this.closed) throw new Error('The editor has stopped.')
    if (!provider || !text(provider.workspaceId, 512) || !text(provider.id, 100) || !/^[a-z][a-z0-9-]*(?:[./][a-z][a-z0-9-]*)+$/.test(provider.id)
      || !['action', 'transform', 'exporter'].includes(provider.kind) || !text(provider.label, 120) || provider.description !== undefined && !text(provider.description, 500)
      || !Array.isArray(provider.surfaces) || !provider.surfaces.length || new Set(provider.surfaces).size !== provider.surfaces.length || provider.surfaces.some(surface => !['document', 'markdown'].includes(surface))
      || typeof provider.run !== 'function') throw new Error('Invalid editor extension.')
    if (this.get(provider.workspaceId, provider.id)) throw new Error('This editor extension is already registered.')
    if (this.entries.size >= 512 || this.list(provider.workspaceId).length >= 128) throw new Error('Too many editor extensions are active.')
    const entry = Object.freeze({ workspaceId: provider.workspaceId, id: provider.id, kind: provider.kind, label: provider.label,
      ...(provider.description === undefined ? {} : { description: provider.description }),
      surfaces: Object.freeze([...provider.surfaces]), run: provider.run, registration: ++this.sequence })
    this.entries.add(entry); this.emit()
    return () => {
      if (!this.entries.delete(entry)) return
      for (const [controller, owner] of this.running) if (owner === entry) controller.abort(new Error(extensionUnavailable))
      this.emit()
    }
  }
  async invoke(entry: RegisteredEditorExtension, context: EditorExtensionContext, signal: AbortSignal): Promise<EditorExtensionResult> {
    if (!this.has(entry) || entry.workspaceId !== context.workspaceId || !entry.surfaces.includes(context.surface)) throw new Error(extensionUnavailable)
    if (this.running.size >= 8) throw new Error('Finish or cancel an editor extension before starting another.')
    // The document has its own 16 MiB boundary; envelope metadata must not
    // reduce the size of a document that the original editor can open.
    const { document, ...metadata } = context
    documentJson(metadata); if (document !== undefined) documentJson(document)
    const controller = new AbortController(), abort = () => controller.abort(new Error('Editor extension cancelled.'))
    if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true })
    this.running.set(controller, entry)
    let detach: (() => void) | undefined
    try {
      controller.signal.throwIfAborted()
      const cancelled = new Promise<never>((_, reject) => {
        const fail = () => reject(controller.signal.reason)
        controller.signal.addEventListener('abort', fail, { once: true }); detach = () => controller.signal.removeEventListener('abort', fail)
      })
      const result = await Promise.race([Promise.resolve().then(() => { controller.signal.throwIfAborted(); return entry.run(structuredClone(context), controller.signal) }), cancelled])
      controller.signal.throwIfAborted()
      if (!this.has(entry)) throw new Error(extensionUnavailable)
      return validateExtensionResult(entry.kind, context, result)
    } finally { detach?.(); signal.removeEventListener('abort', abort); this.running.delete(controller) }
  }
  dispose() {
    this.closed = true; this.entries.clear()
    for (const controller of this.running.keys()) controller.abort(new Error(extensionUnavailable))
    this.emit()
  }
}

export function validateExtensionResult(kind: EditorExtensionKind, context: EditorExtensionContext, value: unknown): EditorExtensionResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid editor extension result.')
  const result = value as Record<string, unknown>
  if (kind === 'exporter') {
    if (result.kind !== 'file' || typeof result.name !== 'string' || !text(result.name, 200) || /[\\/:<>"|?*\x00-\x1f]/.test(result.name) || /^[. ]|[. ]$/.test(result.name)
      || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(result.name)
      || typeof result.mediaType !== 'string' || !/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*(?:;charset=utf-8)?$/i.test(result.mediaType)
      || typeof result.data !== 'string' && !(result.data instanceof Uint8Array)) throw new Error('Invalid editor export result.')
    const data = typeof result.data === 'string' ? new TextEncoder().encode(result.data) : new Uint8Array(result.data)
    if (data.length > 64 * 1024 * 1024) throw new Error('Editor exports are limited to 64 MiB.')
    return { kind: 'file', name: result.name, mediaType: result.mediaType, data }
  }
  documentJson(value)
  if (result.kind === 'message' && typeof result.text === 'string' && text(result.text, 65536)) return { kind: 'message', text: result.text }
  if (typeof result.summary !== 'string' || !text(result.summary, 1000)) throw new Error('Invalid editor extension result.')
  if (result.kind === 'operations') {
    if (kind !== 'transform' || context.surface !== 'document' || !Array.isArray(result.operations) || !result.operations.length || result.operations.length > 1000) throw new Error('Invalid editor extension result.')
    return { kind: 'operations', summary: result.summary, operations: structuredClone(result.operations) as DocumentOperation[] }
  } else if (result.kind === 'replace') {
    if (kind === 'transform' && context.surface !== 'markdown' || !Array.isArray(result.parts) || result.parts.length !== context.parts.length
      || result.parts.some(part => !part || typeof part !== 'object' || typeof part.id !== 'string' || typeof part.text !== 'string'
        || Object.keys(part).some(key => key !== 'id' && key !== 'text') || part.text.length > (kind === 'action' ? 65536 : 1048576))) throw new Error('The extension must address exactly the captured text passages.')
    const parts = result.parts as SelectionPart[]
    if (new Set(parts.map(part => part.id)).size !== context.parts.length || context.parts.some(part => !parts.some(value => value.id === part.id))) throw new Error('The extension must address exactly the captured text passages.')
    return { kind: 'replace', summary: result.summary, parts: structuredClone(parts) }
  }
  throw new Error('Invalid editor extension result.')
}
