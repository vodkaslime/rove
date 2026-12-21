import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, ViewPlugin, highlightSpecialChars, keymap, showDialog } from '@codemirror/view'
import { history, historyKeymap, defaultKeymap, undo, redo } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import { foldCode, foldGutter, foldedRanges } from '@codemirror/language'
import { openSearchPanel, search, gotoLine } from '@codemirror/search'
import { autocompletion, startCompletion, acceptCompletion } from '@codemirror/autocomplete'
import { sourcePhrases } from '../../src/client/source-phrases.js'
import { en } from '../../../runtime/src/i18n/en.js'
import { zh } from '../../../runtime/src/i18n/zh.js'

export function fixture(incremental: boolean, localizedChoices = false, manyChoices = false) {
  const compartment = new Compartment(), counts = { mounted: 0, destroyed: 0, requests: 0 }
  const original = 'function alpha() {\n  return "original";\n}\n\nconst bell = "\u0007";\n\nTail.\n'
  const failures: string[] = []
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: original, extensions: [
    // Optional only so the same regression can demonstrate the upstream redraw
    // before the maintained opt-in patch is installed.
    incremental && EditorView.incrementalPhrases ? EditorView.incrementalPhrases.of(true) : [],
    compartment.of(EditorState.phrases.of({ ...sourcePhrases(key => en[key]), 'Heading 2': en['Heading 2'] })), history(), javascript(), foldGutter(),
    keymap.of([...defaultKeymap, ...historyKeymap]), search({ top: true }), highlightSpecialChars(),
    autocompletion({ override: [context => { counts.requests++; return { from: context.pos, options: manyChoices
      ? Array.from({ length: 30 }, (_, index) => ({ label: `choice${String(index).padStart(2, '0')}` })) : localizedChoices
      ? [{ label: 'chosen', displayLabel: (state: EditorState) => state.phrase('Heading 2') }, { label: 'alternate', displayLabel: 'Literal choice' }]
      : [{ label: 'chosen' }, { label: 'alternate' }] } }], interactionDelay: 0 }),
    ViewPlugin.fromClass(class { constructor() { counts.mounted++ } destroy() { counts.destroyed++ } }),
    EditorView.exceptionSink.of(error => failures.push(String(error))),
    EditorView.theme({ '&': { height: '420px', width: '700px' }, '.cm-scroller': { overflow: 'auto' }, '.cm-content': { fontSize: '16px' } }),
  ] }) })
  return {
    original,
    relocate(outside: boolean) { view.dom.style.top = outside ? '1200px' : '0' },
    visibility() { return view.inView },
    localize(language: 'en' | 'zh') { const dictionary = language === 'en' ? en : zh; view.dispatch({ effects: compartment.reconfigure(EditorState.phrases.of({ ...sourcePhrases(key => dictionary[key]), 'Heading 2': dictionary['Heading 2'] })) }) },
    fold() { view.dispatch({ selection: { anchor: 0 } }); return foldCode(view) },
    search() { return openSearchPanel(view) },
    goto() { return gotoLine(view) },
    literalDialog() { showDialog(view, { label: 'Literal label', submitLabel: 'Literal submit', input: { type: 'text', value: 'untouched' } }) },
    complete() { view.dispatch({ selection: { anchor: view.state.doc.length } }); view.focus(); return startCompletion(view) },
    accept() { return acceptCompletion(view) },
    edit() { view.dispatch({ changes: { from: view.state.doc.length, insert: 'Edit.' }, userEvent: 'input.type' }) },
    undo() { return undo(view) }, redo() { return redo(view) },
    snapshot() { return { ...counts, failures, text: view.state.doc.toString(), head: view.state.selection.main.head, folds: foldedRanges(view.state).size } },
    destroy() { view.destroy() },
  }
}
