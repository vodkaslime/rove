import { isNotePath } from './files.js'

export interface DocumentViewport { blockId: string; offset: number; textOffset?: number; fraction?: number }
export interface DocumentPosition { anchor: number; head: number; scrollTop: number; version: string; viewport?: DocumentViewport }
export interface SavedDocumentView { id: string; path: string; pinned: boolean; position?: DocumentPosition; positions?: Record<string, DocumentPosition> }
export interface SavedDocumentViews { tabs: SavedDocumentView[]; selected?: string; panes?: (string | null)[]; activePane?: number; slots?: number[]; sourceSlot?: number; sourceSlots?: number[]; reading?: Record<string, boolean> }
export const documentViewLimit = 24
function validPosition(position: DocumentPosition | undefined): position is DocumentPosition {
  return !!position && Number.isSafeInteger(position.anchor) && position.anchor >= 0
    && Number.isSafeInteger(position.head) && position.head >= 0 && Number.isFinite(position.scrollTop) && position.scrollTop >= 0
    && typeof position.version === 'string'
}

function positionValue(value: DocumentPosition | undefined): DocumentPosition | undefined {
  if (!validPosition(value)) return
  const { anchor, head, scrollTop, version, viewport } = value
  const valid = viewport && typeof viewport.blockId === 'string' && viewport.blockId.length > 0 && viewport.blockId.length <= 200
    && Number.isFinite(viewport.offset) && Math.abs(viewport.offset) <= 1e6
    && (viewport.textOffset === undefined || Number.isSafeInteger(viewport.textOffset) && viewport.textOffset >= 0)
    && (viewport.fraction === undefined || Number.isFinite(viewport.fraction) && viewport.fraction >= 0 && viewport.fraction <= 1)
  return { anchor, head, scrollTop, version, ...(valid ? { viewport: { blockId: viewport.blockId, offset: viewport.offset,
    ...(viewport.textOffset !== undefined ? { textOffset: viewport.textOffset } : {}), ...(viewport.fraction !== undefined ? { fraction: viewport.fraction } : {}) } } : {}) }
}

/** Saved view metadata never substitutes for canonical files or pending recovery. */
export function validateDocumentViews(value: unknown): SavedDocumentViews | undefined {
  if (!value || typeof value !== 'object' || !Array.isArray((value as SavedDocumentViews).tabs)) return
  const record = value as SavedDocumentViews, seen = new Set<string>(), tabs: SavedDocumentView[] = []
  for (const tab of record.tabs) {
    if (!tab || typeof tab.id !== 'string' || !/^[\da-f-]{36}$/.test(tab.id) || seen.has(tab.id)
      || !isNotePath(tab.path)) continue
    const position = positionValue(tab.position)
    const positions = Object.fromEntries(['0', '1'].flatMap(slot => { const value = positionValue(tab.positions?.[slot]); return value ? [[slot, value]] : [] }))
    tabs.push({ id: tab.id, path: tab.path, pinned: tab.pinned === true, ...(validPosition(position) ? { position } : {}), ...(Object.keys(positions).length ? { positions } : {}) })
    seen.add(tab.id)
    if (tabs.length === documentViewLimit) break
  }
  const panes = Array.isArray(record.panes) && record.panes.length === 2 ? record.panes.map(id => typeof id === 'string' && seen.has(id) ? id : null) : undefined
  const slots = Array.isArray(record.slots) && record.slots.length === (panes ? 2 : 1) && new Set(record.slots).size === record.slots.length && record.slots.every(slot => slot === 0 || slot === 1) ? record.slots : undefined
  const reading = Object.fromEntries(['0', '1'].filter(slot => record.reading?.[slot] === true).map(slot => [slot, true]))
  const sourceSlot = panes && (slots ?? [0, 1]).some(slot => slot === record.sourceSlot) ? record.sourceSlot : undefined
  const sourceSlots = panes && Array.isArray(record.sourceSlots) && record.sourceSlots.length > 0 && record.sourceSlots.length <= 2 && new Set(record.sourceSlots).size === record.sourceSlots.length && record.sourceSlots.every(slot => (slots ?? [0, 1]).some(visible => visible === slot)) ? record.sourceSlots : undefined
  return { tabs, ...(tabs.some(tab => tab.id === record.selected) ? { selected: record.selected } : {}), ...(panes ? { panes, activePane: record.activePane === 1 ? 1 : 0 } : {}), ...(slots ? { slots } : {}), ...(sourceSlot !== undefined ? { sourceSlot } : {}), ...(sourceSlots ? { sourceSlots } : {}), ...(Object.keys(reading).length ? { reading } : {}) }
}
