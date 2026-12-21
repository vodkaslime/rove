import { blockToNode, docToBlocks } from '@blocknote/core'
import type { Node, Schema } from 'prosemirror-model'
import { DocumentBlockArchive } from './block-operations.js'
import { DocumentBlockConversion, toEditorBlocks } from './document-editor-blocks.js'
import { captureCommentAnchors, restoreCommentAnchors } from './document-comment-anchors.js'
import type { DocumentBlock, NoteDocument } from './document.js'

/** Original canonical conversion preserves fields outside the editor schema.
 * Each collaborative document owns its archive; there is no parallel file format. */
export class DocumentNodeCodec {
  readonly node: Node
  private archive: DocumentBlockArchive
  private conversion: DocumentBlockConversion
  constructor(document: NoteDocument, readonly schema: Schema) {
    this.archive = new DocumentBlockArchive(document.blocks)
    this.conversion = new DocumentBlockConversion(this.archive)
    const blocks = toEditorBlocks(document.blocks.length ? document.blocks : [{ id: document.id + '-empty', type: 'paragraph' }])
    const node = this.schema.node('doc', null, this.schema.node('blockGroup', null, blocks.map(block => blockToNode(block as Parameters<typeof blockToNode>[0], this.schema))))
    node.check()
    this.node = restoreCommentAnchors(node, document.comments)
    this.conversion.prime(docToBlocks(this.node) as unknown as DocumentBlock[], document.blocks)
  }
  document(node: Node, previous: NoteDocument): NoteDocument {
    const prepared = this.prepare(node, previous); prepared.commit(); return prepared.document
  }
  rememberSource(document: NoteDocument) {
    const source = new DocumentNodeCodec(document, this.schema)
    this.archive.remember(document.blocks)
    this.conversion.prime(docToBlocks(source.node) as unknown as DocumentBlock[], document.blocks)
  }
  prepare(node: Node, previous: NoteDocument) {
    node.check()
    const archive = new DocumentBlockArchive(this.archive.values()), conversion = this.conversion.fork(archive)
    archive.remember(previous.blocks)
    const blocks = conversion.convert(docToBlocks(node) as unknown as DocumentBlock[]), comments = captureCommentAnchors(node, previous.comments)
    return { document: { ...previous, blocks, ...(comments ? { comments } : {}) }, commit: () => { this.archive = archive; this.conversion = conversion } }
  }
}
