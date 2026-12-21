import { MapMode, type EditorState } from '@codemirror/state'
import { EditorView, WidgetType, type ViewUpdate } from '@codemirror/view'
import type { MarkdownResource, MarkdownMediaResource } from '../shared/markdown-resources.js'
import { markdownImageResize } from './markdown-image-resize.js'

export type MarkdownMediaMessage = 'Edit image source' | 'Image details' | 'Resize image' | 'Image unavailable' | 'Retry image' | 'View original image' | 'Edit embed source' | 'Retry attachment' | 'Preview attachment' | 'Attachment unavailable.' | 'Loading attachment…' | 'Remote image'
export interface MarkdownPdfMount { element: HTMLElement; resource: MarkdownResource }
export type MarkdownPdfRenderer = (mount: MarkdownPdfMount) => () => void
export interface MarkdownMediaOptions {
  path: string;
  resource(path: string, refresh?: boolean): { url: Promise<string>; release(): void; subscribe?(listener: () => void): () => void };
  preview?(path: string): void;
  pdf?: MarkdownPdfRenderer;
  editSource?(view: EditorView, resource: MarkdownMediaResource): void;
  editImage?(view: EditorView, resource: MarkdownMediaResource): void;
  resizeImage?(view: EditorView, resource: MarkdownMediaResource, width: number, expected: EditorState): void | Promise<void>;
  text(key: MarkdownMediaMessage): string;
}
const signature = ({ path, href, remote, alt, title, width, height, mediaType, fragment }: MarkdownMediaResource) => JSON.stringify([path, remote ? href : undefined, alt, title, width, height, mediaType, fragment])
export function markdownSourceSelected(view: EditorView, from: number, to: number) {
  return !view.state.readOnly && (view.hasFocus || view.composing) && from >= 0 && to <= view.state.doc.length && view.state.selection.ranges.some(range => range.from <= view.state.doc.lineAt(to).to && range.to >= view.state.doc.lineAt(from).from)
}

/** Own playback only for this mounted source view. A playing offscreen element
 * keeps its original lease; changing document/mode or stopping releases it. */
export class MarkdownMediaOwner {
  private readonly entries = new Set<MediaEntry>()
  private closed = false
  private parking?: HTMLElement
  private reading?: boolean
  constructor(public options: MarkdownMediaOptions, private readonly sourceSelected = markdownSourceSelected) {}
  configure(options: MarkdownMediaOptions, view: EditorView) {
    if (options === this.options && this.reading === view.state.readOnly) return
    this.options = options; this.reading = view.state.readOnly
    for (const entry of this.entries) entry.present?.()
  }
  widget(resource: MarkdownMediaResource) {
    let entry = [...this.entries].find(entry => entry.resource.from === resource.from && entry.resource.to === resource.to && entry.resource.text === resource.text && entry.key === signature(resource))
    if (!entry) { entry = new MediaEntry(resource, this); this.entries.add(entry) }
    return new MediaWidget(entry)
  }
  detach(entry: MediaEntry) {
    if (!this.entries.has(entry)) return
    entry.mounted = false
    if (this.closed || !entry.player || entry.player.paused || entry.view && this.sourceSelected(entry.view, entry.resource.from, entry.resource.to)) this.remove(entry)
    else entry.park(this.playbackHost(entry.view!))
  }
  private playbackHost(view: EditorView) {
    if (!this.parking) {
      this.parking = document.createElement('div'); this.parking.hidden = true; this.parking.setAttribute('aria-hidden', 'true'); this.parking.dataset.markdownPlayback = ''
      view.dom.append(this.parking)
    }
    return this.parking
  }
  remove(entry: MediaEntry) { this.entries.delete(entry); entry.dispose() }
  update(update: ViewUpdate) {
    if (!update.docChanged) return
    for (const entry of [...this.entries]) {
      const from = update.changes.mapPos(entry.resource.from, 1, MapMode.TrackDel), to = update.changes.mapPos(entry.resource.to, -1, MapMode.TrackDel)
      if (from === null || to === null || from > to || update.state.doc.sliceString(from, to) !== entry.resource.text) this.remove(entry)
      else entry.resource = { ...entry.resource, from, to }
    }
  }
  /** A changed reference definition must also stop a hidden player's old source. */
  reconcile(resolve: (resource: MarkdownMediaResource) => MarkdownMediaResource | undefined) {
    for (const entry of [...this.entries]) {
      const next = resolve(entry.resource)
      if (!next || signature(next) !== entry.key) this.remove(entry)
    }
  }
  dispose() { this.closed = true; for (const entry of [...this.entries]) this.remove(entry); this.parking?.remove() }
}

class MediaWidget extends WidgetType {
  constructor(readonly entry: MediaEntry) { super() }
  eq(other: MediaWidget) { return this.entry === other.entry }
  toDOM(view: EditorView) { return this.entry.mount(view) }
  updateResource(resource: MarkdownMediaResource) {
    if (this.entry.key !== signature(resource) || this.entry.resource.text !== resource.text) return false
    this.entry.resource = resource; return true
  }
  destroy() { this.entry.owner.detach(this.entry) }
  ignoreEvent() { return true }
}

class MediaEntry {
  private dom?: HTMLElement
  readonly key: string
  player?: HTMLMediaElement
  view?: EditorView
  mounted = false
  private closed = false
  private parked = false
  private release?: () => void
  private unmountPdf?: () => void
  private resize?: ReturnType<typeof markdownImageResize>
  present?: () => void
  constructor(public resource: MarkdownMediaResource, readonly owner: MarkdownMediaOwner) {
    this.key = signature(resource)
  }
  mount(view: EditorView) {
    this.mounted = true; this.view = view
    if (this.dom) {
      // CodeMirror attaches the wrapper after toDOM. Keep the playing element
      // connected until that wrapper can receive a state-preserving DOM move.
      if (this.parked) queueMicrotask(() => { if (!this.closed && this.mounted && this.dom?.isConnected && this.player) { this.movePlayer(this.dom, this.dom.firstChild); this.parked = false } })
      return this.dom
    }
    const resource = this.resource, owner = this.owner
    this.dom = document.createElement('span')
    const image = resource.mediaType.startsWith('image/'), audio = resource.mediaType.startsWith('audio/'), video = resource.mediaType.startsWith('video/')
    const kind = image ? 'image' : audio ? 'audio' : video ? 'video' : 'file'
    this.dom.className = 'rove-markdown-media' + (image ? ' rove-markdown-image' : '')
    if (image) this.dom.dataset.markdownImageFrom = String(resource.from)
    this.dom.contentEditable = 'false'; this.dom.dataset.markdownEmbed = kind
    if (resource.remote) this.dom.dataset.remoteImage = ''
    else this.dom.dataset.resourcePath = resource.path
    if (resource.title) this.dom.title = resource.title
    if (resource.width && !resource.remote) this.dom.style.width = resource.width + 'px'
    else if (resource.mediaType === 'application/pdf') this.dom.style.width = '100%'
    const status = document.createElement('span'), retry = document.createElement('button'), actions = document.createElement('span'), edit = document.createElement('button'), original = document.createElement('button'), details = document.createElement('button'), resize = document.createElement('button')
    status.className = 'rove-markdown-media-status'; status.setAttribute('role', 'status')
    retry.type = 'button'; retry.hidden = true
    actions.className = 'rove-markdown-media-actions'
    edit.type = 'button'
    edit.onclick = () => { if (!this.closed && this.dom?.isConnected && !view.state.readOnly) {
      if (owner.options.editSource) owner.options.editSource(view, this.resource)
      else { const at = view.posAtDOM(this.dom); view.dispatch({ selection: { anchor: at }, scrollIntoView: true }); view.focus() }
    } }
    original.type = 'button'; original.className = 'rove-markdown-media-original'; original.onclick = () => { if (!this.resource.remote) owner.options.preview?.(this.resource.path) }
    details.type = 'button'; details.onclick = event => { event.preventDefault(); event.stopPropagation(); if (!this.closed && this.dom?.isConnected && !view.state.readOnly) owner.options.editImage?.(view, this.resource) }
    actions.append(details, edit, original)
    let statusKey: MarkdownMediaMessage = resource.remote ? 'Remote image' : 'Loading attachment…'
    let pdf: HTMLElement | undefined, renderer: MarkdownPdfRenderer | undefined
    this.present = () => {
      const options = owner.options
      retry.textContent = options.text(image ? 'Retry image' : 'Retry attachment')
      edit.hidden = view.state.readOnly; edit.textContent = options.text(image ? 'Edit image source' : 'Edit embed source')
      details.hidden = !image || view.state.readOnly || !options.editImage; details.textContent = options.text('Image details')
      resize.hidden = !!resource.remote || !image || view.state.readOnly || !options.resizeImage; resize.setAttribute('aria-label', options.text('Resize image')); this.resize?.present()
      original.hidden = !!resource.remote || !options.preview; original.textContent = options.text(image ? 'View original image' : 'Preview attachment')
      original.title = original.textContent; original.setAttribute('aria-label', original.textContent)
      status.textContent = options.text(statusKey)
      if (pdf && renderer !== options.pdf) {
        this.unmountPdf?.(); this.unmountPdf = undefined; renderer = options.pdf
        if (renderer && !this.resource.remote) {
          const unmount = renderer({ element: pdf, resource: this.resource })
          const observer = new ResizeObserver(() => { if (!this.closed && this.dom?.isConnected) view.requestMeasure() }); observer.observe(pdf)
          this.unmountPdf = () => { observer.disconnect(); unmount() }
        }
      }
    }
    let visual: HTMLImageElement | HTMLMediaElement | undefined
    if (resource.remote) {
      const label = document.createElement('span'); label.textContent = resource.alt || resource.name; this.dom.append(label)
    } else if (image) {
      const picture = document.createElement('img'); picture.alt = resource.alt; picture.draggable = false; picture.decoding = 'async'
      if (resource.height) picture.style.height = resource.height + 'px'
      const frame = document.createElement('span'); frame.className = 'rove-markdown-image-frame'
      resize.type = 'button'; resize.className = 'rove-markdown-image-resize'; resize.setAttribute('role', 'slider'); resize.setAttribute('aria-valuemin', '1'); resize.setAttribute('aria-valuemax', '4096')
      frame.append(picture, resize); visual = picture; this.dom.append(frame)
      this.resize = markdownImageResize(view, this.dom, picture, resize, () => this.resource, (resource, width, state) => {
        const keyboard = document.activeElement === resize, path = owner.options.path
        void Promise.resolve(owner.options.resizeImage?.(view, resource, width, state)).then(() => {
          if (!keyboard || owner.options.path !== path || !view.dom.isConnected || ![document.body, resize].includes(document.activeElement as HTMLElement)) return
          view.dom.querySelector<HTMLElement>(`[data-markdown-image-from="${resource.from}"] .rove-markdown-image-resize`)?.focus()
        })
      })
      if (resource.title) { const caption = document.createElement('span'); caption.className = 'rove-markdown-image-caption'; caption.textContent = resource.title; this.dom.append(caption) }
    } else if (audio || video) {
      this.player = document.createElement(audio ? 'audio' : 'video'); this.player.controls = true; this.player.preload = 'metadata'
      this.player.setAttribute('aria-label', resource.alt || resource.name)
      if (video) { (this.player as HTMLVideoElement).playsInline = true; if (resource.height) this.player.style.height = resource.height + 'px' }
      visual = this.player; this.dom.append(this.player)
      const stopped = () => { if (!this.closed && !this.mounted && (this.player!.paused || this.player!.ended)) owner.remove(this) }
      this.player.addEventListener('pause', stopped); this.player.addEventListener('ended', stopped)
    } else {
      const label = document.createElement('strong'); label.textContent = resource.alt || resource.name; this.dom.append(label)
      if (resource.mediaType === 'application/pdf') { pdf = document.createElement('span'); this.dom.append(pdf) }
    }
    if (visual && resource.width) visual.style.width = resource.width + 'px'
    this.dom.append(status, retry, actions)
    const load = (refresh = false) => {
      if (this.closed || !visual || this.resource.remote) return
      this.release?.(); retry.hidden = true; status.hidden = false; statusKey = 'Loading attachment…'; this.present!(); visual.hidden = false
      let live = true
      const lease = owner.options.resource(this.resource.path, refresh)
      const unsubscribe = lease.subscribe?.(() => load())
      this.release = () => { live = false; unsubscribe?.(); lease.release() }
      const measured = () => { if (live && !this.closed) { status.hidden = true; this.resize?.present(); view.requestMeasure() } }
      const failed = () => { if (live && !this.closed) { visual!.hidden = true; retry.hidden = false; status.hidden = false; statusKey = image ? 'Image unavailable' : 'Attachment unavailable.'; this.present!(); view.requestMeasure() } }
      if (image) (visual as HTMLImageElement).onload = measured
      else (visual as HTMLMediaElement).onloadedmetadata = measured
      visual.onerror = failed
      void lease.url.then(url => {
        if (!live || this.closed) return
        const fragment = !image && /^t=\d+(?:\.\d+)?(?:,\d+(?:\.\d+)?)?$/.test(resource.fragment ?? '') ? '#' + resource.fragment : ''
        visual!.src = url + fragment
      }).catch(failed)
    }
    retry.onclick = () => load(true)
    this.present()
    if (visual) load(); else status.hidden = !resource.remote
    return this.dom
  }
  private movePlayer(parent: HTMLElement, before: Node | null) {
    const player = this.player!
    // Atomic movement preserves the decoder and uninterrupted playback. Older
    // browsers can resume the already user-started player after ordinary moves.
    const move = (parent as HTMLElement & { moveBefore?: (node: Node, before: Node | null) => void }).moveBefore
    if (move && player.isConnected && parent.isConnected) move.call(parent, player, before)
    else {
      const playing = !player.paused
      parent.insertBefore(player, before)
      if (playing) void player.play().catch(() => this.owner.remove(this))
    }
  }
  park(parent: HTMLElement) { this.parked = true; this.movePlayer(parent, null) }
  dispose() {
    if (this.closed) return
    this.closed = true
    this.resize?.dispose(); this.resize = undefined
    if (this.player) { this.player.pause(); this.player.removeAttribute('src'); this.player.load(); this.player.remove() }
    this.release?.(); this.release = undefined
    this.unmountPdf?.(); this.unmountPdf = undefined
    this.present = undefined
  }
}
