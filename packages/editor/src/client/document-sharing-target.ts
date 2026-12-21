import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import { DocumentEditors } from './document-editors.js'

export const sharingTargetChanged = 'The document changed. Refresh the sharing review before continuing.'
export interface DocumentSharingTarget {
  path: string;
  prepare(): Promise<{ path: string; fileVersion: string; check(): void }>;
  connect(): Promise<void>;
}

/** Bind sharing to the original buffer identity; original owners flush and join.
 * Opening a sharing review does not replace or publish an uncertain draft. */
export function documentSharingTarget(editor: EditorController & { documents: DocumentSession }, source: boolean, language: string): DocumentSharingTarget | undefined {
  const notes = editor.documents
  if (source) {
    const initial = editor.getSnapshot()
    if (!initial.path || initial.language !== 'markdown') return
    const current = () => {
      const state = editor.getSnapshot()
      if (!state.active || state.documentId !== initial.documentId || state.path !== initial.path || state.busy || state.conflict || state.error || editor.hasAttachmentImports() || state.liveEditing?.error) throw new Error(sharingTargetChanged)
      return state
    }
    return { path: initial.path, prepare: async () => {
      current(); await editor.flushDocument(initial.documentId)
      const captured = current(), version = editor.recoveryDraft().version
      if (captured.dirty || !version) throw new Error(sharingTargetChanged)
      return { path: captured.path, fileVersion: version, check: () => {
        const state = current()
        if (state.dirty || state.revision !== captured.revision || editor.recoveryDraft().version !== version) throw new Error(sharingTargetChanged)
      } }
    }, connect: async () => { const state = current(); if (!state.liveEditing) await editor.joinLiveText('write') } }
  }
  const initial = notes.getSnapshot().current
  if (!initial) return
  const current = () => {
    const state = notes.document(initial.document.id)
    if (!state || state.current.path !== initial.path || state.loading || state.organizing || state.uploading || state.conflict || state.error || state.liveEditing?.error || notes.getSnapshot().sourceDrafts[initial.document.id]) throw new Error(sharingTargetChanged)
    return state
  }
  return { path: initial.path, prepare: async () => {
    current(); await notes.flush(initial.document.id)
    const captured = current()
    if (captured.dirty) throw new Error(sharingTargetChanged)
    return { path: initial.path, fileVersion: captured.current.version, check: () => {
      const state = current()
      if (state.dirty || state.epoch !== captured.epoch || state.revision !== captured.revision || state.current.version !== captured.current.version) throw new Error(sharingTargetChanged)
    } }
  }, connect: async () => { if (!current().liveEditing) await DocumentEditors.for(notes).joinLive(initial.document.id, 'write', language) } }
}
