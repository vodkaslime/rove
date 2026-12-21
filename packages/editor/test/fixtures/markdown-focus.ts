import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { markdownFormatToolbar } from '../../src/client/markdown-format-toolbar.js'
import { markdownFormatTransaction } from '../../src/client/markdown-format.js'
import { sourceText, fileText } from '../../src/client/source-text.js'

const views: EditorView[] = []

export function create() {
  destroy()
  for (const text of ['First draft rejected by the filesystem.', 'Independent peer selection.']) {
    const parent = document.createElement('section'); document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: text, selection: EditorSelection.cursor(text.length), extensions: [
      sourceText(text), markdown(), history(), keymap.of([...defaultKeymap, ...historyKeymap]),
      markdownFormatToolbar((kind, origin) => {
        const transaction = markdownFormatTransaction(origin.state, kind)
        if (!transaction) return false
        origin.dispatch(transaction); return true
      }, () => true, () => {}),
      EditorView.theme({ '&': { margin: '40px', minHeight: '140px' }, '.cm-content': { minHeight: '100px', font: '16px monospace' } }),
    ] }) })
    views.push(view)
  }
}

export function snapshot(index: number) {
  const view = views[index]!
  return { text: fileText(view.state), from: view.state.selection.main.from, to: view.state.selection.main.to,
    focused: view.hasFocus, selection: view.dom.ownerDocument.getSelection()?.toString() ?? '' }
}

/** Browser selection can arrive after focus but before selectionchange. */
export async function focusAndSelect(index: number) {
  const view = views[index]!
  view.contentDOM.focus()
  const range = document.createRange(); range.selectNodeContents(view.contentDOM)
  const selection = document.getSelection()!
  selection.removeAllRanges(); selection.addRange(range)
  const before = selection.toString()
  await Promise.resolve()
  return { before, afterMicrotask: selection.toString() }
}

export function destroy() {
  for (const view of views.splice(0)) { const parent = view.dom.parentElement; view.destroy(); parent?.remove() }
}
