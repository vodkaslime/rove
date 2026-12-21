export { renderDocumentFile, importMarkdown, previewDocumentImport } from '../../src/client/document-transfer.js'
export { resolveMarkdownTransclusion } from '../../src/shared/markdown-transclusion.js'
export { markdownSummary } from '../../src/shared/markdown-library.js'
export { markdownAnchors, markdownPassage } from '../../src/shared/markdown-links.js'
export { importedTransferTargets, markdownTransferConversion, nativeTransferConversion } from '../../src/client/content-transfer-conversion.js'
export { DocumentSession } from '../../src/client/documents.js'
export { parseMarkdownReference } from '../../src/client/markdown-parse.js'
export { markdownTransferSelection, captureTransferredMarkdown } from '../../src/shared/markdown-source-transfer.js'
export { markdownToHTML } from '@blocknote/core'
export { markdownSourceTables } from '../../src/shared/markdown-table-layout.js'
export { tableColumnWeights } from '../../src/shared/markdown-tables.js'

import { BlockNoteEditor, selectedFragmentToHTML } from '@blocknote/core'
import { AllSelection } from 'prosemirror-state'
import type { DocumentBlock } from '../../src/shared/document.js'
import { documentSchema, toEditorBlocks } from '../../src/client/document-blocks.js'
import { parseMarkdownReference } from '../../src/client/markdown-parse.js'

/** Exercise the maintained internal clipboard serializer and native paste path. */
export function nativeClipboardRoundTrip(blocks: DocumentBlock[]) {
  const schema = documentSchema(), sourceHost = document.createElement('div'), targetHost = document.createElement('div')
  const source = BlockNoteEditor.create({ schema, initialContent: toEditorBlocks(blocks) as typeof schema.PartialBlock[] })
  const target = BlockNoteEditor.create({ schema })
  document.body.append(sourceHost, targetHost)
  try {
    source.mount(sourceHost); target.mount(targetHost)
    source.prosemirrorView.dispatch(source.prosemirrorState.tr.setSelection(new AllSelection(source.prosemirrorState.doc)))
    const clipboard = selectedFragmentToHTML(source.prosemirrorView, source)
    target.setTextCursorPosition(target.document[0]!, 'start')
    target.pasteHTML(clipboard.clipboardHTML, true)
    return { before: source.document, after: target.document, clipboard }
  } finally { source.unmount(); target.unmount(); sourceHost.remove(); targetHost.remove() }
}

/** Mount the original preview editor so importer properties and displayed
 * numbering are checked independently, without writing a source document. */
export function previewListNumbers(source: string) {
  const schema = documentSchema(), element = document.createElement('div')
  const editor = BlockNoteEditor.create({ schema, initialContent: toEditorBlocks(parseMarkdownReference(source)) as typeof schema.PartialBlock[] })
  document.body.append(element)
  try {
    editor.mount(element); editor.isEditable = false
    return [...element.querySelectorAll('[data-content-type="numberedListItem"]')].map(node => node.getAttribute('data-index'))
  } finally { editor.unmount(); element.remove() }
}
