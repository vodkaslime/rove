import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { mapLivePeers, type LivePeer } from '../shared/live-presence.js'
import { liveCaret, livePeerColor } from './live-presence-view.js'

export const nativeLivePeers = new PluginKey<readonly LivePeer[]>('roveLivePeers')
export const nativeLivePresence = createExtension(() => ({ key: 'roveLivePresence', prosemirrorPlugins: [new Plugin<readonly LivePeer[]>({
  key: nativeLivePeers,
  state: { init: () => [], apply: (transaction, peers) => transaction.getMeta(nativeLivePeers)
    ?? (transaction.docChanged ? mapLivePeers(peers, (position, association) => transaction.mapping.map(position, association)) : peers) },
  props: { decorations: state => {
    const decorations: Decoration[] = []
    for (const peer of nativeLivePeers.getState(state) ?? []) {
      const range = peer.selection
      if (!range || Math.max(range.anchor, range.head) > state.doc.content.size) continue
      const from = Math.min(range.anchor, range.head), to = Math.max(range.anchor, range.head)
      if (from < to) decorations.push(Decoration.inline(from, to, { class: 'rove-live-selection', style: '--rove-live-color:' + livePeerColor(peer) }))
      const position = TextSelection.near(state.doc.resolve(range.head)).head
      decorations.push(Decoration.widget(position, view => liveCaret(peer, view.dom.ownerDocument), {
        key: peer.clientID + ':' + peer.name + ':' + peer.number, side: 1, ignoreSelection: true,
      }))
    }
    return DecorationSet.create(state.doc, decorations)
  } },
})] }))
