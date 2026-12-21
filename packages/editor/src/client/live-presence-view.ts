import type { LivePeer } from '../shared/live-presence.js'

const colors = ['#7dd3fc', '#f0abfc', '#fbbf24', '#6ee7b7', '#fda4af', '#a5b4fc', '#fdba74', '#67e8f9']
export const livePeerColor = (peer: LivePeer) => colors[(peer.number - 1) % colors.length]!
export function liveCaret(peer: LivePeer, document: Document) {
  const caret = document.createElement('span'), label = document.createElement('span')
  caret.className = 'rove-live-caret'; caret.dataset.liveClient = peer.clientID
  caret.style.setProperty('--rove-live-color', livePeerColor(peer))
  caret.contentEditable = 'false'; caret.setAttribute('aria-hidden', 'true')
  // Keep decorative labels out of copied prose and DOM text extraction.
  caret.title = label.dataset.name = peer.name || '#' + peer.number
  label.className = 'rove-live-name'; caret.append(label)
  return caret
}
