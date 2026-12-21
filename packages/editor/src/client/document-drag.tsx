import { useEffect, useMemo, useRef, useSyncExternalStore, type DragEvent as ReactDragEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { TextSelection } from 'prosemirror-state'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { Translate } from '@rove/runtime/i18n'
import type { DocumentEditTarget, DocumentRead } from '../shared/document-edits.js'
import type { DocumentBlock, NoteSummary } from '../shared/document.js'
import type { EditorController } from './controller.js'
import { prepareContentTransfer, type PreparedContentTransfer } from './content-transfer-preparation.js'
import { transferPositionRequest, type TransferPosition } from './transfer-position-picker.js'
import { libraryFileId } from '../shared/markdown-library.js'
import { captureMarkdownTransfer, type MarkdownTransferTarget } from './content-transfer-target.js'
import { nativeTransferPassages, type NativeTransferPassage } from '../shared/document-transfer-position.js'
import { findDocumentBlock } from '../shared/document-attachments.js'
import { columnType } from '../shared/document-columns.js'
import { selectedRoots } from '../shared/block-operations.js'
import type { DocumentSession, DocumentDropResult } from './documents.js'
import type { DocumentEditor } from './document-blocks.js'
import { FileError } from './file-error.js'
import { DocumentEditors } from './document-editors.js'
import type { BlockTransferStatus } from '../shared/document-block-transfer.js'
import { documentDragBridge } from './document-drag-bridge.js'
import { externalTransferOrigin } from './content-transfer-origin.js'
import css from './document-drag.module.css'

const mime = 'application/x-rove-document-blocks'
interface Canvas { editor: DocumentEditor; id: string; epoch: number; slot: number; area: HTMLElement }
interface NativeDrag { token: string; canvas: Canvas; source: DocumentEditTarget; ids: string[] }
interface SourceSurface { area: HTMLElement; editor: EditorController; slot?: number }
interface SourceDrag { token: string; surface: SourceSurface; capture: ReturnType<typeof captureMarkdownTransfer> }
interface ExternalDrag { token: string; external: { source: DocumentRead | MarkdownTransferTarget; ids: string[] } }
type Drag = NativeDrag | SourceDrag | ExternalDrag
export interface LibraryTransfer { source: DocumentRead | MarkdownTransferTarget; ids?: string[]; kind: 'copy' | 'move'; initialDestination: NoteSummary; initialPosition?: TransferPosition; initialVersion?: string; checkAvailable(): void }
interface Library { area: HTMLElement; resolve(target: Element): NoteSummary | undefined; review(value: LibraryTransfer): void }
interface LibraryLanding { library: Library; target: NoteSummary; element: HTMLElement; copy: boolean; left: number; top: number }
interface NativeLanding { canvas: Canvas; position: { parent?: string; after?: string | null }; reviewPosition: TransferPosition; left: number; top: number; width: number; copy: boolean }
interface MarkdownLanding { surface: SourceSurface; point: NonNullable<ReturnType<EditorController['markdownDropPoint']>>; left: number; top: number; width: number; copy: boolean }
interface SelectionLanding { surface: SourceSurface; selection: NonNullable<ReturnType<EditorController['sourceDropPoint']>>; left: number; top: number; width: number; copy: boolean }
type Landing = NativeLanding | MarkdownLanding | SelectionLanding
interface Notice { busy: boolean; result?: Extract<DocumentDropResult, { kind: 'transfer' }>; unchanged?: boolean; error?: string }
interface DragState { landing?: Landing; libraryLanding?: LibraryLanding; notice?: Notice }
const owners = new WeakMap<DocumentSession, DocumentDrag>()
let origin: DocumentDrag | undefined
const passageCache = new WeakMap<DocumentBlock[], Map<string, NativeTransferPassage>>()
const targetOf = ({ instanceId, documentId, epoch, revision }: DocumentEditTarget): DocumentEditTarget => ({ instanceId, documentId, epoch, revision })
const eventElement = (target: EventTarget | null) => target instanceof Element ? target : target instanceof Node ? target.parentElement : null

/** Only a captured selection with a live original owner can move source data.
 * The payload is an opaque token, never serialized replacement document content. */
class DocumentDrag {
  private readonly state = createSnapshotStore<DragState>({})
  readonly subscribe = this.state.subscribe
  readonly getSnapshot = this.state.getSnapshot
  private readonly canvases = new Set<Canvas>()
  private readonly sources = new Set<SourceSurface>()
  private readonly sourceHistory = new Map<EditorController, () => void>()
  private readonly libraries = new Set<Library>()
  private readonly events = new AbortController()
  private drag?: Drag
  private libraryReveal?: () => void
  private stopped = false
  private review?: (value: LibraryTransfer) => void
  private pointer?: { x: number; y: number; copy: boolean }
  private frame?: number
  private focus?: { slot: number; target: DocumentEditTarget; block: string }
  private focusFrame?: number
  constructor(private readonly notes: DocumentSession) {
    const history = this.state.subscribe(() => { for (const editor of this.sourceHistory.keys()) editor.refreshTransferHistory() })
    const stop = () => { this.stopped = true; this.cancel(); history(); for (const release of this.sourceHistory.values()) release(); this.sourceHistory.clear(); this.focus = undefined; if (this.focusFrame !== undefined) cancelAnimationFrame(this.focusFrame); this.events.abort(); this.canvases.clear(); this.sources.clear(); this.libraries.clear(); owners.delete(notes) }
    notes.retainTransferPreparation(stop)
    window.addEventListener('dragover', this.over, { capture: true, signal: this.events.signal })
    // Window capture precedes upstream document-capture source deletion. A
    // refused/cancelled Rove drop must never fall through as an HTML move.
    window.addEventListener('drop', this.drop, { capture: true, signal: this.events.signal })
    window.addEventListener('dragend', () => this.cancel(false), { signal: this.events.signal })
    window.addEventListener('dragleave', event => {
      if (!this.drag && event.relatedTarget === null && (event.clientX <= 0 || event.clientY <= 0 || event.clientX >= innerWidth || event.clientY >= innerHeight)) this.cancel()
    }, { signal: this.events.signal })
    window.addEventListener('keydown', this.key, { capture: true, signal: this.events.signal })
  }
  register(canvas: Canvas) {
    this.canvases.add(canvas)
    this.scheduleFocus()
    return () => {
      this.canvases.delete(canvas)
      const landing = this.getSnapshot().landing
      if (this.drag && 'canvas' in this.drag && this.drag.canvas === canvas || landing && 'canvas' in landing && landing.canvas === canvas) this.cancel()
    }
  }
  registerReview(review: (value: LibraryTransfer) => void) {
    this.review = review
    return () => { if (this.review === review) this.review = undefined }
  }
  registerLibrary(library: Library) {
    this.libraries.add(library)
    return () => { this.libraries.delete(library); if (this.getSnapshot().libraryLanding?.library === library) this.cancel() }
  }
  registerSource(surface: SourceSurface) {
    this.sources.add(surface)
    DocumentEditors.for(this.notes).includeSource(surface.editor)
    if (!this.sourceHistory.has(surface.editor)) this.sourceHistory.set(surface.editor, surface.editor.coordinateTransferHistory({
      available: (id, redo) => !this.stopped && !this.getSnapshot().notice?.busy && !!DocumentEditors.for(this.notes).transferHistory(id, redo),
      run: (id, redo) => this.replay(redo ? 'redo' : 'undo', DocumentEditors.for(this.notes).transferHistory(id, redo)),
    }))
    const start = (event: DragEvent) => {
      // Chromium can dispatch a real selection drag from a Text node.
      if (!eventElement(event.target)?.closest('.cm-content[contenteditable=true]') || !event.dataTransfer?.types.includes('text/plain')) return
      // Ordinary source-editor and file drags retain their upstream behavior.
      if ((surface.slot === undefined ? surface.editor.getSnapshot() : surface.editor.getPaneSnapshot(surface.slot)).language !== 'markdown') return
      try {
        const capture = captureMarkdownTransfer(surface.editor, surface.slot)
        if (this.stopped || this.getSnapshot().notice?.busy) { event.preventDefault(); return }
        this.cancel(); this.drag = { token: crypto.randomUUID(), surface, capture }; origin = this
        event.dataTransfer.setData(mime, this.drag.token); event.dataTransfer.effectAllowed = 'copyMove'; this.offerDrag(this.drag)
      } catch { /* Non-selection drags are not document transfers. */ }
    }
    surface.area.addEventListener('dragstart', start)
    return () => {
      surface.area.removeEventListener('dragstart', start); this.sources.delete(surface)
      const landing = this.getSnapshot().landing
      if (this.drag && 'surface' in this.drag && this.drag.surface === surface || landing && 'surface' in landing && landing.surface === surface) this.cancel()
    }
  }
  private checkDrag(drag: Drag) {
    if (this.stopped) throw new Error('The document changed. Preview the transfer again.')
    if ('external' in drag) { externalTransferOrigin(drag.external.source)!.check(); return }
    if ('surface' in drag) {
      if (!this.sources.has(drag.surface) || !drag.surface.area.isConnected) throw new Error('The document changed. Preview the transfer again.')
      drag.capture.check()
    } else {
      // Pointer feedback needs only the original buffer identity/version. Do not
      // clone a potentially long document for every dragover event.
      const current = this.notes.document(drag.source.documentId)
      if (!current || !this.live(drag.canvas) || current.epoch !== drag.source.epoch || current.revision !== drag.source.revision || current.conflict)
        throw new Error('The document changed. Preview the transfer again.')
    }
  }
  private sameSource(target: EventTarget | null, canvas?: Canvas) {
    return this.drag && ('canvas' in this.drag ? canvas === this.drag.canvas : 'surface' in this.drag && target instanceof Node && this.drag.surface.area.contains(target))
  }
  private libraryAt(target: EventTarget | null, copy: boolean): LibraryLanding | undefined {
    const element = eventElement(target)?.closest<HTMLElement>('[data-document-drop-path]')
    if (!element || !element.getClientRects().length) return
    for (const library of this.libraries) {
      if (!library.area.isConnected || library.area.hidden || !library.area.contains(element)) continue
      const destination = library.resolve(element)
      const path = this.drag && ('canvas' in this.drag ? this.notes.document(this.drag.source.documentId)?.current.path : 'surface' in this.drag ? this.drag.capture.path : this.drag.external.source.path)
      if (destination && destination.path !== path) {
        const box = element.getBoundingClientRect()
        return { library, target: destination, element, copy, left: box.left, top: Math.max(4, box.top - 26) }
      }
    }
  }
  private showLibrary(landing?: LibraryLanding) {
    const previous = this.getSnapshot().libraryLanding
    if (previous?.element === landing?.element && previous?.copy === landing?.copy && previous?.target.id === landing?.target.id && previous?.left === landing?.left && previous?.top === landing?.top) return
    previous?.element.removeAttribute('data-document-drop')
    if (landing) landing.element.setAttribute('data-document-drop', landing.copy ? 'copy' : 'move')
    this.state.set({ ...this.getSnapshot(), libraryLanding: landing })
  }
  private live(canvas: Canvas) {
    return !this.stopped && this.canvases.has(canvas) && canvas.editor.domElement?.isConnected
      && this.notes.getSnapshot().paneSlots.some((slot, index) => slot === canvas.slot && this.notes.getSnapshot().panes[index] === canvas.id)
      && this.notes.document(canvas.id)?.epoch === canvas.epoch && !this.notes.getSnapshot().reading[canvas.slot]
  }
  start(editor: DocumentEditor, event: ReactDragEvent) {
    const canvas = [...this.canvases].find(canvas => canvas.editor === editor)
    if (!event.dataTransfer.types.includes('blocknote/html')) return
    if (!canvas || !this.live(canvas) || !editor.isEditable || this.getSnapshot().notice?.busy) { event.preventDefault(); this.cancel(); return }
    try {
      const source = this.notes.readDocument(canvas.id), state = editor.prosemirrorState, selected = new Set<string>()
      // The upstream handle has selected complete ProseMirror nodes. Its public
      // getSelection() includes the next sibling at a block-range end boundary.
      // Capture only nodes fully contained in the actual half-open drag range.
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, position) => {
        if (typeof node.attrs.id === 'string' && position >= state.selection.from && position + node.nodeSize <= state.selection.to) {
          selected.add(node.attrs.id); return false
        }
      })
      const ids = selectedRoots(source.document.blocks, selected).map(block => block.id)
      if (!ids.length) { event.preventDefault(); this.cancel(); return }
      this.cancel(); this.drag = { token: crypto.randomUUID(), canvas, source: targetOf(source), ids }; origin = this
      event.dataTransfer.setData(mime, this.drag.token); event.dataTransfer.effectAllowed = 'copyMove'; this.offerDrag(this.drag)
    } catch { event.preventDefault(); this.cancel() }
  }
  private offerDrag(drag: NativeDrag | SourceDrag) {
    const bridge = documentDragBridge(this.notes)
    if (!bridge) return
    let unregister = () => {}
    const release = bridge.offer(drag.token, {
      check: () => this.checkDrag(drag), retire: () => unregister(),
      prepare: async () => {
        this.checkDrag(drag); await this.notes.flushAll(); this.checkDrag(drag)
        const source = 'canvas' in drag ? this.notes.readDocument(drag.source.documentId) : await drag.capture.prepare()
        this.checkDrag(drag)
        if ('document' in source) return { source, ids: 'canvas' in drag ? drag.ids : [] }
        const { check: _check, ...saved } = source
        return { source: saved, ids: [] }
      },
    })
    unregister = this.notes.retainTransferPreparation(release)
  }
  private cancel(cancelled = true) {
    if (this.drag && !('external' in this.drag)) documentDragBridge(this.notes)?.end(this.drag.token, cancelled)
    this.showLibrary()
    this.drag = undefined; this.pointer = undefined
    const release = this.libraryReveal; this.libraryReveal = undefined; release?.()
    if (origin === this) origin = undefined
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.frame = undefined
    if (this.getSnapshot().landing) this.state.set({ ...this.getSnapshot(), landing: undefined })
  }
  private canvasAt(target: EventTarget | null, x: number, y: number) {
    if (!(target instanceof Node)) return
    return [...this.canvases].find(canvas => {
      const dom = canvas.editor.domElement
      if (!dom?.isConnected || !canvas.area.contains(target)) return false
      const box = dom.getBoundingClientRect()
      return x >= box.left && x <= box.right && y >= box.top
    })
  }
  private nativeLanding(target: EventTarget | null, x: number, y: number, copy: boolean): NativeLanding | undefined {
    const canvas = this.canvasAt(target, x, y)
    if (!canvas || this.drag && 'canvas' in this.drag && canvas === this.drag.canvas || !this.live(canvas) || !canvas.editor.isEditable || !this.notes.canEditModuleBlock(canvas.id, canvas.epoch, canvas.slot)) return
    const dom = canvas.editor.domElement
    if (!dom) return
    const blocks = this.notes.document(canvas.id)!.current.document.blocks
    let map = passageCache.get(blocks)
    if (!map) { map = new Map(nativeTransferPassages(blocks).map(row => [row.id, row])); passageCache.set(blocks, map) }
    const element = eventElement(target)?.closest<HTMLElement>('[data-id]')
    const id = element?.dataset.id, row = id && map.get(id)
    if (row && element && dom.contains(element)) {
      const content = element.querySelector<HTMLElement>('.bn-block-content') ?? element, box = content.getBoundingClientRect(), before = y < box.top + box.height / 2
      return { canvas, position: row[before ? 'before' : 'after'], reviewPosition: { mode: before ? 'before' : 'after', passage: row.id }, left: box.left, top: before ? box.top : element.getBoundingClientRect().bottom, width: box.width, copy }
    }
    // BlockNote mounts an editable placeholder in an empty column. It has no
    // canonical block ID; its real destination is the containing column.
    const columnElement = eventElement(target)?.closest<HTMLElement>('[data-rove-column][data-id]'), columnId = columnElement?.dataset.id
    const column = columnId && findDocumentBlock(blocks, columnId)
    if (columnElement && columnId && column && column.type === columnType && (id === columnId || !column.children?.length)) {
      const box = columnElement.getBoundingClientRect()
      return { canvas, position: { parent: columnId }, reviewPosition: { mode: 'inside', passage: columnId }, left: box.left + 8, top: Math.min(y, box.bottom - 8), width: Math.max(20, box.width - 16), copy }
    }
    if (element && dom.contains(element) && blocks.length) return
    const box = dom.getBoundingClientRect()
    return { canvas, position: {}, reviewPosition: { mode: 'end' }, left: box.left, top: Math.min(y, box.bottom), width: box.width, copy }
  }
  private landing(target: EventTarget | null, x: number, y: number, copy: boolean): Landing | undefined {
    const native = this.nativeLanding(target, x, y, copy)
    if (native || !(target instanceof Node)) return native
    for (const surface of this.sources) {
      if (!surface.area.isConnected || !surface.area.contains(target) || this.drag && 'surface' in this.drag && surface === this.drag.surface) continue
      try {
        const snapshot = surface.slot === undefined ? surface.editor.getSnapshot() : surface.editor.getPaneSnapshot(surface.slot)
        if (this.drag && 'surface' in this.drag && this.drag.capture.path === snapshot.path) {
          // Same-file peers share one buffer. Keep exact text and ordinary undo;
          // never send them through the two-file transfer writer.
          if (surface.editor !== this.drag.surface.editor || surface.slot === undefined || this.drag.surface.slot === undefined) continue
          const selection = surface.editor.sourceDropPoint(surface.slot, x, y)
          if (selection) return { surface, selection, left: selection.left, top: selection.top, width: 2, copy }
          continue
        }
        const point = surface.editor.markdownDropPoint(surface.slot, x, y)
        if (point) return { surface, point, left: point.left, top: point.top, width: point.width, copy }
      } catch { /* Invalid/frontmatter-conflicted source is never a landing. */ }
    }
  }
  private marked(event: DragEvent) { return !!event.dataTransfer?.types.includes(mime) && (!origin || origin === this) }
  revealLibrary(event: DragEvent, reveal: () => () => void) {
    if (origin && origin !== this || !this.marked(event) || this.getSnapshot().notice?.busy || this.libraryReveal) return
    if (!this.drag && (!event.isTrusted || !documentDragBridge(this.notes))) return
    try { if (this.drag) this.checkDrag(this.drag); this.libraryReveal = reveal() } catch { /* Stale and outside drags cannot reveal navigation. */ }
  }
  private show(landing?: Landing) {
    const previous = this.getSnapshot().landing
    const same = !previous && !landing || previous && landing && (
      'canvas' in previous && 'canvas' in landing ? previous.canvas === landing.canvas && JSON.stringify(previous.position) === JSON.stringify(landing.position)
        : 'selection' in previous && 'selection' in landing ? previous.surface === landing.surface && previous.selection.snapshot.revision === landing.selection.snapshot.revision && previous.selection.at === landing.selection.at && previous.selection.height === landing.selection.height
          : 'point' in previous && 'point' in landing && previous.surface === landing.surface && previous.point.snapshot.revision === landing.point.snapshot.revision && JSON.stringify(previous.point.position) === JSON.stringify(landing.point.position))
    if (same
      && previous?.top === landing?.top && previous?.left === landing?.left && previous?.width === landing?.width && previous?.copy === landing?.copy) return
    this.state.set({ ...this.getSnapshot(), landing })
  }
  private over = (event: DragEvent) => {
    if (!this.marked(event)) return
    const canvas = this.canvasAt(event.target, event.clientX, event.clientY)
    if (this.sameSource(event.target, canvas)) { this.pointer = undefined; this.show(); this.showLibrary(); return }
    event.preventDefault(); event.stopImmediatePropagation()
    const copy = event.ctrlKey || event.metaKey || event.altKey
    this.pointer = { x: event.clientX, y: event.clientY, copy }
    let valid = false
    try { if (!this.getSnapshot().notice?.busy && (this.drag || documentDragBridge(this.notes))) { if (this.drag) this.checkDrag(this.drag); valid = true } } catch { /* Stale drops are consumed without upstream deletion. */ }
    const library = valid ? this.libraryAt(event.target, copy) : undefined
    const landing = valid && !library ? this.landing(event.target, event.clientX, event.clientY, copy) : undefined
    event.dataTransfer!.dropEffect = landing || library ? copy ? 'copy' : 'move' : 'none'
    this.showLibrary(library)
    this.show(landing)
    if (this.frame === undefined) this.frame = requestAnimationFrame(this.scroll)
  }
  private scroll = () => {
    this.frame = undefined
    const { landing, libraryLanding } = this.getSnapshot(), point = this.pointer
    if ((!landing && !libraryLanding) || !point) return
    for (let element = (libraryLanding?.library.area ?? (landing && ('canvas' in landing ? landing.canvas.area : landing.surface.area.querySelector<HTMLElement>('.cm-scroller') ?? landing.surface.area))); element; element = element.parentElement!) {
      if (element.scrollHeight <= element.clientHeight || !/(auto|scroll)/.test(getComputedStyle(element).overflowY)) continue
      const box = element.getBoundingClientRect(), delta = point.y < box.top + 36 ? -10 : point.y > box.bottom - 36 ? 10 : 0
      if (delta) {
        element.scrollTop += delta
        const target = document.elementFromPoint(point.x, point.y)
        this.showLibrary(this.libraryAt(target, point.copy)); this.show(this.landing(target, point.x, point.y, point.copy))
      }
      break
    }
    this.frame = requestAnimationFrame(this.scroll)
  }
  private drop = (event: DragEvent) => {
    if (!this.marked(event)) return
    const canvas = this.canvasAt(event.target, event.clientX, event.clientY)
    if (this.sameSource(event.target, canvas)) { this.cancel(); return }
    event.preventDefault(); event.stopImmediatePropagation()
    const library = this.libraryAt(event.target, event.ctrlKey || event.metaKey || event.altKey)
    if (!this.drag) {
      const token = event.dataTransfer?.getData(mime), landing = this.landing(event.target, event.clientX, event.clientY, event.ctrlKey || event.metaKey || event.altKey)
      if (token && (library || landing) && !this.getSnapshot().notice?.busy) void this.dropPeer(token, library, landing)
      else this.cancel()
      return
    }
    if (library && this.drag && !('external' in this.drag) && event.dataTransfer?.getData(mime) === this.drag.token && !this.getSnapshot().notice?.busy) {
      // Native dragend also fires while asynchronous destination preparation is
      // running. Keep revealed navigation available until that check finishes.
      const drag = this.drag, release = this.libraryReveal; this.libraryReveal = undefined
      this.cancel(); this.state.set({ notice: { busy: true } })
      const check = () => this.checkDrag(drag)
      void (async () => {
        check()
        const source = 'canvas' in drag ? this.notes.readDocument(drag.source.documentId) : await drag.capture.prepare()
        check()
        if (!this.libraries.has(library.library) || library.library.resolve(library.element)?.id !== library.target.id) throw new Error('The document changed. Preview the transfer again.')
        library.library.review({ source, ...('canvas' in drag ? { ids: drag.ids } : {}), kind: library.copy ? 'copy' : 'move', initialDestination: library.target, checkAvailable: check })
        this.state.set({})
      })().catch(error => { if (!this.stopped) this.state.set({ notice: { busy: false, error: error instanceof Error ? error.message : String(error) } }) }).finally(() => release?.())
      return
    }
    const drag = this.drag, landing = this.landing(event.target, event.clientX, event.clientY, event.ctrlKey || event.metaKey || event.altKey)
    const admitted = drag && event.dataTransfer?.getData(mime) === drag.token && landing && !this.getSnapshot().notice?.busy
    this.cancel()
    if (!admitted) return
    if ('selection' in landing) {
      try {
        this.checkDrag(drag)
        if (!('surface' in drag) || drag.surface.editor !== landing.surface.editor || drag.surface.slot === undefined || landing.surface.slot === undefined)
          throw new Error('The document changed. Preview the transfer again.')
        landing.surface.editor.dropSourceSelection(drag.capture.selection, drag.surface.slot, landing.selection.snapshot, landing.surface.slot, landing.selection.at, landing.copy)
        this.state.set({})
      } catch (error) { this.state.set({ notice: { busy: false, error: error instanceof Error ? error.message : String(error) } }) }
      return
    }
    if (!('canvas' in drag) || !('canvas' in landing)) { void this.dropContent(drag, landing); return }
    const check = () => { if (!this.live(drag.canvas) || !this.live(landing.canvas)) throw new Error('The document changed. Preview the transfer again.') }
    this.state.set({ notice: { busy: true } })
    let destination: DocumentEditTarget
    try { destination = targetOf(this.notes.readDocument(landing.canvas.id)) }
    catch (error) { this.state.set({ notice: { busy: false, error: String(error) } }); return }
    void this.notes.dropDocumentBlocks(drag.source, destination, drag.ids, landing.position, landing.copy ? 'copy' : 'move', check).then(result => {
      if (this.stopped) return
      if (result.kind === 'unchanged') { this.state.set({ notice: { busy: false, unchanged: true } }); return }
      // Same-note drops retain the existing native save state and undo control.
      // Only cross-file transfers need a separate durable transfer receipt.
      this.state.set(result.kind === 'transfer' ? { notice: { busy: false, result, error: result.value.error } } : {})
      if (result.kind === 'transfer' && result.value.state !== 'complete') return
      const pane = this.notes.getSnapshot().paneSlots.indexOf(landing.canvas.slot)
      if (pane >= 0) {
        this.notes.activatePane(pane)
        const block = (result.kind === 'transfer' ? result.value.blockIds : result.ids)[0]
        if (block) { this.focus = { slot: landing.canvas.slot, target: targetOf(this.notes.readDocument(destination.documentId)), block }; this.scheduleFocus() }
      }
    }).catch(error => { if (!this.stopped) this.state.set({ notice: { busy: false, error: error instanceof Error ? error.message : String(error) } }) })
  }
  private async dropPeer(token: string, library?: LibraryLanding, landing?: Landing) {
    const bridge = documentDragBridge(this.notes)
    if (!bridge || landing && 'selection' in landing) { this.cancel(); return }
    const captured = landing && ('canvas' in landing ? targetOf(this.notes.readDocument(landing.canvas.id)) : landing.point.snapshot)
    const reveal = this.libraryReveal; this.libraryReveal = undefined; this.cancel()
    this.state.set({ notice: { busy: true } })
    let source: DocumentRead | MarkdownTransferTarget | undefined, delegated = false
    try {
      const resolved = await bridge.resolve(token); source = resolved.source
      const check = () => { if (this.stopped) throw new Error('The editor has stopped.'); externalTransferOrigin(source!)!.check() }
      check()
      if (library) {
        if (!this.libraries.has(library.library) || library.library.resolve(library.element)?.id !== library.target.id) throw new Error('The document changed. Preview the transfer again.')
        library.library.review({ source, ids: resolved.ids, kind: library.copy ? 'copy' : 'move', initialDestination: library.target, checkAvailable: check }); delegated = true; this.state.set({})
      } else if (landing && captured) {
        const current = 'canvas' in landing ? this.notes.readDocument(landing.canvas.id) : landing.surface.slot === undefined ? landing.surface.editor.getSnapshot() : landing.surface.editor.getPaneSnapshot(landing.surface.slot)
        if (current.documentId !== captured.documentId || current.revision !== captured.revision) throw new Error('The document changed. Preview the transfer again.')
        delegated = true; await this.dropContent({ token, external: resolved }, landing)
      }
    } catch (error) { if (!this.stopped) this.state.set({ notice: { busy: false, error: error instanceof Error ? error.message : String(error) } }) }
    finally { reveal?.(); if (!delegated && source) externalTransferOrigin(source)?.release() }
  }
  private async dropContent(drag: Drag, landing: NativeLanding | MarkdownLanding) {
    const controller = new AbortController(), unregister = this.notes.retainTransferPreparation(() => controller.abort())
    let prepared: PreparedContentTransfer | undefined, reviewed = false
    this.state.set({ notice: { busy: true } })
    try {
      const target = 'canvas' in landing ? targetOf(this.notes.readDocument(landing.canvas.id)) : landing.point.snapshot
      const check = () => {
        controller.signal.throwIfAborted(); this.checkDrag(drag)
        if ('canvas' in landing) {
          const current = this.notes.document(landing.canvas.id)
          if (!this.live(landing.canvas) || !current || current.epoch !== (target as DocumentEditTarget).epoch || current.revision !== target.revision || current.conflict)
            throw new Error('The document changed. Preview the transfer again.')
        } else {
          if (!this.sources.has(landing.surface) || !landing.surface.area.isConnected) throw new Error('The document changed. Preview the transfer again.')
          const current = landing.surface.slot === undefined ? landing.surface.editor.getSnapshot() : landing.surface.editor.getPaneSnapshot(landing.surface.slot)
          if (!current.active || current.reading || current.documentId !== target.documentId || current.revision !== target.revision || current.path !== landing.point.snapshot.path || current.conflict || current.error)
            throw new Error('The document changed. Preview the transfer again.')
        }
      }
      check(); await this.notes.flushAll(); check()
      const source = 'canvas' in drag ? this.notes.readDocument(drag.source.documentId) : 'external' in drag ? drag.external.source : await drag.capture.prepare()
      const sourceCheck = () => { check(); if (!('document' in source)) source.check() }
      sourceCheck()
      let destinationPath: string, destinationVersion: string
      if ('canvas' in landing) {
        const record = this.notes.readDocument(landing.canvas.id)
        if (record.dirty || record.conflict) throw new Error('Save or resolve the affected documents before moving this file.')
        destinationPath = record.path; destinationVersion = record.version
      } else {
        const record = await landing.surface.editor.prepareTransferFile(landing.point.snapshot, landing.surface.slot); sourceCheck()
        if (record.text !== landing.point.text) throw new Error('The document changed. Preview the transfer again.')
        destinationPath = record.path; destinationVersion = record.version
      }
      const destination = await this.notes.readSavedDocument(destinationPath); sourceCheck()
      if (destination.version !== destinationVersion) throw new Error('The document changed. Preview the transfer again.')
      const position = 'canvas' in landing ? landing.reviewPosition : landing.point.position
      const insertion = transferPositionRequest(destination, position)
      if (!insertion) throw new Error('Choose a complete destination block before or after which to insert the content.')
      prepared = await prepareContentTransfer(this.notes, source, 'canvas' in drag ? drag.ids : 'external' in drag ? drag.external.ids : [], landing.copy ? 'copy' : 'move', destination, insertion, sourceCheck, controller.signal)
      if (prepared.reviewRequired && prepared.preview.files.length) {
        if (!this.review) throw new Error('The document changed. Preview the transfer again.')
        const initialDestination: NoteSummary = this.notes.libraryEntries().find(row => row.path === destination.path) ?? {
          id: destination.kind === 'document' ? destination.document.id : libraryFileId(destination.path), path: destination.path,
          title: destination.kind === 'document' ? destination.document.title : destination.path.split('/').at(-1)!, updatedAt: '', tags: [], excerpt: '',
        }
        this.review({ source, ...('canvas' in drag ? { ids: drag.ids } : 'external' in drag ? { ids: drag.external.ids } : {}), kind: landing.copy ? 'copy' : 'move', initialDestination, initialPosition: position, initialVersion: destination.version, checkAvailable: check })
        reviewed = true; this.state.set({}); return
      }
      await prepared.validate()
      const preview = prepared.preview, value = await this.notes.applyBlockTransfer(preview)
      if (this.stopped) return
      if (!value.files.length) { this.state.set({ notice: { busy: false, unchanged: true } }); return }
      this.state.set({ notice: { busy: false, result: { kind: 'transfer', value }, error: value.error } })
      if (value.state !== 'complete') return
      if ('canvas' in landing) {
        const pane = this.notes.getSnapshot().paneSlots.indexOf(landing.canvas.slot)
        if (pane >= 0 && value.blockIds[0]) {
          this.notes.activatePane(pane)
          this.focus = { slot: landing.canvas.slot, target: targetOf(this.notes.readDocument(landing.canvas.id)), block: value.blockIds[0] }; this.scheduleFocus()
        }
      } else landing.surface.editor.focusTransfer(landing.surface.slot, destination.path, preview.markdownInsertion?.to ?? 0)
    } catch (error) { if (!this.stopped) this.state.set({ notice: { busy: false, error: error instanceof Error ? error.message : String(error) } }) }
    finally { unregister(); await prepared?.release(); if ('external' in drag && !reviewed) externalTransferOrigin(drag.external.source)?.release() }
  }
  private scheduleFocus() {
    if (!this.focus || this.stopped || this.focusFrame !== undefined) return
    this.focusFrame = requestAnimationFrame(() => {
      this.focusFrame = undefined
      if (this.stopped) return
      const request = this.focus
      if (!request || this.stopped) return
      const canvas = [...this.canvases].find(canvas => canvas.slot === request.slot && canvas.id === request.target.documentId && canvas.epoch === request.target.epoch)
      if (!canvas || !this.live(canvas)) return
      this.focus = undefined
      const current = this.notes.readDocument(canvas.id), state = this.notes.getSnapshot()
      if (current.revision !== request.target.revision || state.paneSlots[state.activePane] !== request.slot) return
      const element = canvas.editor.domElement?.querySelector('[data-id="' + CSS.escape(request.block) + '"]')
      if (!element) return
      const position = canvas.editor.prosemirrorView.posAtDOM(element, 0)
      canvas.editor.transact(tr => tr.setSelection(TextSelection.near(tr.doc.resolve(position))).setMeta('addToHistory', false))
      canvas.editor.focus(); element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }
  dismiss = () => { if (!this.getSnapshot().notice?.busy) this.state.set({}) }
  replay = async (action: 'undo' | 'redo' | 'resume', transfer?: BlockTransferStatus) => {
    const notice = this.getSnapshot().notice
    const value = transfer ?? notice?.result?.value
    if (!value || notice?.busy) return
    const canvas = [...this.canvases].find(canvas => canvas.editor.domElement?.contains(document.activeElement))
      ?? [...this.canvases].find(canvas => this.notes.getSnapshot().paneSlots[this.notes.getSnapshot().activePane] === canvas.slot)
    const surface = [...this.sources].find(surface => surface.area.contains(document.activeElement))
      ?? [...this.sources].find(surface => surface.slot === this.notes.getSnapshot().paneSlots[this.notes.getSnapshot().activePane] && this.notes.getSnapshot().sourceSlots.includes(surface.slot!))
    const current: Notice = { busy: true, result: { kind: 'transfer', value } }
    this.state.set({ notice: current })
    try {
      await this.notes.flushAll()
      const result = await this.notes.applyBlockTransfer(value, action)
      if (!this.stopped) this.state.set({ notice: { busy: false, result: { kind: 'transfer', value: result }, error: result.error } })
      if (surface?.area.isConnected) requestAnimationFrame(() => surface.area.querySelector<HTMLElement>('.cm-content')?.focus())
      else if (canvas && this.live(canvas)) requestAnimationFrame(() => { if (this.live(canvas)) canvas.editor.focus() })
    } catch (error) { if (!this.stopped) this.state.set({ notice: { ...current, busy: false, error: error instanceof Error ? error.message : String(error) } }) }
  }
  private key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && (this.drag || this.getSnapshot().landing || this.getSnapshot().libraryLanding)) { this.cancel(); return }
    if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) || !['z', 'y'].includes(event.key.toLowerCase()) || this.getSnapshot().notice?.busy) return
    const canvas = [...this.canvases].find(canvas => canvas.editor.domElement?.contains(event.target as Node))
    const surface = [...this.sources].find(surface => event.target instanceof Node && surface.area.contains(event.target))
    const source = surface && (surface.slot === undefined ? surface.editor.getSnapshot() : surface.editor.getPaneSnapshot(surface.slot))
    if (canvas ? !this.live(canvas) || !canvas.editor.isEditable || !this.notes.canEditModuleBlock(canvas.id, canvas.epoch, canvas.slot) : !source?.active || source.reading || source.busy || source.conflict) return
    const redo = event.shiftKey || event.key.toLowerCase() === 'y'
    const transfer = DocumentEditors.for(this.notes).transferHistory(canvas?.id ?? source!.documentId, redo)
    if (!transfer) return
    event.preventDefault(); event.stopImmediatePropagation(); void this.replay(redo ? 'redo' : 'undo', transfer)
  }
}

function owner(notes: DocumentSession) {
  let value = owners.get(notes)
  if (!value) { value = new DocumentDrag(notes); owners.set(notes, value) }
  return value
}
export function startDocumentDrag(notes: DocumentSession, editor: DocumentEditor, event: ReactDragEvent) { owner(notes).start(editor, event) }
export function revealDocumentLibrary(notes: DocumentSession, event: DragEvent, reveal: () => () => void) { owners.get(notes)?.revealLibrary(event, reveal) }
export function registerMarkdownDrag(notes: DocumentSession, editor: EditorController, area: HTMLElement, slot?: number) { return owner(notes).registerSource({ editor, area, slot }) }
export function useCanvasTransferReview(notes: DocumentSession, review: (value: LibraryTransfer) => void) {
  useEffect(() => owner(notes).registerReview(review), [notes, review])
}
export function useLibraryDrop(notes: DocumentSession, area: RefObject<HTMLElement | null>, rows: NoteSummary[], review: ((value: LibraryTransfer) => void) | undefined, disabled: boolean) {
  const current = useRef({ rows, review, disabled }); current.current = { rows, review, disabled }
  useEffect(() => area.current ? owner(notes).registerLibrary({ area: area.current,
    resolve: target => !current.current.disabled && current.current.review ? current.current.rows.find(row => row.path === (target as HTMLElement).dataset.documentDropPath) : undefined,
    review: value => current.current.review?.(value),
  }) : undefined, [notes, area])
}
export function useDocumentDrop(notes: DocumentSession, editor: DocumentEditor, id: string, epoch: number, slot: number, area: RefObject<HTMLDivElement | null>) {
  const drag = useMemo(() => owner(notes), [notes])
  useEffect(() => area.current ? drag.register({ editor, id, epoch, slot, area: area.current }) : undefined, [drag, editor, id, epoch, slot, area])
}
export function DocumentDragFeedback({ notes, t }: { notes: DocumentSession; t: Translate }) {
  const drag = useMemo(() => owner(notes), [notes]), state = useSyncExternalStore(drag.subscribe, drag.getSnapshot), notice = state.notice
  const pending = notice?.result?.kind === 'transfer' && ['pending', 'undoing'].includes(notice.result.value.state)
  const undone = notice?.result?.kind === 'transfer' && notice.result.value.state === 'undone'
  return <>
    {state.libraryLanding && createPortal(<div className={css.libraryMarker} style={{ left: state.libraryLanding.left, top: state.libraryLanding.top }} role="status">{t(state.libraryLanding.copy ? 'Copy blocks here' : 'Move blocks here')}</div>, document.body)}
    {state.landing && createPortal(<div className={css.marker} style={{ left: state.landing.left, top: state.landing.top, width: state.landing.width, ...('selection' in state.landing ? { height: state.landing.selection.height } : {}) }} role="status"><span>{t('selection' in state.landing ? state.landing.copy ? 'Copy selection here' : 'Move selection here' : state.landing.copy ? 'Copy blocks here' : 'Move blocks here')}</span></div>, document.body)}
    {notice && <section className={css.notice} aria-label={t('Block drop')}>
      {notice.error ? <div role="alert"><FileError detail={notice.error} t={t} /></div> : <span role="status">{t(notice.busy ? 'Working…' : notice.unchanged ? 'Content is already at this position.' : undone ? 'Transfer undone' : pending ? 'Transfer needs attention' : 'Transfer complete')}</span>}
      {notice.result && <button disabled={notice.busy} onClick={() => void drag.replay(pending ? 'resume' : undone ? 'redo' : 'undo')}>{t(pending ? 'Continue transfer' : undone ? 'Redo transfer' : 'Undo transfer')}</button>}
      <button disabled={notice.busy} onClick={drag.dismiss} aria-label={t('Dismiss transfer notice')}>×</button>
    </section>}
  </>
}
