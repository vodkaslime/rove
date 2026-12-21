import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import { activeCues } from '../subtitles.js'
import { idlePlayback, referenceText, parseMediaReference, type MediaCommand, type MediaInfo, type MediaItem, type MediaPoll, type MediaPreferences, type MediaReference, type MediaRequest, type MediaSnapshot, type PlaybackState } from '../types.js'

export interface MediaViewState {
  snapshot: MediaSnapshot; playback: PlaybackState; visible: boolean; busy: boolean; error?: string;
  panel?: 'queue' | 'subtitles' | 'bookmarks' | 'settings'; notice?: 'copied' | 'memo'; online: boolean;
}
export interface MediaActions {
  navigate(): Promise<void>;
  pathFor(file: File): string | undefined;
  upload(file: File, signal: AbortSignal): Promise<FileAttachmentRef>;
  capture?(reference: MediaReference, text: string): Promise<void>;
}

/** One native decoder per connected player, independent of view mounting. */
export class MediaController {
  readonly id = crypto.randomUUID()
  readonly state
  readonly element = document.createElement('video')
  readonly lifetime = new AbortController()
  readonly disposers: (() => void)[] = []
  private readonly parking = document.createElement('div')
  private checkpointAt = 0
  private reporting?: ReturnType<typeof setTimeout>
  private heartbeat?: ReturnType<typeof setInterval>
  private retry?: ReturnType<typeof setTimeout>
  private retryDone?: () => void
  private stopped = false
  private selection?: AbortController
  private actions: Promise<unknown> = Promise.resolve()
  private writing: Promise<unknown> = Promise.resolve()
  private readonly handled = new Map<string, string | undefined>()
  private readonly mediaHandlers: MediaSessionAction[] = []
  private previous: string[] = []
  private readonly cyclePlayed = new Set<string>()
  private selectionVersion = 0
  bindView?: (element: HTMLElement) => () => void
  constructor(readonly info: MediaInfo, readonly request: MediaRequest, readonly integrations: MediaActions) {
    this.state = createSnapshotStore<MediaViewState>({ snapshot: info.snapshot, playback: idlePlayback(), visible: false, busy: false, online: true })
    this.element.className = 'media-native'; this.element.preload = 'metadata'; this.element.playsInline = true
    this.element.setAttribute('aria-hidden', 'true'); this.element.tabIndex = -1
    this.parking.hidden = true; this.parking.dataset.roveMediaPlayer = this.id; this.parking.append(this.element); document.body.append(this.parking)
    for (const name of ['timeupdate', 'durationchange', 'loadedmetadata', 'play', 'pause', 'ended', 'waiting', 'playing', 'volumechange', 'ratechange', 'progress', 'error', 'seeked', 'leavepictureinpicture']) {
      const listener = () => this.observe(name)
      this.element.addEventListener(name, listener); this.disposers.push(() => this.element.removeEventListener(name, listener))
    }
    this.accept(info.snapshot)
  }
  async start() {
    await this.request('attach', { id: this.id, name: this.info.root.split(/[\\/]/).at(-1) || this.info.root })
    this.heartbeat = setInterval(() => { void this.report().catch(error => this.fail(error)) }, 10000)
    void this.poll()
    const selected = this.state.getSnapshot().snapshot.library.selected
    if (selected) void this.command({ type: 'select', mediaId: selected, play: false }).catch(error => this.fail(error))
  }
  private patch(patch: Partial<MediaViewState>) { if (!this.stopped) this.state.set({ ...this.state.getSnapshot(), ...patch }) }
  fail(error: unknown) { if (!this.stopped) this.patch({ error: error instanceof Error ? error.message : String(error) }) }
  clearError() { this.patch({ error: undefined, notice: undefined }) }
  integrationsChanged() { this.patch({}) }
  setPanel(panel?: MediaViewState['panel']) { this.patch({ panel }) }
  item() { const state = this.state.getSnapshot(); return state.snapshot.library.items.find(item => item.id === state.playback.mediaId) }
  kind() { return this.item() && (this.element.readyState >= 1 ? this.element.videoWidth > 0 ? 'video' : 'audio' : this.item()!.kind) }
  private allowHiddenPlayback() { return document.pictureInPictureElement === this.element || this.kind() === 'audio' && this.state.getSnapshot().snapshot.preferences.backgroundAudio }
  reference(): MediaReference | undefined {
    const item = this.item(), state = this.state.getSnapshot().playback
    return item && { root: this.info.root, mediaId: item.id, title: item.name, start: state.loop?.start ?? state.position, end: state.loop?.end ?? null }
  }
  private accept(snapshot: MediaSnapshot) {
    if (this.stopped) return
    const previous = this.state.getSnapshot().snapshot
    if (snapshot.generation === previous.generation && snapshot.revision < previous.revision) return
    this.patch({ snapshot, online: true })
    const prefs = snapshot.preferences
    this.element.volume = prefs.volume; this.element.muted = prefs.muted; this.element.playbackRate = prefs.rate; this.element.preservesPitch = true
    this.element.style.objectFit = prefs.fit
    const current = this.state.getSnapshot().playback.mediaId
    if (current && !snapshot.library.queue.includes(current)) this.unload()
    const selectedTrack = this.state.getSnapshot().playback.subtitleId
    if (selectedTrack && !this.item()?.subtitles.some(track => track.id === selectedTrack)) this.playback({ subtitleId: null })
    if (!this.state.getSnapshot().visible && !this.allowHiddenPlayback()) this.element.pause()
    this.observe('preferences')
  }
  private playback(patch: Partial<PlaybackState>) {
    const playback = { ...this.state.getSnapshot().playback, ...patch }
    if (playback.error === undefined) delete playback.error
    this.patch({ playback })
  }
  private observe(event: string) {
    if (this.stopped) return
    if (event === 'leavepictureinpicture' && !this.state.getSnapshot().visible && !this.allowHiddenPlayback()) this.element.pause()
    const media = this.element, current = this.state.getSnapshot().playback
    const duration = Number.isFinite(media.duration) && media.duration >= 0 ? media.duration : null
    if (current.loop && !media.paused && media.currentTime >= current.loop.end - .025) media.currentTime = current.loop.start
    let buffered = 0
    for (let i = 0; i < media.buffered.length; i++) if (media.buffered.start(i) <= media.currentTime) buffered = media.buffered.end(i)
    const status = !current.mediaId ? 'idle' : media.error ? 'error' : media.ended ? 'ended' : event === 'waiting' ? 'loading' : media.paused ? 'paused' : 'playing'
    this.playback({ status, position: Number.isFinite(media.currentTime) ? media.currentTime : 0, duration, buffered,
      volume: media.volume, muted: media.muted, rate: media.playbackRate,
      error: media.error ? 'The file cannot be played. Its codec may be unsupported, or the source may be unavailable.' : undefined })
    if (event === 'play') this.claimMediaSession()
    if (navigator.mediaSession && this.ownsMediaSession()) {
      navigator.mediaSession.playbackState = media.paused ? 'paused' : 'playing'
      if (duration && duration > 0) try { navigator.mediaSession.setPositionState({ duration, playbackRate: media.playbackRate, position: Math.min(media.currentTime, duration) }) } catch { /* Native engines may reject live duration changes. */ }
    }
    clearTimeout(this.reporting)
    this.reporting = setTimeout(() => { void this.report().catch(error => this.fail(error)) }, 150)
    if (current.mediaId && media.readyState >= 1 && (event === 'pause' || event === 'seeked' || Date.now() - this.checkpointAt > 15000)) void this.checkpoint().catch(error => this.fail(error))
    if (event === 'ended' && !current.loop) {
      const id = current.mediaId
      const next = this.actions.then(() => { if (this.item()?.id === id && this.element.ended) return this.advance(1, true) })
      this.actions = next.catch(error => this.fail(error))
    }
  }
  private async report(ack?: string, error?: string) {
    if (this.stopped) return
    const { error: playbackError, ...observed } = this.state.getSnapshot().playback
    const state = { ...observed, ...(playbackError ? { error: playbackError } : {}) }
    await this.request('report', { id: this.id, state, ...(ack ? { ack } : {}), ...(error ? { error } : {}) })
  }
  private async poll() {
    while (!this.stopped) {
      try {
        const { snapshot } = this.state.getSnapshot()
        const result = await this.request<MediaPoll>('poll', { id: this.id, generation: snapshot.generation, revision: snapshot.revision })
        if (this.stopped) return
        this.accept(result.snapshot)
        for (const pending of result.commands) {
          if (this.handled.has(pending.id)) { await this.report(pending.id, this.handled.get(pending.id)); continue }
          if (this.handled.size > 128) this.handled.delete(this.handled.keys().next().value!)
          let message: string | undefined
          try { await this.command(pending.command) } catch (error) { message = error instanceof Error ? error.message : String(error); this.fail(error) }
          this.handled.set(pending.id, message); await this.report(pending.id, message)
        }
      } catch (error) {
        if (this.stopped) return
        this.patch({ online: false }); this.fail(error)
        await new Promise<void>(resolve => { this.retryDone = resolve; this.retry = setTimeout(resolve, 2000) })
      }
    }
  }
  mount(container: HTMLElement) { container.append(this.element); return () => { if (!this.stopped) this.parking.append(this.element) } }
  visible(value: boolean) {
    this.patch({ visible: value })
    if (!value && !this.allowHiddenPlayback()) this.element.pause()
  }
  private async mutate(method: string, args: unknown) {
    const result = await this.request<MediaSnapshot>(method, args)
    this.accept(result); return result
  }
  async addFiles(files: File[]) {
    if (this.stopped || !files.length) return
    this.patch({ busy: true, error: undefined })
    try {
      const input = []
      for (const file of files) {
        this.lifetime.signal.throwIfAborted()
        const path = this.integrations.pathFor(file)
        input.push({ name: file.name, mediaType: file.type, source: path ? { kind: 'file', path } : { kind: 'attachment', file: await this.integrations.upload(file, this.lifetime.signal) } })
      }
      const before = new Set(this.state.getSnapshot().snapshot.library.queue)
      const snapshot = await this.mutate('add', input)
      const id = snapshot.library.queue.find(id => !before.has(id)) ?? snapshot.library.selected
      if (id) await this.command({ type: 'select', mediaId: id, play: true })
    } finally { this.patch({ busy: false }) }
  }
  async addUrl(url: string) {
    this.clearError()
    const before = new Set(this.state.getSnapshot().snapshot.library.queue)
    const snapshot = await this.mutate('add', [{ source: { kind: 'url', url } }])
    const id = snapshot.library.queue.find(id => !before.has(id)) ?? snapshot.library.items.find(item => item.source.kind === 'url' && item.source.url === new URL(url).href)?.id
    if (id) await this.command({ type: 'select', mediaId: id, play: true })
  }
  async configure(patch: Partial<MediaPreferences>) {
    const work = async () => { if (this.stopped) return; const snapshot = this.state.getSnapshot().snapshot; await this.mutate('configure', { patch, revision: snapshot.settingsRevision }) }
    const next = this.writing.then(work, work); this.writing = next.catch(() => {}); return next
  }
  async queue(ids: string[]) { await this.mutate('queue', { ids, revision: this.state.getSnapshot().snapshot.library.revision }) }
  async move(id: string, direction: number) {
    const ids = [...this.state.getSnapshot().snapshot.library.queue], index = ids.indexOf(id), target = index + direction
    if (index < 0 || target < 0 || target >= ids.length) return
    ids.splice(index, 1); ids.splice(target, 0, id); await this.queue(ids)
  }
  async bookmark(name: string, ref = this.reference()) { if (!ref || !parseMediaReference(ref) || ref.root !== this.info.root) throw new Error('Choose an available media moment.'); await this.mutate('bookmark', { mediaId: ref.mediaId, bookmark: { id: crypto.randomUUID(), name, start: ref.start, end: ref.end } }) }
  async removeBookmark(id: string) { const item = this.item(); if (item) await this.mutate('bookmark', { mediaId: item.id, bookmark: null, remove: id }) }
  async addSubtitle(file: File) {
    const item = this.item(); if (!item) return
    if (file.size > 4 * 1024 * 1024) throw new Error('Subtitles are limited to 4 MiB.')
    const snapshot = await this.mutate('subtitle', { mediaId: item.id, name: file.name, text: await file.text() })
    if (this.item()?.id !== item.id) return
    const track = snapshot.library.items.find(current => current.id === item.id)!.subtitles.at(-1)!
    this.playback({ subtitleId: track.id }); this.setPanel('subtitles')
  }
  async removeSubtitle(id: string) { const item = this.item(); if (item) await this.mutate('removeSubtitle', { mediaId: item.id, id }) }
  captions() { const playback = this.state.getSnapshot().playback, track = this.item()?.subtitles.find(track => track.id === playback.subtitleId); return track ? activeCues(track.cues, playback.position - playback.subtitleOffset) : [] }
  async capture(text: string, reference = this.reference()) {
    if (!reference || !parseMediaReference(reference) || reference.root !== this.info.root || !this.integrations.capture) throw new Error('Enable Memos to save this moment.')
    await this.integrations.capture(reference, text); this.patch({ notice: 'memo' })
  }
  async copyReference() {
    const ref = this.reference(); if (!ref) return
    const url = new URL('rove-media://open'); url.searchParams.set('root', ref.root); url.searchParams.set('id', ref.mediaId); url.searchParams.set('start', String(ref.start)); if (ref.end !== null) url.searchParams.set('end', String(ref.end))
    await navigator.clipboard.writeText(`[${referenceText(ref).replace(/[\\[\]]/g, '\\$&')}](${url.href})`); this.patch({ notice: 'copied' })
  }
  async openReference(ref: MediaReference) {
    if (!parseMediaReference(ref)) throw new Error('Invalid media reference.')
    if (ref.root !== this.info.root) throw new Error('Open the original workspace to play this reference.')
    await this.integrations.navigate(); await this.command({ type: 'select', mediaId: ref.mediaId, position: ref.start, play: false })
    if (ref.end !== null) await this.command({ type: 'loop', start: ref.start, end: ref.end })
  }
  async command(command: MediaCommand): Promise<void> {
    if (this.stopped) throw new Error('Media player has stopped.')
    if (command.type === 'select') { this.selectionVersion++; this.selection?.abort() }
    const version = this.selectionVersion
    const run = () => { if (command.type === 'select' && version !== this.selectionVersion) throw new Error('Media selection canceled.'); return this.execute(command) }
    const next = this.actions.then(run, run); this.actions = next.catch(() => {}); return next
  }
  async toggle(): Promise<void> {
    const run = () => this.execute({ type: this.element.paused ? 'play' : 'pause' })
    const next = this.actions.then(run, run); this.actions = next.catch(() => {}); return next
  }
  private async execute(command: MediaCommand) {
    this.lifetime.signal.throwIfAborted(); this.clearError()
    switch (command.type) {
      case 'select': return this.select(command.mediaId, command.position, command.play ?? false)
      case 'play': if (!this.item()) { const id = this.state.getSnapshot().snapshot.library.queue[0]; if (id) return this.select(id, undefined, true); throw new Error('Open an audio or video file first.') } await this.play(); break
      case 'pause': this.element.pause(); break
      case 'seek': await this.seek(command.position); break
      case 'next': return this.advance(1)
      case 'previous': return this.advance(-1)
      case 'loop': {
        const duration = this.state.getSnapshot().playback.duration
        if (!Number.isFinite(command.start) || !Number.isFinite(command.end) || command.start < 0 || command.end <= command.start || !duration || command.end > duration) throw new Error('Choose a loop inside the media duration.')
        this.playback({ loop: { start: command.start, end: command.end } }); await this.seek(command.start); break
      }
      case 'clearLoop': this.playback({ loop: null }); break
      case 'subtitle':
        if (command.id && !this.item()?.subtitles.some(track => track.id === command.id)) throw new Error('Choose an available subtitle track.')
        if (command.offset !== undefined && (!Number.isFinite(command.offset) || Math.abs(command.offset) > 600)) throw new Error('Use a subtitle offset between −600 and 600 seconds.')
        this.playback({ subtitleId: command.id, ...(command.offset === undefined ? {} : { subtitleOffset: command.offset }) }); break
    }
    this.observe('command')
  }
  private async seek(position: number) {
    const duration = this.state.getSnapshot().playback.duration
    if (!this.item() || duration === null || !Number.isFinite(position)) throw new Error('Wait for a seekable media file to open.')
    const target = Math.max(0, Math.min(position, duration)), signal = this.lifetime.signal
    if (Math.abs(this.element.currentTime - target) < .01 && !this.element.seeking) return
    await new Promise<void>((resolve, reject) => {
      const done = (error?: Error) => { clearTimeout(timer); this.element.removeEventListener('seeked', complete); this.element.removeEventListener('error', failed); signal.removeEventListener('abort', aborted); error ? reject(error) : resolve() }
      const complete = () => done(), failed = () => done(new Error('The media source could not seek.')), aborted = () => done(new Error('Media player stopped.'))
      const timer = setTimeout(() => done(new Error('The media seek timed out.')), 8000)
      this.element.addEventListener('seeked', complete, { once: true }); this.element.addEventListener('error', failed, { once: true }); signal.addEventListener('abort', aborted, { once: true })
      this.element.currentTime = target
    })
    this.observe('seeked')
  }
  private async select(id: string, position?: number, play = false, remember = true, continuing = false) {
    const item = this.state.getSnapshot().snapshot.library.items.find(item => item.id === id)
    if (!item) throw new Error('This media reference is unavailable.')
    if (!continuing) this.cyclePlayed.clear()
    this.cyclePlayed.add(id)
    const previous = this.item()
    if (remember && previous && previous.id !== id) { this.previous.push(previous.id); if (this.previous.length > 2000) this.previous.shift() }
    const selection = this.selection = new AbortController(), signal = AbortSignal.any([this.lifetime.signal, selection.signal])
    await this.checkpoint(); signal.throwIfAborted()
    await this.mutate('select', id); signal.throwIfAborted()
    this.element.pause()
    this.playback({ ...idlePlayback(), mediaId: id, status: 'loading', subtitleId: item.subtitles[0]?.id ?? null })
    const url = item.source.kind === 'url' ? item.source.url : '/api/rove.media?' + new URLSearchParams({ lease: this.info.lease, id })
    await new Promise<void>((resolve, reject) => {
      const done = (error?: Error) => { clearTimeout(timer); this.element.removeEventListener('loadedmetadata', loaded); this.element.removeEventListener('error', failed); signal.removeEventListener('abort', aborted); error ? reject(error) : resolve() }
      const loaded = () => done(), failed = () => done(new Error('The file cannot be played. Its codec may be unsupported, or the source may be unavailable.')), aborted = () => done(new Error('Media selection canceled.'))
      const timer = setTimeout(() => done(new Error('The media source did not respond. Retry or choose another file.')), 15000)
      this.element.addEventListener('loadedmetadata', loaded, { once: true }); this.element.addEventListener('error', failed, { once: true }); signal.addEventListener('abort', aborted, { once: true })
      this.element.src = url; this.element.load()
    })
    signal.throwIfAborted()
    this.observe('loadedmetadata')
    const start = position ?? (item.duration && item.position >= item.duration - .5 ? 0 : item.position)
    if (start > 0) await this.seek(start)
    if (play) await this.play()
    this.observe('selected'); await this.checkpoint()
  }
  private async play() {
    if (this.kind() === 'video' && !this.state.getSnapshot().visible) await this.integrations.navigate()
    this.lifetime.signal.throwIfAborted()
    await this.element.play()
  }
  private async advance(direction: number, ended = false) {
    const state = this.state.getSnapshot(), queue = state.snapshot.library.queue, current = state.playback.mediaId, prefs = state.snapshot.preferences
    if (!queue.length) return
    if (ended && prefs.repeat === 'one' && current) { await this.seek(0); await this.play(); return }
    let next: string | undefined
    if (direction < 0) while (this.previous.length && !next) { const candidate = this.previous.pop()!; if (queue.includes(candidate)) next = candidate }
    if (!next && prefs.shuffle && direction > 0 && queue.length > 1) {
      let choices = queue.filter(id => id !== current && !this.cyclePlayed.has(id))
      if (!choices.length && (prefs.repeat === 'all' || !ended)) { this.cyclePlayed.clear(); if (current) this.cyclePlayed.add(current); choices = queue.filter(id => id !== current) }
      if (choices.length) next = choices[Math.floor(Math.random() * choices.length)]
    } else if (!next) {
      const index = current ? queue.indexOf(current) : -1, candidate = index + direction
      if (candidate >= 0 && candidate < queue.length) next = queue[candidate]
      else if (prefs.repeat === 'all' || !ended) next = queue[(candidate + queue.length) % queue.length]
    }
    if (next) await this.select(next, 0, ended || !this.element.paused, direction > 0, true)
    else { this.element.pause(); await this.checkpoint() }
  }
  private unload() {
    this.selection?.abort(); this.element.pause(); this.element.removeAttribute('src'); this.element.load(); this.playback(idlePlayback())
  }
  async checkpoint() {
    const item = this.item(), state = this.state.getSnapshot().playback
    if (!item || !state.duration || this.element.readyState < 1 || this.stopped) return
    this.checkpointAt = Date.now()
    const result = await this.request<MediaSnapshot>('checkpoint', { id: item.id, position: state.position, duration: state.duration, kind: this.kind()! })
    this.accept(result)
  }
  private ownsMediaSession() { return document.documentElement.dataset.mediaSessionOwner === this.id }
  private claimMediaSession() {
    if (!navigator.mediaSession) return
    document.documentElement.dataset.mediaSessionOwner = this.id
    navigator.mediaSession.metadata = new MediaMetadata({ title: this.item()?.name ?? '' })
    const commands: Partial<Record<MediaSessionAction, () => void>> = {
      play: () => { void this.command({ type: 'play' }).catch(error => this.fail(error)) }, pause: () => { void this.command({ type: 'pause' }).catch(error => this.fail(error)) },
      nexttrack: () => { void this.command({ type: 'next' }).catch(error => this.fail(error)) }, previoustrack: () => { void this.command({ type: 'previous' }).catch(error => this.fail(error)) },
      seekbackward: () => { void this.command({ type: 'seek', position: this.element.currentTime - this.state.getSnapshot().snapshot.preferences.skipSeconds }).catch(error => this.fail(error)) }, seekforward: () => { void this.command({ type: 'seek', position: this.element.currentTime + this.state.getSnapshot().snapshot.preferences.skipSeconds }).catch(error => this.fail(error)) },
    }
    for (const [action, handler] of Object.entries(commands)) try { navigator.mediaSession.setActionHandler(action as MediaSessionAction, handler); if (!this.mediaHandlers.includes(action as MediaSessionAction)) this.mediaHandlers.push(action as MediaSessionAction) } catch { /* Not every OS exposes every media key. */ }
  }
  async flush() { await this.checkpoint(); await this.writing }
  async dispose() {
    if (this.stopped) return
    await this.checkpoint().catch(() => {})
    this.stopped = true; this.lifetime.abort(); this.selection?.abort()
    clearInterval(this.heartbeat); clearTimeout(this.reporting); clearTimeout(this.retry); this.retryDone?.()
    for (const dispose of this.disposers.splice(0).reverse()) dispose()
    this.element.pause(); this.element.removeAttribute('src'); this.element.load(); this.element.remove(); this.parking.remove()
    if (this.ownsMediaSession()) { for (const action of this.mediaHandlers) navigator.mediaSession.setActionHandler(action, null); navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; delete document.documentElement.dataset.mediaSessionOwner }
    await this.request('detach', { id: this.id }).catch(() => {})
  }
}
