import { Plugin, PluginKey, type EditorState, type Transaction } from 'prosemirror-state'
import { Step } from 'prosemirror-transform'

export { replaceDocumentTransaction } from '../shared/document-replacement.js'

interface PendingChanges { revision: number; transactions: readonly Transaction[] }

/** Collect the root transaction and appended normalization steps using the public plugin API. */
export class DocumentTransactions {
  private consumed = 0
  private readonly key = new PluginKey<PendingChanges>('roveDocumentTransactions')
  readonly plugin = new Plugin<PendingChanges>({ key: this.key, state: {
    init: () => ({ revision: 0, transactions: [] }),
    apply: (transaction, previous) => transaction.docChanged ? {
      revision: previous.revision + 1,
      transactions: [...(previous.revision === this.consumed ? [] : previous.transactions), transaction],
    } : previous,
  } })
  take(state: EditorState) {
    const current = this.key.getState(state)
    if (!current || current.revision === this.consumed) return []
    this.consumed = current.revision
    return current.transactions
  }
}

/** Local panes dispatch synchronously in one renderer. Replay exact editor steps;
 * ProseMirror maps the peer selection and its own undo history through them.
 * This is not a network merge/rebase algorithm.
 */
export function replayDocumentTransactions(state: EditorState, transactions: readonly Transaction[]): Transaction | undefined {
  if (!transactions.length) return
  const before = state.schema.nodeFromJSON(transactions[0]!.before.toJSON())
  if (!state.doc.eq(before)) throw new Error('Document view revisions diverged.')
  const result = state.tr.setMeta('addToHistory', false)
  for (const transaction of transactions) for (const step of transaction.steps) result.step(Step.fromJSON(state.schema, step.toJSON()))
  const expected = state.schema.nodeFromJSON(transactions.at(-1)!.doc.toJSON())
  if (!result.doc.eq(expected)) throw new Error('Document view transactions did not reproduce their source.')
  return result
}
