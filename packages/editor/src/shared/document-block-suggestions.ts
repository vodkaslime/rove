import { validateDocument, type DocumentBlock, type NoteDocument } from './document.js'
import { documentJson, editDocument, type DocumentOperation } from './document-edits.js'
import { selectedRoots } from './block-operations.js'
import { sameDocumentContent } from './document-source.js'
import { pendingAttachments } from './document-attachments.js'

/** Full subtrees, independent of a pane's transient selection or text marks. */
export interface DocumentBlockSuggestion {
  kind: 'blocks';
  parent: string | null;
  before: DocumentBlock[];
  blocks: DocumentBlock[];
  decision?: { accepted: boolean; at: string; by: string };
}
const invalid = 'Invalid suggested block changes.'
const stale = 'The suggested blocks changed. Post a new suggestion for the current content.'
const shape = (blocks: DocumentBlock[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1,
  id: '00000000-0000-0000-0000-000000000000', title: '', createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: [], properties: {}, blocks })

function locate(blocks: DocumentBlock[], id: string, parent: string | null = null): { block: DocumentBlock; siblings: DocumentBlock[]; index: number; parent: string | null } | undefined {
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]!
    if (block.id === id) return { block, siblings: blocks, index, parent }
    const nested = locate(block.children ?? [], id, block.id)
    if (nested) return nested
  }
}
export function validateBlockSuggestion(value: unknown, draft = false): asserts value is DocumentBlockSuggestion {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(invalid)
  const suggestion = value as DocumentBlockSuggestion
  if (suggestion.kind !== 'blocks' || suggestion.parent !== null && (typeof suggestion.parent !== 'string' || !suggestion.parent || suggestion.parent.length > 200)
    || !Array.isArray(suggestion.before) || !suggestion.before.length || !Array.isArray(suggestion.blocks)) throw new Error(invalid)
  documentJson(value)
  validateDocument(shape(suggestion.before)); validateDocument(shape(suggestion.blocks))
  const pending = pendingAttachments(suggestion.blocks)
  if (!draft && pending.length) throw new Error('Finish importing suggested attachments before posting.')
  if (suggestion.decision !== undefined && (!suggestion.decision || typeof suggestion.decision.accepted !== 'boolean'
    || typeof suggestion.decision.at !== 'string' || !Number.isFinite(Date.parse(suggestion.decision.at))
    || typeof suggestion.decision.by !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(suggestion.decision.by))) throw new Error(invalid)
  if (!draft && !blockSuggestionChanged(suggestion)) throw new Error('Change the proposed blocks before posting a suggestion.')
}
export function blockSuggestionChanged(suggestion: DocumentBlockSuggestion) {
  return !sameDocumentContent(shape(suggestion.before), shape(suggestion.blocks))
}
export function captureBlockSuggestion(document: NoteDocument, ids: string[]): DocumentBlockSuggestion {
  validateDocument(document)
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !locate(document.blocks, id))) throw new Error('Select adjacent blocks before suggesting changes.')
  const roots = selectedRoots(document.blocks, new Set(ids)), first = roots[0] && locate(document.blocks, roots[0].id)
  if (!first || roots.some((block, index) => first.siblings[first.index + index] !== block)) throw new Error('Select adjacent blocks before suggesting changes.')
  return { kind: 'blocks', parent: first.parent, before: structuredClone(roots), blocks: structuredClone(roots) }
}
export function resolveBlockSuggestion(document: NoteDocument, suggestion: DocumentBlockSuggestion) {
  const first = suggestion.before[0] && locate(document.blocks, suggestion.before[0].id)
  if (!first || first.parent !== suggestion.parent) return
  const current = first.siblings.slice(first.index, first.index + suggestion.before.length)
  if (!sameDocumentContent(shape(current), shape(suggestion.before))) return
  return { parent: first.parent, after: first.siblings[first.index - 1]?.id ?? null, ids: current.map(block => block.id) }
}
/** Existing guarded proposals own publication and complete document undo. */
export function blockSuggestionOperations(document: NoteDocument, suggestion: DocumentBlockSuggestion): DocumentOperation[] {
  validateBlockSuggestion(suggestion)
  const target = resolveBlockSuggestion(document, suggestion)
  if (!target) throw new Error(stale)
  const operations: DocumentOperation[] = [{ kind: 'remove', ids: target.ids }]
  if (suggestion.blocks.length) operations.push({ kind: 'insert', blocks: suggestion.blocks, parent: target.parent, after: target.after })
  // Check collision, depth and canonical JSON limits before entering a proposal.
  editDocument(document, operations)
  return operations
}
