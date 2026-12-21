import { acceptCompletion, autocompletion, completionStatus, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { EditorState, StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

export function fixture() {
  const queries: { context: CompletionContext; resolve(value: CompletionResult): void; reject(error: Error): void }[] = []
  const errors: string[] = []
  let aborted = 0, retired = false, staleDispatches = 0
  const source = (context: CompletionContext) => new Promise<CompletionResult>((resolve, reject) => {
    context.addEventListener('abort', () => { aborted++ })
    queries.push({ context, resolve, reject })
  })
  const extensions = [autocompletion({ override: [source, context => source(context)], activateOnTypingDelay: 200, updateSyncTime: 200 }),
    EditorView.exceptionSink.of(error => errors.push(String(error)))]
  const state = () => EditorState.create({ extensions })
  const view = new EditorView({ state: state(), parent: document.body, dispatchTransactions(transactions, origin) {
    if (retired) staleDispatches++
    origin.update(transactions)
  } })
  return {
    type() { view.dispatch({ changes: { from: 0, insert: 'a' }, selection: { anchor: 1 }, userEvent: 'input.type' }) },
    accept() { return acceptCompletion(view) },
    retire(mode: 'replace' | 'remove' | 'destroy' | 'same-editor') {
      if (mode === 'replace') view.setState(EditorState.create({ doc: 'Replacement text' }))
      else if (mode === 'remove') view.dispatch({ effects: StateEffect.reconfigure.of([]) })
      else if (mode === 'same-editor') view.setState(state())
      else view.destroy()
      retired = true
    },
    settle(index: number, reject = false) {
      if (reject) queries[index]!.reject(new Error('Retired completion failed'))
      else queries[index]!.resolve({ from: 0, filter: false, options: [{ label: 'Old document result' }] })
    },
    snapshot() { return { queries: queries.length, aborted, contextsAborted: queries.map(query => query.context.aborted), staleDispatches, errors,
      status: completionStatus(view.state), text: view.state.doc.toString() } },
    destroy() { view.destroy() },
  }
}
