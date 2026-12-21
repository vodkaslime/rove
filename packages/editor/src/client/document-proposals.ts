import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { documentJson, editDocument, type DocumentEditRequest, type DocumentProposal, type DocumentRead } from '../shared/document-edits.js'
import { sameDocumentContent } from '../shared/document-source.js'
import type { DocumentSession } from './documents.js'

/** Pending suggestions belong to this live module, never to persisted document content. */
export class DocumentProposals {
  private readonly pending = new Map<string, DocumentProposal>()
  private readonly sizes = new Map<string, number>()
  private readonly state = createSnapshotStore<readonly DocumentProposal[]>([])
  constructor(private readonly notes: DocumentSession) {}
  getSnapshot = () => this.state.getSnapshot()
  subscribe = (listener: () => void) => this.state.subscribe(listener)
  list(id?: string) { return structuredClone([...this.pending.values()].filter(proposal => !id || proposal.target.documentId === id)) }
  propose(request: DocumentEditRequest): DocumentProposal {
    documentJson(request)
    if (!request || typeof request.summary !== 'string' || !request.summary.trim() || request.summary.length > 1000) throw new Error('Describe the proposed document changes in up to 1,000 characters.')
    const before = this.notes.requireDocumentTarget(request)
    const after = editDocument(before.document, request.operations)
    this.notes.validateIncoming({ path: before.path, version: before.version, document: after })
    if (sameDocumentContent(before.document, after)) throw new Error('This proposal does not change the document.')
    const proposal: DocumentProposal = { id: crypto.randomUUID(), target: { instanceId: before.instanceId, documentId: before.documentId, epoch: before.epoch, revision: before.revision },
      summary: request.summary.trim(), createdAt: new Date().toISOString(), before: before.document, after, operations: structuredClone(request.operations) }
    const size = new TextEncoder().encode(JSON.stringify(proposal)).length
    if (this.pending.size >= 8 || size + [...this.sizes.values()].reduce((a, b) => a + b, 0) > 64 * 1024 * 1024) throw new Error('Review or reject pending document proposals before adding more.')
    this.pending.set(proposal.id, proposal); this.sizes.set(proposal.id, size); this.emit()
    return structuredClone(proposal)
  }
  async accept(id: string, available: () => boolean = () => true) {
    const proposal = this.pending.get(id)
    if (!proposal) throw new Error('This document proposal is no longer available.')
    const receipt = await this.notes.applyDocumentProposal(proposal, () => this.pending.get(id) === proposal && available())
    this.pending.delete(id); this.sizes.delete(id); this.emit()
    return receipt
  }
  reject(id: string) {
    if (!this.pending.delete(id)) throw new Error('This document proposal is no longer available.')
    this.sizes.delete(id); this.emit()
  }
  clear() { this.pending.clear(); this.sizes.clear(); this.emit() }
  private emit() { this.state.set(this.list()) }
}

export function proposalMatches(proposal: DocumentProposal, current: DocumentRead | undefined) {
  const target = proposal.target
  return !!current && target.instanceId === current.instanceId && target.documentId === current.documentId && target.epoch === current.epoch && target.revision === current.revision
}
