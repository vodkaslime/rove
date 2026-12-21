import type { EditorController, Edit } from './controller.js'
import { selectionLimit } from '../shared/document-agent.js'

export interface SourceSelection extends Pick<Edit, 'instanceId' | 'documentId' | 'revision' | 'from' | 'to'> { path: string; text: string }
export interface SourceSelectionProposal { selection: SourceSelection; text: string; phase: 'pending' | 'accepted' | 'rejected' | 'undone'; revision?: number }

/** Source selections retain their authored Markdown. Only the selected interval
 * is sent to the Agent; acceptance uses the original buffer and undo history. */
export function captureSourceSelection(editor: EditorController): SourceSelection {
  const state = editor.getSnapshot()
  if (!state.active || state.busy || state.conflict || state.reading) throw new Error('The document changed. Select the text again.')
  if (state.language !== 'markdown') throw new Error('Selection Agent actions require a Markdown file.')
  if (state.from === state.to) throw new Error('Select text in the document before asking Agent.')
  const text = state.text.slice(state.from, state.to)
  if (text.length > selectionLimit) throw new Error('Select up to 65,536 characters in 100 text passages.')
  return { instanceId: state.instanceId, documentId: state.documentId, revision: state.revision, path: state.path, from: state.from, to: state.to, text }
}
