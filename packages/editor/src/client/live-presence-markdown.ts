import { StateEffect, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { mapLivePeers, type LivePeer } from '../shared/live-presence.js'
import { liveCaret, livePeerColor } from './live-presence-view.js'

export const changeSourceLivePeers = StateEffect.define<readonly LivePeer[]>()
class PeerCaret extends WidgetType {
  constructor(readonly peer: LivePeer) { super() }
  eq(other: PeerCaret) { return this.peer.clientID === other.peer.clientID && this.peer.name === other.peer.name && this.peer.number === other.peer.number }
  toDOM(view: EditorView) { return liveCaret(this.peer, view.dom.ownerDocument) }
  ignoreEvent() { return true }
}
export const sourceLivePeers = StateField.define<readonly LivePeer[]>({
  create: () => [],
  update(peers, transaction) {
    if (transaction.docChanged) peers = mapLivePeers(peers, (position, association) => transaction.changes.mapPos(position, association))
    for (const effect of transaction.effects) if (effect.is(changeSourceLivePeers)) peers = effect.value
    return peers
  },
  provide: field => EditorView.decorations.from(field, peers => {
    const decorations: Range<Decoration>[] = []
    for (const peer of peers) {
      const range = peer.selection
      if (!range) continue
      const from = Math.min(range.anchor, range.head), to = Math.max(range.anchor, range.head)
      if (from < to) decorations.push(Decoration.mark({ class: 'rove-live-selection', attributes: { style: '--rove-live-color:' + livePeerColor(peer) } }).range(from, to))
      decorations.push(Decoration.widget({ widget: new PeerCaret(peer), side: 1 }).range(range.head))
    }
    return Decoration.set(decorations, true)
  }),
})
