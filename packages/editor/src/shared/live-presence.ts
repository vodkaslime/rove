export interface LiveSelection { anchor: number; head: number }
export interface LivePresenceUpdate { name: string; selection: LiveSelection | null }
export interface LivePeer extends LivePresenceUpdate { clientID: string; number: number; role: 'read' | 'write' }
export interface LivePresenceMember { clientID: string; number: number; role: 'read' | 'write'; seen: number; presence?: LivePresenceUpdate }

/** Presence labels are user-chosen text, not authenticated account identities. */
export function readLivePresence(value: unknown, length: number): LivePresenceUpdate | undefined {
  if (value === undefined) return
  const input = value as LivePresenceUpdate
  if (!input || typeof input.name !== 'string' || input.name.length > 80 || /[\x00-\x1f\x7f]/.test(input.name)
    || input.selection !== null && (!input.selection || ![input.selection.anchor, input.selection.head]
      .every(position => Number.isSafeInteger(position) && position >= 0 && position <= length)))
    throw new Error('Invalid live editing update.')
  return { name: input.name.trim(), selection: input.selection && { anchor: input.selection.anchor, head: input.selection.head } }
}

/** Map range edges inward, and a caret forward, using each editor's maintained
 * position maps. No new text or structure transformation algorithm lives here. */
export function mapLiveSelection(selection: LiveSelection | null, map: (position: number, association: number) => number): LiveSelection | null {
  if (!selection) return null
  const { anchor, head } = selection
  if (anchor === head) { const position = map(head, 1); return { anchor: position, head: position } }
  const forward = anchor < head, start = map(Math.min(anchor, head), 1), end = Math.max(start, map(Math.max(anchor, head), -1))
  return forward ? { anchor: start, head: end } : { anchor: end, head: start }
}
export function livePeers(members: Iterable<LivePresenceMember>, now = Date.now()): LivePeer[] {
  return [...members].filter(member => member.seen >= now - 15000).map(member => ({
    clientID: member.clientID, number: member.number, role: member.role,
    name: member.presence?.name ?? '', selection: member.presence?.selection ?? null,
  }))
}
export function mapLivePeers(peers: readonly LivePeer[], map: (position: number, association: number) => number): LivePeer[] {
  return peers.map(peer => ({ ...peer, selection: mapLiveSelection(peer.selection, map) }))
}
export const sameLivePeers = (a: readonly LivePeer[], b: readonly LivePeer[]) => JSON.stringify(a) === JSON.stringify(b)
