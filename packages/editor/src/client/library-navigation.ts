import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import { libraryFilePath, markdownFile } from '../shared/markdown-library.js'
import { documentLink, type DocumentLink } from '../shared/document-links.js'

const linkOperations = new WeakSet<EditorController>()
export type LibraryNavigationTarget = DocumentLink & { passage?: { offset: number; text: string } }

/** One navigation boundary across the two existing, independently owned buffers. */
export function assertLibraryNavigation(notes: DocumentSession, editor: EditorController) {
  if (linkOperations.has(editor) || notes.getSnapshot().loading || editor.getSnapshot().busy) throw new Error('Wait for the current document operation.')
}

/** Explicit file/tab opening belongs to the selected layout pane. */
export function activateLibrarySource(notes: DocumentSession, editor: EditorController, documentId = editor.getSnapshot().documentId) {
  assertLibraryNavigation(notes, editor)
  const slot = notes.showSource()
  editor.prepareSourcePane(slot, documentId); editor.activateSourcePane(slot)
  return slot
}

export async function openLibraryLink(notes: DocumentSession, editor: EditorController, target: LibraryNavigationTarget, slot: number, otherPane = false) {
  assertLibraryNavigation(notes, editor)
  linkOperations.add(editor)
  try {
    const path = libraryFilePath(target.documentId)
    if (!path) return { mode: 'document' as const, slot: await notes.openLink(target.documentId, slot, otherPane) }
    const origin = editor.getSnapshot(), nativeId = notes.getSnapshot().current?.document.id
    const resolved = await notes.resolveLibraryLink({ from: path, href: documentLink(target) })
    if (resolved.documentId !== target.documentId || resolved.summary.id !== target.documentId || resolved.summary.path !== path) throw new Error('The linked document changed while opening. Try again.')
    if (editor.getSnapshot().documentId !== origin.documentId || editor.getSnapshot().revision !== origin.revision || notes.getSnapshot().current?.document.id !== nativeId) throw new Error('The document changed. Preview the edit again.')
    const layout = notes.getSnapshot()
    // Following a native link can reuse its existing source companion. An
    // explicit other-pane request always uses the requested destination.
    const originSlot = !otherPane && !layout.sourceSlots.includes(slot) ? layout.sourceSlots[0] ?? slot : slot
    const destination = notes.showSource(originSlot, otherPane)
    editor.prepareSourcePane(destination, origin.documentId); editor.activateSourcePane(destination)
    await editor.open(resolved.summary.path)
    const current = editor.getSnapshot()
    if (current.path !== resolved.summary.path) throw new Error(current.error || 'The file could not be opened. Your current document is retained.')
    notes.visitFile(current.path, current.text)
    // Source panes retain their original controller; no duplicate editor is created.
    return { mode: 'source' as const, slot: destination }
  } finally { linkOperations.delete(editor) }
}

export async function openLibraryDocument(notes: DocumentSession, editor: EditorController, path: string): Promise<'source' | 'document'> {
  assertLibraryNavigation(notes, editor)
  // A search can discover a new file before the background list refreshes.
  // Storage format, never membership of an older result, selects the owner.
  if (markdownFile(path)) {
    activateLibrarySource(notes, editor)
    await editor.open(path)
    const current = editor.getSnapshot()
    if (current.path !== path) throw new Error(current.error || 'The file could not be opened. Your current document is retained.')
    notes.visitFile(path, current.text)
    return 'source'
  }
  await notes.open(path)
  return 'document'
}
