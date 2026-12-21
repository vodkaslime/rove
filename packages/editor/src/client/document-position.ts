import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { TextSelection } from 'prosemirror-state'
import type { NoteRecord } from '../shared/document.js'
import type { DocumentViewport } from '../shared/document-views.js'
import type { EditingView } from './document-editors.js'
import type { DocumentSession } from './documents.js'

function textNodes(block: Element) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT), nodes: Text[] = []
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (node.parentElement?.closest('.bn-inline-content') && node.parentElement.closest('.bn-block-content') === block) nodes.push(node)
  }
  return nodes
}
function textRect(node: Text, offset: number) {
  const range = document.createRange()
  range.setStart(node, Math.min(offset, node.length)); range.collapse(true)
  const rect = range.getBoundingClientRect()
  if (rect.height) return rect
  if (!node.length) return
  range.setStart(node, Math.min(offset, node.length - 1)); range.setEnd(node, Math.min(offset + 1, node.length))
  return range.getBoundingClientRect()
}

/** Anchor to visible content, independently of the editing caret and preceding media. */
export function captureDocumentViewport(area: HTMLElement, scroller: HTMLElement): DocumentViewport | undefined {
  if (scroller.scrollTop < 1) return
  const rect = scroller.getBoundingClientRect(), page = area.getBoundingClientRect()
  const search = scroller.querySelector('[data-document-search]')?.getBoundingClientRect()
  const top = Math.max(rect.top, search?.bottom ?? rect.top) + 12
  for (const y of [top, top + 20, top + 48]) for (const x of [Math.max(rect.left, page.left) + Math.min(90, rect.width / 2), rect.left + rect.width / 2]) {
    if (x >= rect.right || y >= rect.bottom) continue
    const block = document.elementsFromPoint(x, y).map(element => element.closest<HTMLElement>('.bn-block-content')).find(element => element && area.contains(element))
    const blockId = block?.closest<HTMLElement>('[data-id]')?.dataset.id
    if (!block || !blockId) continue
    const caret = document.caretRangeFromPoint(x, y), nodes = textNodes(block)
    if (caret?.startContainer.nodeType === Node.TEXT_NODE && nodes.includes(caret.startContainer as Text)) {
      let textOffset = caret.startOffset
      for (const node of nodes) { if (node === caret.startContainer) break; textOffset += node.length }
      const position = textRect(caret.startContainer as Text, caret.startOffset)
      if (position?.height) return { blockId, textOffset, offset: position.top - rect.top }
    }
    const bounds = block.getBoundingClientRect(), fraction = Math.max(0, Math.min(1, (y - bounds.top) / Math.max(1, bounds.height)))
    return { blockId, fraction, offset: bounds.top + fraction * bounds.height - rect.top }
  }
}

function viewportTop(area: HTMLElement, saved: DocumentViewport, reveal: boolean) {
  const block = area.querySelector<HTMLElement>('[data-id="' + CSS.escape(saved.blockId) + '"] .bn-block-content')
  if (reveal) for (let parent: HTMLElement | null = block ?? null; parent && parent !== area; parent = parent.parentElement)
    if (parent.matches('.bn-toggle-wrapper')) parent.querySelector<HTMLButtonElement>(':scope > .bn-toggle-button[aria-expanded="false"]')?.click()
  if (!block || !block.getClientRects().length) return
  if (saved.textOffset !== undefined) {
    let offset = saved.textOffset
    const nodes = textNodes(block)
    for (const [index, node] of nodes.entries()) {
      if (offset < node.length || index === nodes.length - 1) return textRect(node, offset)?.top
      offset -= node.length
    }
  }
  const rect = block.getBoundingClientRect()
  return rect.top + (saved.fraction ?? 0) * rect.height
}

export function useDocumentPosition(area: RefObject<HTMLDivElement | null>, notes: DocumentSession, current: NoteRecord, view: EditingView, slot: number) {
  const { editor } = view
  const navigation = useRef<((blockId?: string) => void) | undefined>(undefined)
  useLayoutEffect(() => {
    const page = area.current, scroller = page?.parentElement
    if (!page || !scroller) return
    const saved = notes.position(current.document.id, slot)
    if (!view.restored) {
      view.restored = true
      if (saved?.version === current.version) {
        view.selection = { anchor: saved.anchor, head: saved.head }; view.scrollTop = saved.scrollTop; view.viewport = saved.viewport
      }
    }
    let frame = 0, timer: ReturnType<typeof setTimeout> | undefined, ownScroll: number | undefined, typing = false, userScrollUntil = 0, revealAnchor = true
    const geometry = () => [scroller.clientWidth, scroller.clientHeight, page.getBoundingClientRect().height].join(':')
    let size = geometry()
    const ready = () => {
      const state = notes.document(current.document.id), session = notes.getSnapshot()
      return state && !state.loading && !state.organizing && !(session.pendingPane !== undefined && session.paneSlots[session.pendingPane] === slot) && editor.domElement?.isConnected
    }
    const remember = () => {
      const { anchor, head } = view.selection ?? editor.prosemirrorState.selection
      notes.rememberPosition(current.document.id, { anchor, head, scrollTop: view.scrollTop, viewport: view.viewport }, slot)
    }
    const scheduleSave = () => { clearTimeout(timer); timer = setTimeout(remember, 180) }
    const capture = () => {
      view.scrollTop = scroller.scrollTop
      const viewport = captureDocumentViewport(page, scroller)
      if (viewport || scroller.scrollTop < 1) view.viewport = viewport
      scheduleSave()
    }
    navigation.current = (blockId?: string) => {
      cancelAnimationFrame(frame); ownScroll = undefined; userScrollUntil = 0; size = geometry()
      if (blockId) {
        const viewport: DocumentViewport = { blockId, textOffset: 0, offset: 0 }
        const top = viewportTop(page, viewport, true)
        if (top !== undefined) {
          viewport.offset = Math.max(0, Math.min(scroller.clientHeight - 40, top - scroller.getBoundingClientRect().top))
          view.viewport = viewport; view.scrollTop = scroller.scrollTop; scheduleSave(); return
        }
      }
      capture()
    }
    const restore = () => {
      if (!editor.domElement?.isConnected || !scroller.clientHeight) return
      // Native typing owns caret scrolling. Do not pull it back to an older
      // reading anchor when adding a line changes the page's height.
      if ((typing || performance.now() <= userScrollUntil) && ready()) { typing = false; size = geometry(); capture(); return }
      const top = view.viewport && viewportTop(page, view.viewport, revealAnchor)
      revealAnchor = false
      const target = top !== undefined ? scroller.scrollTop + top - scroller.getBoundingClientRect().top - view.viewport!.offset : view.scrollTop
      scroller.scrollTop = Math.max(0, target); ownScroll = scroller.scrollTop; size = geometry()
      // Retain the desired content anchor while images/fonts are still loading.
      if (ready()) { view.scrollTop = scroller.scrollTop; scheduleSave() }
    }
    const scheduleRestore = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(restore) }
    const restoreSelection = () => {
      if (view.selection) {
        const doc = editor.prosemirrorState.doc, anchor = Math.min(view.selection.anchor, doc.content.size), head = Math.min(view.selection.head, doc.content.size)
        if (doc.resolve(anchor).parent.inlineContent && doc.resolve(head).parent.inlineContent)
          editor.transact(tr => tr.setSelection(TextSelection.create(tr.doc, anchor, head)).setMeta('addToHistory', false))
      }
    }
    restoreSelection()
    const mount = editor.onMount(() => { revealAnchor = true; restoreSelection(); scheduleRestore() })
    const scroll = () => {
      if (!ready()) return
      if (ownScroll !== undefined && Math.abs(scroller.scrollTop - ownScroll) < 1) { ownScroll = undefined; return }
      ownScroll = undefined
      if (!typing && performance.now() > userScrollUntil && size !== geometry()) { scheduleRestore(); return }
      cancelAnimationFrame(frame)
      size = geometry()
      capture()
    }
    const selection = editor.onSelectionChange(() => {
      if (!ready()) return
      const { anchor, head } = editor.prosemirrorState.selection
      view.selection = { anchor, head }; scheduleSave()
    })
    const observer = new ResizeObserver(() => { if (size !== geometry()) scheduleRestore() })
    const change = editor.onChange(() => { if (editor.isFocused() && editor.isEditable) { typing = true; scheduleRestore() } })
    const userScroll = () => { userScrollUntil = performance.now() + 250; cancelAnimationFrame(frame); ownScroll = undefined }
    const pointer = () => { userScroll(); size = geometry(); if (ready()) capture() }
    const key = (event: KeyboardEvent) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) userScroll() }
    const toggle = (event: MouseEvent) => { if (event.target instanceof Element && event.target.closest('.bn-toggle-button')) { userScroll(); scheduleRestore() } }
    observer.observe(page); observer.observe(scroller)
    scroller.addEventListener('scroll', scroll, { passive: true })
    scroller.addEventListener('wheel', userScroll, { passive: true }); scroller.addEventListener('touchmove', userScroll, { passive: true }); scroller.addEventListener('keydown', key)
    scroller.addEventListener('click', toggle)
    scroller.addEventListener('pointerdown', pointer, { capture: true })
    scheduleRestore()
    return () => { navigation.current = undefined; cancelAnimationFrame(frame); clearTimeout(timer); observer.disconnect(); scroller.removeEventListener('scroll', scroll); scroller.removeEventListener('wheel', userScroll); scroller.removeEventListener('touchmove', userScroll); scroller.removeEventListener('keydown', key); scroller.removeEventListener('click', toggle); scroller.removeEventListener('pointerdown', pointer, true); selection(); mount(); change(); remember() }
  }, [editor, notes, view, current.document.id, slot])
  useEffect(() => {
    const { anchor, head } = view.selection ?? editor.prosemirrorState.selection
    notes.rememberPosition(current.document.id, { anchor, head, scrollTop: view.scrollTop, viewport: view.viewport }, slot)
  }, [current.version, current.document.id, editor, notes, view, slot])
  return useCallback((blockId?: string) => navigation.current?.(blockId), [])
}
