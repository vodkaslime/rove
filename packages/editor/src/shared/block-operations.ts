import type { DocumentBlock } from './document.js'
import { attachmentBlockReferences, type AttachmentReference } from './attachment-library.js'

/** Keep opaque fields through ordinary delete/undo and duplicate/redo in one
 * editor lifetime. ProseMirror owns history; this map only supplies fields its
 * current schema does not represent. It is discarded with the document view.
 */
export class DocumentBlockArchive {
  private readonly blocks = new Map<string, DocumentBlock>()
  private readonly snapshots = new WeakMap<DocumentBlock, DocumentBlock>()
  private readonly resources = new Map<string, AttachmentReference>()
  private resourceError?: string
  constructor(blocks: DocumentBlock[]) { this.remember(blocks) }
  /** Inputs are immutable document snapshots, including children and provider data. */
  remember(blocks: DocumentBlock[]) {
    for (const block of blocks) {
      let snapshot = this.snapshots.get(block)
      if (!snapshot) {
        const { children, ...data } = block
        snapshot = { ...data, ...(children ? { children: [] } : {}) }
        this.snapshots.set(block, snapshot)
        // Scan each immutable block's own data once. Descendants have their own
        // identities; historic resources remain held after replacement or undo.
        try {
          for (const ref of attachmentBlockReferences([snapshot])) {
            const previous = this.resources.get(ref.path)
            if (previous) previous.blockIds = [...new Set([...previous.blockIds, ...ref.blockIds])]
            else if (this.resources.size < 10000) this.resources.set(ref.path, ref)
            else this.resourceError = 'Editing-session attachment discovery reached its limit.'
          }
        } catch { this.resourceError = 'Some editing-session attachments could not be inspected.' }
      }
      // A previously seen snapshot can return through undo after a newer value.
      this.blocks.set(block.id, snapshot)
      if (block.children) this.remember(block.children)
    }
  }
  get(id: string) { return this.blocks.get(id) }
  values() { return [...this.blocks.values()] }
  attachments() { return { references: [...this.resources.values()], error: this.resourceError } }
}

/** Keep complete block payloads while allocating new structural identities. */
export function duplicateBlocks(blocks: DocumentBlock[], id: () => string = () => crypto.randomUUID()): DocumentBlock[] {
  return structuredClone(blocks).map(block => ({ ...block, id: id(), ...(block.children ? { children: duplicateBlocks(block.children, id) } : {}) }))
}

/** Selection APIs can include a parent and its descendants as separate entries. */
export function selectedRoots(blocks: DocumentBlock[], ids: Set<string>): DocumentBlock[] {
  return blocks.flatMap(block => ids.has(block.id) ? [block] : selectedRoots(block.children ?? [], ids))
}
