import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type { SettingsScope } from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-client-connection'
import { z } from 'zod'
import { bookmarkSchema, commandSchema, mediaDomain, playbackSchema, preferenceSchema, seconds, sourceSchema } from './schema.js'
import { emptyLibrary, idlePlayback, mediaType, type MediaInfo, type MediaItem, type MediaLibrary, type MediaPreferences, type MediaSnapshot, type PendingCommand, type PlaybackState, type PlayerInfo } from './types.js'
import { parseSubtitles } from './subtitles.js'
import { streamFile } from './stream.js'
import { registerMediaTools } from './tools.js'
import type {} from '@rove/runtime'

declare module '@deepseek-ai/cordis' { interface Context { roveMedia: MediaService } }
interface Owner { root: string; abort: AbortController }
interface Player extends PlayerInfo { lease: string; root: string }
interface Pending extends PendingCommand { player: string; resolve(value: PlaybackState): void; reject(error: Error): void }
const namespace = 'rove-media-player'
const uuid = z.string().uuid()

/** Durable media identities and commands over the original module RPC carrier. */
export class MediaService extends Service {
  static inject = ['storageDomain', 'settings', 'fs', 'attachments', 'tools', 'proactive']
  private readonly host: Context
  private domain?: Domain<typeof mediaDomain>
  private opening?: Promise<Domain<typeof mediaDomain>>
  private activation?: ReturnType<Context['plugin']>
  private preferences?: SettingsScope<MediaPreferences>
  private readonly owners = new Map<string, Owner>()
  private readonly players = new Map<string, Player>()
  private readonly pending = new Map<string, Pending>()
  private readonly waiters = new Set<() => void>()
  private tail: Promise<unknown> = Promise.resolve()
  private revision = 0
  private readonly generation = randomUUID()
  private stopped = false
  constructor(ctx: Context) {
    super(ctx, 'roveMedia'); this.host = ctx
    ctx.effect(() => () => this.dispose())
    ctx.inject(['connection'], scope => scope.effect(() => scope.connection.fetch.register({
      path: '/api/rove.media', methods: ['GET', 'HEAD'], requestBody: 'buffered', fetch: request => this.stream(request),
    })))
  }
  private serial<T>(run: () => Promise<T>) { const next = this.tail.then(run, run); this.tail = next.catch(() => {}); return next }
  private check(lease: string) { const owner = this.owners.get(lease); if (this.stopped || !owner) throw new Error('Enable Media player in this workspace.'); return owner }
  private changed() { this.revision++; for (const wake of [...this.waiters]) wake() }
  async open(root: string): Promise<MediaInfo> {
    if (this.stopped) throw new Error('Media player has stopped.')
    this.opening ??= this.host.storageDomain.open(mediaDomain).then(domain => this.domain = domain).catch(error => { this.opening = undefined; throw error })
    await this.opening
    if (this.stopped) throw new Error('Media player has stopped.')
    if (!this.activation) {
      this.activation = this.host.plugin((ctx: Context) => {
        this.preferences = ctx.settings.register(namespace, preferenceSchema)
        ctx.effect(() => this.preferences!.watch(() => this.changed()))
        ctx.effect(() => registerMediaTools(ctx, this))
      })
    }
    await this.activation
    if (this.stopped || !this.preferences) throw new Error('Media preferences could not be activated.')
    const lease = randomUUID(); this.owners.set(lease, { root, abort: new AbortController() })
    return { lease, root, namespace, viewId: 'rove-media-' + encodeURIComponent(root), snapshot: this.snapshot(lease) }
  }
  async close(lease: string) {
    const owner = this.owners.get(lease)
    if (!owner) return
    owner.abort.abort(); this.owners.delete(lease)
    for (const player of [...this.players.values()]) if (player.lease === lease) this.detach(lease, player.id)
    this.changed()
    if (!this.owners.size) { const activation = this.activation; this.activation = undefined; this.preferences = undefined; await activation?.dispose() }
    await this.tail
  }
  forAgent(root?: string) {
    const entry = [...this.owners].find(([, owner]) => owner.root === root)
    if (!entry) throw new Error('Enable Media player in this conversation’s workspace.')
    return entry[0]
  }
  private library(root: string) { return structuredClone(this.domain!.table('libraries').get(root) ?? emptyLibrary()) }
  snapshot(lease: string): MediaSnapshot {
    const { root } = this.check(lease)
    const descriptor = this.host.settings.describe().find(item => item.ns === namespace)!
    return { generation: this.generation, revision: this.revision, library: this.library(root),
      preferences: structuredClone(this.preferences!.get()), settingsRevision: descriptor.revision,
      players: [...this.players.values()].filter(player => player.root === root).map(({ lease: _, root: __, ...player }) => structuredClone(player)) }
  }
  private async change(lease: string, action: (library: MediaLibrary) => void | Promise<void>) {
    return this.serial(async () => {
      const owner = this.check(lease), library = this.library(owner.root)
      await action(library); this.check(lease)
      library.revision++
      await this.domain!.table('libraries').put(owner.root, library)
      this.changed(); return this.snapshot(lease)
    })
  }
  async add(lease: string, input: unknown) {
    const values = z.array(z.object({ source: sourceSchema, name: z.string().max(500).optional(), mediaType: z.string().max(128).optional() }).strict()).min(1).max(200).parse(input)
    return this.change(lease, async library => {
      const owner = this.check(lease)
      for (const value of values) {
        let name: string, source = value.source
        if (source.kind === 'file') {
          const target = await this.host.fs.resolve(source.path, { cwd: owner.root, signal: owner.abort.signal })
          const stat = await this.host.fs.stat(target, owner.abort.signal)
          if (stat?.type !== 'file') throw new Error('The media file is missing or is not a regular file.')
          source = { kind: 'file', path: this.host.fs.processPath(target) }; name = basename(source.path)
        } else if (source.kind === 'attachment') {
          const hostPath = this.host.attachments.fileHostPath(source.file), path = hostPath && this.host.fs.processPathFromHostPath(hostPath)
          if (!path) throw new Error('This attachment provider cannot stream media files.')
          const stat = await this.host.fs.stat(await this.host.fs.resolve(path), owner.abort.signal)
          if (!stat || stat.size !== source.file.bytes) throw new Error('The media attachment is unavailable.')
          name = source.file.name
        } else { const url = new URL(source.url); source = { kind: 'url', url: url.href }; name = decodeURIComponent(url.pathname.split('/').at(-1) || url.hostname) }
        let item = library.items.find(item => JSON.stringify(item.source) === JSON.stringify(source))
        if (!item) {
          if (library.items.length >= 2000) throw new Error('The media library holds up to 2,000 items.')
          item = { id: randomUUID(), name: value.name?.trim() || name.slice(0, 500), source, ...mediaType(name, value.mediaType),
            position: 0, duration: null, addedAt: new Date().toISOString(), subtitles: [], bookmarks: [] }
          library.items.push(item)
        }
        if (!library.queue.includes(item.id)) library.queue.push(item.id)
        library.selected ??= item.id
      }
    })
  }
  queue(lease: string, input: unknown) {
    const value = z.object({ ids: z.array(uuid).max(2000), revision: z.number().int().nonnegative() }).strict().parse(input)
    return this.change(lease, library => {
      if (value.revision !== library.revision) throw new Error('The queue changed elsewhere. Refresh and try again.')
      if (new Set(value.ids).size !== value.ids.length || value.ids.some(id => !library.items.some(item => item.id === id))) throw new Error('Choose known media without duplicate queue entries.')
      library.queue = value.ids
      if (!library.selected || !value.ids.includes(library.selected)) library.selected = value.ids[0] ?? null
    })
  }
  select(lease: string, input: unknown) {
    const id = uuid.parse(input)
    return this.change(lease, library => { this.item(library, id); library.selected = id; if (!library.queue.includes(id)) library.queue.push(id) })
  }
  checkpoint(lease: string, input: unknown) {
    const value = z.object({ id: uuid, position: seconds, duration: seconds.nullable(), kind: z.enum(['audio', 'video']).optional() }).strict().parse(input)
    return this.change(lease, library => { const item = this.item(library, value.id); item.position = value.duration === null ? value.position : Math.min(value.position, value.duration); item.duration = value.duration; if (value.kind) item.kind = value.kind })
  }
  bookmark(lease: string, input: unknown) {
    const value = z.object({ mediaId: uuid, bookmark: bookmarkSchema.nullable(), remove: uuid.optional() }).strict().parse(input)
    return this.change(lease, library => {
      const item = this.item(library, value.mediaId)
      if (value.remove) item.bookmarks = item.bookmarks.filter(bookmark => bookmark.id !== value.remove)
      if (value.bookmark) {
        if (item.duration !== null && (value.bookmark.start > item.duration || (value.bookmark.end ?? 0) > item.duration)) throw new Error('The bookmark lies outside this media.')
        item.bookmarks = [...item.bookmarks.filter(bookmark => bookmark.id !== value.bookmark!.id), value.bookmark].sort((a, b) => a.start - b.start)
        if (item.bookmarks.length > 500) throw new Error('A media item holds up to 500 bookmarks.')
      }
    })
  }
  subtitle(lease: string, input: unknown) {
    const value = z.object({ mediaId: uuid, name: z.string().min(1).max(300), text: z.string().max(4 * 1024 * 1024) }).strict().parse(input)
    const track = { id: randomUUID(), name: value.name, cues: parseSubtitles(value.text) }
    return this.change(lease, library => { const item = this.item(library, value.mediaId); if (item.subtitles.length >= 16) throw new Error('A media item holds up to 16 subtitle tracks.'); item.subtitles.push(track) })
  }
  removeSubtitle(lease: string, input: unknown) {
    const value = z.object({ mediaId: uuid, id: uuid }).strict().parse(input)
    return this.change(lease, library => { const item = this.item(library, value.mediaId); item.subtitles = item.subtitles.filter(track => track.id !== value.id) })
  }
  async subtitleFile(lease: string, mediaId: string, path: string, signal?: AbortSignal) {
    const { root } = this.check(lease), target = await this.host.fs.resolve(path, { cwd: root, signal })
    const bytes = await this.host.fs.readBytes(target, signal, 4 * 1024 * 1024)
    return this.subtitle(lease, { mediaId, name: basename(path), text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) })
  }
  private item(library: MediaLibrary, id: string): MediaItem { const item = library.items.find(item => item.id === id); if (!item) throw new Error('This media is no longer in the library.'); return item }
  async configure(lease: string, input: unknown) {
    this.check(lease)
    const value = z.object({ patch: z.record(z.string(), z.unknown()), revision: z.number().int().nonnegative() }).strict().parse(input)
    if (Object.keys(value.patch).some(key => !Object.hasOwn(this.preferences!.get(), key))) throw new Error('Unknown media preference.')
    await this.host.settings.update(namespace, value.patch, value.revision)
    this.changed(); return this.snapshot(lease)
  }
  attach(lease: string, input: unknown) {
    const owner = this.check(lease), value = z.object({ id: uuid, name: z.string().min(1).max(150) }).strict().parse(input)
    if (this.players.has(value.id)) throw new Error('This media player is already connected.')
    this.players.set(value.id, { ...value, lease, root: owner.root, state: idlePlayback(), updatedAt: Date.now() })
    this.changed(); return this.snapshot(lease)
  }
  detach(lease: string, id: string) {
    const player = this.players.get(id)
    if (!player || player.lease !== lease) return
    this.players.delete(id)
    for (const pending of [...this.pending.values()]) if (pending.player === id) pending.reject(new Error('The media player disconnected.'))
    this.changed()
  }
  private player(lease: string, id: string) { const owner = this.check(lease), player = this.players.get(id); if (!player || player.root !== owner.root) throw new Error('The selected media player is unavailable.'); return player }
  report(lease: string, input: unknown) {
    const value = z.object({ id: uuid, state: playbackSchema, ack: uuid.optional(), error: z.string().max(2000).optional() }).strict().parse(input)
    const player = this.player(lease, value.id)
    if (player.lease !== lease) throw new Error('This playback report belongs to another client.')
    if (value.state.mediaId) this.item(this.library(player.root), value.state.mediaId)
    player.state = value.state; player.updatedAt = Date.now()
    const failure = value.error || value.state.error
    if (failure || value.state.status === 'error') {
      // Playback reports are bounded observations. Media content and source
      // URLs stay out of the Agent context; the module can be queried for the
      // current player state if the user chooses to involve the Agent.
      this.host.proactive.observe({
        type: 'media.playback-failed',
        source: 'media',
        summary: 'Media playback failed',
        detail: failure,
        workspaceRoot: player.root,
        severity: 'error',
        context: { playerId: player.id, mediaId: value.state.mediaId, status: value.state.status },
        dedupKey: `media.playback-failed:${player.id}:${value.state.mediaId ?? 'none'}:${failure || value.state.status}`,
      })
    }
    if (value.ack) { const pending = this.pending.get(value.ack); if (pending?.player === player.id) { if (value.error) pending.reject(new Error(value.error)); else pending.resolve(structuredClone(value.state)) } }
    return { accepted: true }
  }
  async poll(lease: string, input: unknown) {
    const value = z.object({ id: uuid, generation: z.string(), revision: z.number().int().nonnegative() }).strict().parse(input)
    const player = this.player(lease, value.id)
    if (player.lease !== lease) throw new Error('This player belongs to another client.')
    const commands = () => [...this.pending.values()].filter(entry => entry.player === player.id).map(({ id, command }) => ({ id, command }))
    if (this.generation === value.generation && this.revision === value.revision && !commands().length) await new Promise<void>(resolve => {
      const done = () => { clearTimeout(timer); this.waiters.delete(done); resolve() }
      const timer = setTimeout(done, 20000); this.waiters.add(done)
    })
    return { snapshot: this.snapshot(lease), commands: commands() }
  }
  command(lease: string, input: unknown, signal?: AbortSignal): Promise<PlaybackState> {
    const value = z.object({ playerId: uuid.optional(), command: commandSchema }).strict().parse(input), { root } = this.check(lease)
    signal?.throwIfAborted()
    const players = [...this.players.values()].filter(player => player.root === root && Date.now() - player.updatedAt < 35000)
    if (!value.playerId && players.length !== 1) throw new Error(players.length ? 'Choose a playerId from media_state; multiple players are open.' : 'Open Media player in a connected Rove window.')
    const player = this.player(lease, value.playerId ?? players[0]!.id)
    if (Date.now() - player.updatedAt >= 35000) throw new Error('The selected player is disconnected.')
    if (this.pending.size >= 64) throw new Error('Wait for pending playback commands to finish.')
    const id = randomUUID()
    return new Promise<PlaybackState>((resolve, reject) => {
      const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); this.pending.delete(id) }
      const abort = () => { cleanup(); reject(signal?.reason ?? new Error('Playback command canceled.')) }
      const timer = setTimeout(() => { cleanup(); reject(new Error('The player did not acknowledge this command. Read its state before retrying.')) }, 20000)
      this.pending.set(id, { id, player: player.id, command: value.command, resolve: state => { cleanup(); resolve(state) }, reject: error => { cleanup(); reject(error) } })
      signal?.addEventListener('abort', abort, { once: true }); this.changed()
    })
  }
  async stream(request: Request): Promise<Response> {
    try {
      const params = new URL(request.url).searchParams, lease = params.get('lease') ?? '', id = uuid.parse(params.get('id'))
      const owner = this.check(lease), item = this.item(this.library(owner.root), id)
      if (item.source.kind === 'url') return new Response(null, { status: 400 })
      let path: string | undefined
      if (item.source.kind === 'file') path = item.source.path
      else { const hostPath = this.host.attachments.fileHostPath(item.source.file); path = hostPath && this.host.fs.processPathFromHostPath(hostPath) }
      if (!path) return new Response(null, { status: 404 })
      const target = await this.host.fs.resolve(path, { cwd: owner.root, signal: request.signal })
      this.check(lease)
      return await streamFile(request, this.host.fs, target, item.mediaType, owner.abort.signal)
    } catch (error) { return new Response(request.method === 'HEAD' ? null : 'The media source is unavailable.', { status: this.stopped ? 503 : 404, headers: { 'Cache-Control': 'no-store' } }) }
  }
  private async dispose() {
    if (this.stopped) return
    for (const lease of [...this.owners.keys()]) await this.close(lease)
    this.stopped = true; this.changed()
    await this.tail; await this.opening?.then(domain => domain.close())
  }
}
