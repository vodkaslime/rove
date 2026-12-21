import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { DocumentProposal, DocumentEditReceipt } from '../shared/document-edits.js'
import { type EditorExtensionContext, type EditorExtensionResult, type RegisteredEditorExtension, EditorExtensions, extensionUnavailable } from './editor-extensions.js'

export interface ExtensionPreview {
  proposal?: DocumentProposal; before?: string; after?: string;
  accept(available: () => boolean): Promise<void>;
  undo(): Promise<void>;
  discard(): void;
}
export interface ExtensionTarget {
  context: EditorExtensionContext;
  check(): void;
  prepare(): Promise<void>;
  propose(result: EditorExtensionResult): ExtensionPreview;
}
export interface ExtensionRunState {
  phase: 'idle' | 'running' | 'ready' | 'applying' | 'accepted' | 'undone' | 'error';
  provider?: RegisteredEditorExtension; result?: EditorExtensionResult; preview?: ExtensionPreview; error?: string;
}
export type ExtensionReceipt = DocumentEditReceipt

/** One reviewed invocation; the original editor owns mutations, writes and undo. */
export class EditorExtensionRun {
  private readonly state = createSnapshotStore<ExtensionRunState>({ phase: 'idle' })
  private controller?: AbortController
  private generation = 0
  private closed = false
  private committed = false
  private readonly detach: () => void
  constructor(readonly extensions: EditorExtensions, readonly target: ExtensionTarget) {
    this.detach = extensions.subscribe(() => {
      const current = this.getSnapshot()
      if (current.provider && !extensions.has(current.provider) && !this.committed) {
        this.cancel(); this.state.set({ phase: 'error', error: extensionUnavailable })
      }
    })
  }
  subscribe = (listener: () => void) => this.state.subscribe(listener)
  getSnapshot = () => this.state.getSnapshot()
  private available(ticket: number, provider: RegisteredEditorExtension) { return !this.closed && this.generation === ticket && this.extensions.has(provider) }
  cancel() {
    this.generation++; this.controller?.abort(); this.controller = undefined
    this.getSnapshot().preview?.discard(); this.state.set({ phase: 'idle' })
  }
  async start(provider: RegisteredEditorExtension) {
    if (this.closed) throw new Error('The editor has stopped.')
    this.cancel(); this.committed = false; const ticket = this.generation, controller = this.controller = new AbortController()
    this.state.set({ phase: 'running', provider })
    try {
      if (!this.extensions.has(provider)) throw new Error(extensionUnavailable)
      await this.target.prepare()
      if (!this.available(ticket, provider)) return
      const result = await this.extensions.invoke(provider, this.target.context, controller.signal)
      if (!this.available(ticket, provider)) return
      this.target.check()
      const preview = result.kind === 'replace' || result.kind === 'operations' ? this.target.propose(result) : undefined
      if (!this.available(ticket, provider)) { preview?.discard(); return }
      this.state.set({ phase: 'ready', provider, result, preview })
    } catch (error) { if (!this.closed && ticket === this.generation) this.state.set({ phase: 'error', provider, error: error instanceof Error ? error.message : String(error) }) }
  }
  async accept() {
    const state = this.getSnapshot(), ticket = this.generation, provider = state.provider
    if (state.phase !== 'ready' || !state.preview || !provider || !this.available(ticket, provider)) throw new Error(extensionUnavailable)
    this.target.check(); this.state.set({ ...state, phase: 'applying' })
    try {
      await this.target.prepare()
      if (!this.available(ticket, provider)) throw new Error(extensionUnavailable)
      await state.preview.accept(() => this.available(ticket, provider))
      this.committed = true
      // A completed original transaction stays accepted even if its provider
      // withdraws between committing the change and returning the receipt.
      if (!this.closed) this.state.set({ ...state, phase: 'accepted' })
    } catch (error) {
      if (!this.closed && ticket === this.generation) this.state.set({ ...state, phase: 'ready', error: error instanceof Error ? error.message : String(error) })
      throw error
    }
  }
  async undo() {
    const current = this.getSnapshot()
    if (this.closed || current.phase !== 'accepted' || !current.preview) throw new Error('The document changed. Select the text again.')
    this.state.set({ ...current, phase: 'applying' })
    try { await current.preview.undo(); if (!this.closed) this.state.set({ ...current, phase: 'undone' }) }
    catch (error) { if (!this.closed) this.state.set({ ...current, error: error instanceof Error ? error.message : String(error) }); throw error }
  }
  async file() {
    const current = this.getSnapshot(), ticket = this.generation
    if (current.phase !== 'ready' || current.result?.kind !== 'file' || !current.provider) throw new Error(extensionUnavailable)
    await this.target.prepare()
    if (!this.available(ticket, current.provider)) throw new Error(extensionUnavailable)
    this.target.check(); return current.result
  }
  checkFile(file: EditorExtensionResult) {
    const current = this.getSnapshot()
    if (this.closed || current.phase !== 'ready' || current.result !== file || !current.provider || !this.extensions.has(current.provider)) throw new Error(extensionUnavailable)
    this.target.check()
  }
  dispose() { if (this.closed) return; this.closed = true; this.cancel(); this.detach() }
}
