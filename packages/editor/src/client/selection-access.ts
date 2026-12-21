import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import type { DocumentEditor } from './document-blocks.js'
import type { EditorSelection } from '../shared/editor-selection.js'
import { libraryFilePath } from '../shared/markdown-library.js'
import { documentJson } from '../shared/document-edits.js'
import { textSelectionSpans } from './document-selection.js'
import { captureSourceSelection } from './source-selection.js'
import { markdownExtensionTarget, nativeExtensionTarget } from './editor-extension-target.js'
import { extensionUnavailable } from './editor-extensions.js'
import type { ExtensionTarget } from './editor-extension-run.js'

type SelectionOwner = EditorController & { documents: DocumentSession }
export type NativeSelectionView = (documentId: string, epoch: number, slot: number) => DocumentEditor | undefined
const changed = 'The document changed. Open the extension again.'

function surface(notes: DocumentSession) {
  const navigation = notes.getSnapshot().navigation
  return navigation.surface === 'source' || navigation.surface === undefined && !!libraryFilePath(navigation.trail[navigation.cursor] ?? '') ? 'markdown' : 'document'
}

/** Reads the retained editor model without creating a view or changing selection. */
export function readEditorSelection(editor: SelectionOwner, view: NativeSelectionView): EditorSelection | null {
  const source = editor.getSnapshot(), notes = editor.documents, state = notes.getSnapshot()
  if (!source.active) throw new Error('The editor has stopped.')
  if (source.busy || state.loading) return null
  if (surface(notes) === 'markdown') {
    if (source.reading || source.language !== 'markdown' || source.from === source.to || source.conflict) return null
    const { text, ...selection } = captureSourceSelection(editor)
    return { editorId: source.id, workspaceId: source.workspaceId, surface: 'markdown', ...selection,
      parts: [{ id: 'part-1', text }] }
  }
  if (!state.current || state.conflict) return null
  const current = notes.readDocument(), slot = state.paneSlots[state.activePane]!, native = view(current.documentId, current.epoch, slot)
  if (state.reading[slot] || !native || native.prosemirrorState.selection.empty) return null
  const selected = native.prosemirrorState
  let parts: EditorSelection['parts']
  try { parts = textSelectionSpans(selected).map(({ id, text }) => ({ id, text })) }
  catch (error) { if (error instanceof Error && error.message === 'Select text in the document before asking Agent.') return null; throw error }
  return { editorId: current.editorId, workspaceId: current.workspaceId, surface: 'document', instanceId: current.instanceId,
    documentId: current.documentId, epoch: current.epoch, revision: current.revision, path: current.path,
    slot, from: selected.selection.from, to: selected.selection.to, parts }
}

/** Capture the existing action target; the normal extension owner performs all work. */
export function selectionActionTarget(editor: SelectionOwner, view: NativeSelectionView, expected: EditorSelection, actionId: string, language: string, theme: 'dark' | 'light') {
  documentJson(expected)
  const current = readEditorSelection(editor, view)
  if (!expected || !current || ['editorId', 'workspaceId', 'instanceId', 'documentId', 'revision', 'path', 'surface', 'from', 'to'].some(key => current[key as keyof EditorSelection] !== expected[key as keyof EditorSelection])
    || current.surface === 'document' && (expected.surface !== 'document' || current.epoch !== expected.epoch || current.slot !== expected.slot)
    || !Array.isArray(expected.parts) || current.parts.length !== expected.parts.length || current.parts.some((part, index) => part.id !== expected.parts[index]?.id || part.text !== expected.parts[index]?.text)) throw new Error(changed)
  const notes = editor.documents, provider = notes.extensions.get(current.workspaceId, actionId)
  if (!provider || provider.kind !== 'action' || !provider.surfaces.includes(current.surface)) throw new Error(extensionUnavailable)
  const target = current.surface === 'markdown' ? markdownExtensionTarget(editor, 'action', language, theme)
    : nativeExtensionTarget(notes, 'action', language, theme, view(current.documentId, current.epoch, current.slot))
  const checkSurface = () => {
    const state = notes.getSnapshot()
    if (!editor.getSnapshot().active || surface(notes) !== current.surface || current.surface === 'document' && state.paneSlots[state.activePane] !== current.slot) throw new Error(changed)
  }
  const guarded: ExtensionTarget = { ...target,
    check() { checkSurface(); target.check() },
    async prepare() { checkSurface(); await target.prepare(); checkSurface() },
    propose(result) {
      checkSurface(); const preview = target.propose(result)
      return { ...preview,
        accept: available => preview.accept(() => { checkSurface(); return available() }),
        async undo() { checkSurface(); await preview.undo() },
      }
    },
  }
  return { editor, target: guarded, provider }
}
