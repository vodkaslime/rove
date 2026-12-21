import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { EditorController, Request } from './controller.js'
import type { DocumentSession } from './documents.js'
import { documentAgentPrompt, validateAgentResult, type DocumentAgentAction, type DocumentAgentRequest, type DocumentAgentPoll } from '../shared/document-agent.js'
import type { DocumentSelection } from './document-selection.js'
import type { DocumentOperation } from '../shared/document-edits.js'
import type { SourceSelection, SourceSelectionProposal } from './source-selection.js'

export interface DocumentAgentBridge {
  prepare(root: string): Promise<{ sessionId: string; send(prompt: string): Promise<void>; finished(): boolean; dispose(): void }>
}
export interface DocumentAgentState { id: string; documentId: string; phase: 'starting' | 'waiting' | 'ready' | 'error'; summary?: string; explanation?: string; proposalId?: string; source?: SourceSelectionProposal; error?: string }
interface SelectionTarget {
  documentId: string; title: string; parts: DocumentAgentRequest['parts']; format?: 'markdown'; editor?: EditorController;
  prepare(): Promise<void>;
  propose(replacements: DocumentAgentRequest['parts'], summary: string): Pick<DocumentAgentState, 'proposalId' | 'source'>;
}
interface Pending { target: SelectionTarget; request: DocumentAgentRequest; conversation: Awaited<ReturnType<DocumentAgentBridge['prepare']>>; timer?: ReturnType<typeof setTimeout> }
/** Owns selection work through view changes; original conversation and Host services do the work. */
export class DocumentAgentSession {
  private readonly state = createSnapshotStore<readonly DocumentAgentState[]>([])
  private readonly pending = new Map<string, Pending>()
  private readonly sourceEditors = new Map<string, EditorController>()
  private readonly work = new Set<Promise<unknown>>()
  private closed = false
  constructor(private readonly notes: DocumentSession, private readonly request: Request) {}
  getSnapshot = () => this.state.getSnapshot()
  subscribe = (listener: () => void) => this.state.subscribe(listener)
  private patch(id: string, update: Partial<DocumentAgentState>) { this.state.set(this.state.getSnapshot().map(item => item.id === id ? { ...item, ...update } : item)) }
  start(selection: DocumentSelection, action: DocumentAgentAction, instruction: string, language: string, bridge: DocumentAgentBridge, build: (replacements: DocumentAgentRequest['parts']) => DocumentOperation[]) {
    return this.startTarget({ documentId: selection.current.documentId, title: selection.current.document.title, parts: selection.spans.map(({ id, text }) => ({ id, text })),
      prepare: async () => { await this.notes.flush(selection.current.documentId); this.notes.requireDocumentTarget(selection.current) },
      propose: (replacements, summary) => {
        this.notes.requireDocumentTarget(selection.current)
        const operations = build(replacements)
        if (!operations.length) return {}
        const { instanceId, documentId, epoch, revision } = selection.current
        return { proposalId: this.notes.proposals.propose({ instanceId, documentId, epoch, revision, summary, operations }).id }
      },
    }, action, instruction, language, bridge)
  }
  startSource(editor: EditorController, selection: SourceSelection, action: DocumentAgentAction, instruction: string, language: string, bridge: DocumentAgentBridge) {
    return this.startTarget({ documentId: selection.documentId, title: selection.path.split('/').at(-1) || 'Untitled', format: 'markdown', editor,
      parts: [{ id: 'part-1', text: selection.text }], prepare: () => editor.prepareSelection(selection),
      propose: replacements => {
        editor.requireSelection(selection)
        const text = replacements[0]!.text.replace(/\r\n/g, '\n')
        return text === selection.text ? {} : { source: { selection, text, phase: 'pending' } }
      },
    }, action, instruction, language, bridge)
  }
  private startTarget(target: SelectionTarget, action: DocumentAgentAction, instruction: string, language: string, bridge: DocumentAgentBridge) {
    if (this.closed) return Promise.reject(new Error('The editor has stopped.'))
    const previous = this.getSnapshot().find(item => item.documentId === target.documentId)
    if (previous && (['starting', 'waiting'].includes(previous.phase) || previous.source?.phase === 'pending')) return Promise.reject(new Error('Finish or dismiss the current selection request first.'))
    if (previous) this.sourceEditors.delete(previous.id)
    const id = crypto.randomUUID(), state: DocumentAgentState = { id, documentId: target.documentId, phase: 'starting' }
    this.state.set([...this.getSnapshot().filter(item => item.documentId !== state.documentId), state])
    const work = (async () => {
      let registered = false
      let conversation: Pending['conversation'] | undefined
      const active = () => !this.closed && this.getSnapshot().some(item => item.id === id)
      try {
        await target.prepare()
        conversation = await bridge.prepare(this.notes.info.root)
        if (!active()) throw new Error('This selection request was dismissed.')
        await target.prepare()
        if (!active()) throw new Error('This selection request was dismissed.')
        const request: DocumentAgentRequest = { id, sessionId: conversation.sessionId, action, instruction, language, title: target.title, parts: target.parts, ...(target.format ? { format: target.format } : {}) }
        const prompt = documentAgentPrompt(request)
        await this.request('notes.agentBegin', { ...request }); registered = true
        if (!active()) throw new Error('This selection request was dismissed.')
        const pending: Pending = { target, request, conversation }; this.pending.set(id, pending)
        await conversation.send(prompt)
        if (this.closed || this.pending.get(id) !== pending) return
        this.patch(id, { phase: 'waiting' }); this.schedule(id, pending)
      } catch (error) {
        conversation?.dispose()
        this.pending.delete(id)
        if (registered) await this.request('notes.agentForget', { id }).catch(() => {})
        this.patch(id, { phase: 'error', error: error instanceof Error ? error.message : String(error) })
        throw error
      }
    })()
    this.work.add(work); return work.finally(() => this.work.delete(work))
  }
  private schedule(id: string, pending: Pending) { pending.timer = setTimeout(() => {
    const work = this.poll(id, pending); this.work.add(work); void work.finally(() => this.work.delete(work))
  }, 600) }
  private async poll(id: string, pending: Pending) {
    if (this.closed || this.pending.get(id) !== pending) return
    try {
      let result = await this.request<DocumentAgentPoll>('notes.agentPoll', { id })
      if (this.closed || this.pending.get(id) !== pending) return
      // The tool may publish between the first mailbox read and the original
      // conversation's terminal snapshot. Re-read before declaring no response.
      if (result.phase === 'waiting' && pending.conversation.finished()) {
        result = await this.request<DocumentAgentPoll>('notes.agentPoll', { id })
        if (this.closed || this.pending.get(id) !== pending) return
      }
      if (result.phase === 'waiting') {
        if (pending.conversation.finished()) throw new Error('Agent finished without a selection response. Review the conversation and try again.')
        this.schedule(id, pending); return
      }
      if (!result.result) throw new Error('Invalid document selection result.')
      validateAgentResult(pending.request, result.result)
      const { summary, explanation, replacements } = result.result
      let proposal: Pick<DocumentAgentState, 'proposalId' | 'source'> = {}
      if (pending.request.action !== 'explain') {
        await pending.target.prepare()
        if (this.closed || this.pending.get(id) !== pending) return
        proposal = pending.target.propose(replacements, summary)
        if (proposal.source && pending.target.editor) this.sourceEditors.set(id, pending.target.editor)
      }
      this.pending.delete(id); pending.conversation.dispose()
      this.patch(id, { phase: 'ready', summary, explanation, ...proposal })
      await this.request('notes.agentForget', { id }).catch(() => {})
    } catch (error) {
      if (this.closed || this.pending.get(id) !== pending) return
      this.pending.delete(id)
      pending.conversation.dispose()
      this.patch(id, { phase: 'error', error: error instanceof Error ? error.message : String(error) })
      await this.request('notes.agentForget', { id }).catch(() => {})
    }
  }
  dismiss(id: string) {
    const pending = this.pending.get(id)
    clearTimeout(pending?.timer); pending?.conversation.dispose(); this.pending.delete(id)
    this.sourceEditors.delete(id); this.state.set(this.getSnapshot().filter(item => item.id !== id))
    return this.request('notes.agentForget', { id }).catch(() => {})
  }
  async acceptSource(id: string) {
    const result = this.getSnapshot().find(item => item.id === id), proposal = result?.source, editor = this.sourceEditors.get(id)
    if (this.closed || !editor || proposal?.phase !== 'pending') throw new Error('The document changed. Select the text again.')
    await editor.prepareSelection(proposal.selection)
    if (this.closed || this.getSnapshot().find(item => item.id === id)?.source !== proposal) throw new Error('This selection request was dismissed.')
    editor.applyEdit({ ...proposal.selection, text: proposal.text })
    this.patch(id, { source: { ...proposal, phase: 'accepted', revision: editor.getSnapshot().revision } })
  }
  rejectSource(id: string) {
    const proposal = this.getSnapshot().find(item => item.id === id)?.source
    if (proposal?.phase === 'pending') { this.patch(id, { source: { ...proposal, phase: 'rejected' } }); this.sourceEditors.delete(id) }
  }
  async undoSource(id: string) {
    const proposal = this.getSnapshot().find(item => item.id === id)?.source, editor = this.sourceEditors.get(id)
    if (this.closed || !editor || proposal?.phase !== 'accepted' || proposal.revision === undefined) throw new Error('The document changed. Select the text again.')
    const target = { ...proposal.selection, revision: proposal.revision, to: proposal.selection.from + proposal.text.length, text: proposal.text }
    await editor.prepareSelection(target)
    if (this.closed || this.getSnapshot().find(item => item.id === id)?.source !== proposal || editor.getSnapshot().documentId !== target.documentId || editor.getSnapshot().reading) throw new Error('The document changed. Select the text again.')
    editor.undo(); this.patch(id, { source: { ...proposal, phase: 'undone' } }); this.sourceEditors.delete(id)
  }
  async dispose() {
    this.closed = true
    const ids = [...this.pending.keys()]
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.conversation.dispose() }
    this.pending.clear(); this.sourceEditors.clear()
    await Promise.allSettled([...this.work, ...ids.map(id => this.request('notes.agentForget', { id }))])
    this.state.set([])
  }
}
