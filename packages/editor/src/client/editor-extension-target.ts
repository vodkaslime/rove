import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import { captureDocumentSelection, selectionOperations } from './document-selection.js'
import { captureSourceSelection, type SourceSelection } from './source-selection.js'
import type { DocumentEditor } from './document-blocks.js'
import type { EditorExtensionKind } from './editor-extensions.js'
import type { ExtensionTarget, ExtensionReceipt } from './editor-extension-run.js'
import { fileText } from './source-text.js'
import { hasPendingAttachments } from '../shared/document-attachments.js'

export function nativeExtensionTarget(notes: DocumentSession, kind: EditorExtensionKind, language: string, theme: 'dark' | 'light', editor?: DocumentEditor): ExtensionTarget {
  const state = notes.getSnapshot(), current = notes.readDocument(), slot = state.paneSlots[state.activePane]!
  const selection = kind === 'action' && editor ? captureDocumentSelection(notes, current.documentId, editor) : undefined
  if (kind === 'action' && !selection) throw new Error('Select text before using an editor extension.')
  const check = () => {
    const latest = notes.readDocument(current.documentId), snapshot = notes.getSnapshot()
    if (snapshot.documents[current.documentId]?.uploading || hasPendingAttachments(latest.document.blocks)) throw new Error('Wait for attachments to finish uploading before exporting.')
    if (snapshot.current?.document.id !== current.documentId || latest.instanceId !== current.instanceId || latest.epoch !== current.epoch || latest.revision !== current.revision
      || latest.conflict || kind !== 'exporter' && !notes.canEditModuleBlock(current.documentId, current.epoch, slot)) throw new Error('The document changed. Open the extension again.')
  }
  check()
  return {
    context: { workspaceId: notes.info.workspaceId, editorId: current.editorId, documentId: current.documentId, root: notes.info.root, path: current.path,
      title: current.document.title, language, theme, surface: 'document', parts: selection ? selection.spans.map(({ id, text }) => ({ id, text })) : [],
      ...(kind === 'action' ? {} : { document: current.document }) },
    check,
    async prepare() { check(); await notes.flush(current.documentId); await notes.reviewExternal(current.documentId); check() },
    propose(result) {
      check()
      const operations = result.kind === 'operations' ? result.operations : result.kind === 'replace' && selection ? selectionOperations(selection, result.parts) : undefined
      if (!operations || result.kind !== 'replace' && result.kind !== 'operations') throw new Error('Invalid editor extension result.')
      const proposal = notes.proposals.propose({ ...current, summary: result.summary, operations })
      let receipt: ExtensionReceipt | undefined
      return { proposal,
        async accept(available) { check(); receipt = await notes.proposals.accept(proposal.id, () => { check(); return available() }) },
        async undo() {
          if (!receipt) throw new Error('The document changed. Open the extension again.')
          await notes.flush(current.documentId)
          await notes.undoDocumentEdit(receipt, () => notes.getSnapshot().current?.document.id === current.documentId && notes.canEditModuleBlock(current.documentId, current.epoch, slot))
        },
        discard() { if (!receipt && notes.proposals.list().some(item => item.id === proposal.id)) notes.proposals.reject(proposal.id) },
      }
    },
  }
}

export function markdownExtensionTarget(editor: EditorController, kind: EditorExtensionKind, language: string, theme: 'dark' | 'light'): ExtensionTarget {
  const state = editor.getSnapshot()
  if (state.language !== 'markdown') throw new Error('Open a Markdown file before using this extension.')
  const selection: SourceSelection = kind === 'action' ? captureSourceSelection(editor) : { instanceId: state.instanceId, documentId: state.documentId, revision: state.revision, path: state.path, from: 0, to: state.text.length, text: state.text }
  const raw = fileText(editor.requireSelection(selection).state)
  const check = () => {
    editor.requireSelection(selection)
    if (editor.getSnapshot().documentId !== selection.documentId || kind !== 'exporter' && editor.getSnapshot().reading || editor.hasAttachmentImports()) throw new Error('The document changed. Open the extension again.')
  }
  check()
  return {
    context: { workspaceId: state.workspaceId, editorId: state.id, documentId: state.documentId, root: state.root, path: state.path,
      title: state.path.split('/').at(-1) ?? '', language, theme, surface: 'markdown', parts: kind === 'exporter' ? [] : [{ id: 'part-1', text: kind === 'action' ? selection.text : raw }],
      ...(kind === 'action' ? {} : { source: raw }) },
    check,
    async prepare() { check(); await editor.prepareSelection(selection); check() },
    propose(result) {
      check()
      if (result.kind !== 'replace' || result.parts.length !== 1) throw new Error('Invalid editor extension result.')
      const text = result.parts[0]!.text, before = kind === 'action' ? selection.text : raw
      if (text === before) throw new Error('This proposal does not change the document.')
      let revision: number | undefined
      return { before, after: text,
        async accept(available) {
          await editor.prepareSelection(selection); check()
          if (!available()) throw new Error('This editor extension is no longer available.')
          if (kind === 'action') editor.applyEdit({ ...selection, text })
          else editor.applySourceTransform(selection, text)
          revision = editor.getSnapshot().revision
        },
        async undo() {
          const current = editor.getSnapshot()
          if (revision === undefined || current.reading || current.documentId !== selection.documentId || current.revision !== revision) throw new Error('The document changed. Open the extension again.')
          await editor.prepareSelection({ ...current, path: selection.path, from: 0, to: current.text.length, text: current.text })
          if (editor.getSnapshot().reading || editor.getSnapshot().documentId !== selection.documentId || editor.getSnapshot().revision !== revision) throw new Error('The document changed. Open the extension again.')
          editor.undo()
        },
        discard() {},
      }
    },
  }
}

export function downloadExtensionFile(file: { data: string | Uint8Array; name: string; mediaType: string }) {
  const data = typeof file.data === 'string' ? new TextEncoder().encode(file.data) : new Uint8Array(file.data)
  const url = URL.createObjectURL(new Blob([data], { type: file.mediaType })), anchor = document.createElement('a')
  anchor.href = url; anchor.download = file.name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
