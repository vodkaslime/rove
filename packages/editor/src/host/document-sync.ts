import { createHash, randomUUID } from 'node:crypto'
import { bundleResources, type BundleNote } from '../shared/document-bundle.js'
import { validateDocument, documentText } from '../shared/document.js'
import { planSync, syncChanged, syncEndpoint, syncEqual, syncPath, validateSyncManifest,
  type SyncConflict, type SyncEntries, type SyncManifest, type SyncResolution, type SyncReview, type SyncSettings, type SyncStatus } from '../shared/document-sync.js'
import { DocumentSyncFiles } from './document-sync-files.js'
import { DocumentWebDav, SyncRemoteChanged } from './document-sync-webdav.js'
import { prepareSyncCopies } from './document-sync-copies.js'
import { DocumentSyncReview } from './document-sync-review.js'
import { partitionSyncChanges } from './document-sync-conflicts.js'

export function validateSyncSettings(value: SyncSettings) {
  if (!value || typeof value.enabled !== 'boolean' || typeof value.endpoint !== 'string' || typeof value.username !== 'string'
    || typeof value.password !== 'string' || value.username.length > 500 || value.password.length > 8000 || /[:\r\n]/.test(value.username)
    || !Number.isInteger(value.intervalSeconds) || value.intervalSeconds < 15 || value.intervalSeconds > 3600)
    throw new Error('Choose valid synchronization settings and an interval from 15 to 3600 seconds.')
  if (value.endpoint || value.enabled) syncEndpoint(value.endpoint)
}
export function syncSettingsPatch(previous: SyncSettings, value: Partial<SyncSettings>) {
  const patch = { ...value }
  validateSyncSettings({ ...previous, ...patch })
  if (!Object.hasOwn(patch, 'password') && (patch.username !== undefined && patch.username !== previous.username
    || patch.endpoint && previous.endpoint && new URL(patch.endpoint).origin !== new URL(previous.endpoint).origin)) patch.password = ''
  return patch
}

/** One enabled module's network work; local save queues remain independent. */
export class DocumentSync {
  private settings: SyncSettings
  private generation = 0
  private disposed = false
  private timer?: ReturnType<typeof setTimeout>
  private pending?: Promise<SyncStatus>
  private controller?: AbortController
  private choices: SyncResolution[] = []
  private readonly reviews = new Map<string, DocumentSyncReview>()
  private readonly chosenReviews = new Map<string, SyncReview>()
  private changing = false
  private readonly operations = new Map<AbortController, Promise<unknown>>()
  private state: SyncStatus = { phase: 'paused', conflicts: [], uploaded: 0, downloaded: 0 }
  constructor(private readonly local: DocumentSyncFiles, private readonly folders: () => readonly string[], settings: SyncSettings) {
    validateSyncSettings(settings); this.settings = { ...settings }
    if (settings.enabled) { this.state.phase = 'ready'; this.schedule(1000) }
  }
  getStatus() { return structuredClone(this.state) }
  private connection() { return createHash('sha256').update(JSON.stringify([syncEndpoint(this.settings.endpoint), this.settings.username])).digest('hex') }
  private schedule(delay = this.settings.intervalSeconds * 1000) {
    clearTimeout(this.timer)
    if (!this.disposed && this.settings.enabled) this.timer = setTimeout(() => { void this.run() }, delay)
  }
  async configure(value: SyncSettings, foldersChanged = false) {
    validateSyncSettings(value)
    if (!foldersChanged && JSON.stringify(value) === JSON.stringify(this.settings)) return
    const generation = ++this.generation
    this.changing = true
    clearTimeout(this.timer); this.controller?.abort(new Error('Synchronization paused. Local files are retained.'))
    for (const controller of this.operations.keys()) controller.abort(new Error(syncChanged))
    this.settings = { ...value }; this.choices = []; this.chosenReviews.clear()
    const reviews = [...this.reviews.values()]; this.reviews.clear()
    await Promise.allSettled([this.pending, ...this.operations.values(), ...reviews.map(review => review.dispose())])
    if (generation !== this.generation || this.disposed) return
    this.changing = false
    this.state = { phase: value.enabled ? 'ready' : 'paused', conflicts: [], uploaded: 0, downloaded: 0 }
    this.schedule(1000)
  }
  run(): Promise<SyncStatus> {
    if (this.disposed || this.changing || !this.settings.enabled) return Promise.resolve(this.getStatus())
    if (this.pending) return this.pending
    clearTimeout(this.timer)
    const generation = this.generation, controller = this.controller = new AbortController()
    this.state = { ...this.state, phase: 'syncing', error: undefined }
    this.pending = this.exchange(controller.signal).then(status => {
      if (generation === this.generation && !this.disposed) this.state = status
      return this.getStatus()
    }, error => {
      if (generation === this.generation && !this.disposed) this.state = { ...this.state, phase: 'error', error: error instanceof Error ? error.message : 'Synchronization failed. Local files are retained.' }
      return this.getStatus()
    }).finally(() => {
      this.pending = undefined; this.controller = undefined
      if (generation === this.generation) this.schedule()
    })
    return this.pending
  }
  private async exchange(signal: AbortSignal): Promise<SyncStatus> {
    const connection = this.connection(), checkpoint = await this.local.checkpoint(connection), folders = [...this.folders()].sort()
    await this.local.recover(connection, signal)
    const snapshot = await this.local.snapshot(signal), remote = new DocumentWebDav(this.settings, this.local.store, signal)
    await remote.prepare()
    await remote.verifyConditions()
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted()
      const current = await remote.read()
      if (JSON.stringify([...this.folders()].sort()) !== JSON.stringify(folders)) throw new Error('Use the same document library folders on every synchronized device.')
      if (checkpoint.value.libraryId && current.manifest?.libraryId !== checkpoint.value.libraryId)
        throw new Error('The remote library was removed or replaced. Local files are retained; reconnect to the original library.')
      if (current.manifest && JSON.stringify(current.manifest.folders) !== JSON.stringify(folders))
        throw new Error('Use the same document library folders on every synchronized device.')
      const local: SyncEntries = Object.fromEntries([...snapshot].map(([path, file]) => [path, file.entry]))
      const other = current.manifest?.files ?? {}
      // Assets remain available to histories and disconnected devices. Removing
      // their last live reference is not a request to erase retained media.
      for (const [path, entry] of Object.entries({ ...checkpoint.value.files, ...other })) if (entry.kind === 'asset' && !local[path]) {
        const present = await this.local.read(path, signal, 'asset')
        if (present) { snapshot.set(path, present); local[path] = present.entry }
        else if (checkpoint.value.files[path]?.kind === 'asset') local[path] = checkpoint.value.files[path]!
      }
      for (const [path, review] of this.chosenReviews) {
        if ((review.local?.resources ?? []).some(resource => !syncEqual(local[resource.path], resource.entry))
          || (review.remote?.resources ?? []).some(resource => !syncEqual(other[resource.path], resource.entry))) {
          this.chosenReviews.delete(path); this.choices = this.choices.filter(choice => choice.path !== path)
          throw new Error(syncChanged)
        }
      }
      const plan = await partitionSyncChanges(planSync(checkpoint.value.files, local, other, this.choices), local, other, this.local, remote, signal)
      const merged = { ...other }
      for (const change of plan.push) { if (change.entry) merged[change.path] = change.entry; else delete merged[change.path] }
      const copies = await prepareSyncCopies(plan.copies, local, other, this.local, remote, signal)
      const copiedPaths = new Set(copies.map(copy => copy.path))
      for (const copy of copies) {
        merged[copy.path] = copy.entry
        plan.push.push({ path: copy.path, entry: copy.entry }); plan.pull.push({ path: copy.path, entry: copy.entry })
      }
      const manifest: SyncManifest = validateSyncManifest({ format: 'rove-document-sync', version: 1,
        libraryId: current.manifest?.libraryId ?? randomUUID(), folders, files: merged })
      for (const change of plan.pull) if (change.entry && !copiedPaths.has(change.path)) await remote.download(change.entry)
      // Verify the complete proposed document/resource graph before publication.
      // Existing remote document objects may not be cached on this device yet.
      const identities = new Set<string>()
      for (const [path, entry] of Object.entries(merged)) {
        if (entry.kind === 'asset') {
          if (/\/assets\/[a-f0-9]{64}\//.test(path) && path.split('/').at(-2) !== entry.hash) throw new Error('Synchronized file verification failed.')
          continue
        }
        let source: string
        try { source = await this.local.text(entry, signal) }
        catch { await remote.download(entry); source = await this.local.text(entry, signal) }
        const note: BundleNote = { path, kind: entry.kind, source }
        if (entry.kind === 'document') {
          const id = validateDocument(JSON.parse(source)).id
          if (identities.has(id)) throw new Error('The synchronized library contains duplicate document identities. Resolve the duplicate files before synchronizing.')
          identities.add(id)
        }
        for (const resource of bundleResources(note)) {
          syncPath(resource.path, folders)
          if (!merged[resource.path]) throw new Error('A synchronized document is missing an attachment. Local files are retained.')
        }
      }
      for (const change of plan.push) if (change.entry) await remote.upload(change.entry)
      try { if (plan.push.length || !current.manifest) await remote.publish(manifest, current) }
      catch (error) { if (error instanceof SyncRemoteChanged) continue; throw error }
      signal.throwIfAborted()
      const next = structuredClone(checkpoint.value); next.libraryId = manifest.libraryId
      const acknowledge = (path: string) => { if (merged[path]) next.files[path] = merged[path]!; else delete next.files[path] }
      for (const path of [...plan.equal, ...plan.push.filter(change => !copiedPaths.has(change.path)).map(change => change.path)]) acknowledge(path)
      let version = checkpoint.version
      if (JSON.stringify(next) !== JSON.stringify(checkpoint.value)) version = await this.local.saveCheckpoint(connection, next, version, signal)
      for (const change of [...plan.pull].sort((a, b) => Number(b.entry?.kind === 'asset') - Number(a.entry?.kind === 'asset'))) {
        await this.local.apply(change.path, snapshot.get(change.path), change.entry, signal, connection)
        acknowledge(change.path); version = await this.local.saveCheckpoint(connection, next, version, signal)
      }
      const exchangedAt = new Date().toISOString()
      if (!plan.conflicts.length) {
        next.completedAt = exchangedAt
        await this.local.saveCheckpoint(connection, next, version, signal)
      }
      this.choices = this.choices.filter(choice => plan.deferred.has(choice.path))
      for (const path of this.chosenReviews.keys()) if (!plan.deferred.has(path)) this.chosenReviews.delete(path)
      return { phase: plan.conflicts.length ? 'conflicts' : 'ready', completedAt: next.completedAt, exchangedAt, conflicts: plan.conflicts,
        waiting: plan.waiting, uploaded: plan.push.length, downloaded: plan.pull.length,
        copies: copies.map(({ originalPath, path }) => ({ originalPath, path })) }
    }
    throw new SyncRemoteChanged()
  }
  async resolve(choice: SyncResolution) {
    const current = this.state.conflicts.find(row => row.path === choice?.path)
    if (this.pending || !current || !['local', 'remote', 'both'].includes(choice.choice) || choice.choice === 'both' && (!current.local || !current.remote) || !syncEqual(current.base, choice.base)
      || !syncEqual(current.local, choice.local) || !syncEqual(current.remote, choice.remote)) throw new Error(syncChanged)
    if (choice.reviewId) {
      const review = this.reviews.get(choice.reviewId)?.value
      if (!review || review.path !== choice.path || !syncEqual(review.conflict.local, choice.local) || !syncEqual(review.conflict.remote, choice.remote)) throw new Error(syncChanged)
      this.chosenReviews.set(choice.path, structuredClone(review))
    } else this.chosenReviews.delete(choice.path)
    this.choices = [...this.choices.filter(row => row.path !== choice.path), structuredClone(choice)]
    return this.run()
  }
  private async operation<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.disposed || this.changing) throw new Error('The editor stopped.')
    const controller = new AbortController(), generation = this.generation
    const pending = Promise.resolve().then(() => work(controller.signal)).then(value => {
      controller.signal.throwIfAborted()
      if (generation !== this.generation || this.disposed) throw new Error(syncChanged)
      return value
    })
    this.operations.set(controller, pending)
    try { return await pending } finally { this.operations.delete(controller) }
  }
  preview(path: string) { return this.operation(async signal => {
    const conflict = this.state.conflicts.find(row => row.path === path)
    if (!conflict || this.disposed || !this.settings.enabled) throw new Error(syncChanged)
    const remote = new DocumentWebDav(this.settings, this.local.store, signal)
    const manifest = await remote.read()
    if (!syncEqual(manifest.manifest?.files[path], conflict.remote)) throw new Error(syncChanged)
    const present = await this.local.read(path, signal, conflict.local?.kind ?? conflict.remote!.kind)
    if (!syncEqual(present?.entry, conflict.local)) throw new Error(syncChanged)
    if (conflict.remote) await remote.download(conflict.remote)
    let truncated = false
    const readable = async (entry = conflict.local) => {
      if (!entry || entry.kind === 'asset') return undefined
      const source = await this.local.text(entry, signal)
      const document = entry.kind === 'document' ? validateDocument(JSON.parse(source)) : undefined
      const text = document ? document.title + '\n\n' + documentText(document.blocks) : source
      if (text.length > 12000) truncated = true
      return text.slice(0, 12000)
    }
    const result = { local: conflict.local ? await readable(conflict.local) : undefined, remote: conflict.remote ? await readable(conflict.remote) : undefined }
    if (truncated) return { ...result, truncated: true }
    return result
  }) }
  review(expected: SyncConflict) { return this.operation(async signal => {
    const conflict = this.state.conflicts.find(row => row.path === expected.path)
    if (!conflict || !this.settings.enabled || !syncEqual(conflict.base, expected.base) || !syncEqual(conflict.local, expected.local) || !syncEqual(conflict.remote, expected.remote)) throw new Error(syncChanged)
    const settings = { ...this.settings }, remote = (signal: AbortSignal) => new DocumentWebDav(settings, this.local.store, signal)
    const current = await remote(signal).read()
    if (!syncEqual(current.manifest?.files[conflict.path], conflict.remote)) throw new Error(syncChanged)
    const local = await this.local.read(conflict.path, signal, conflict.local?.kind ?? conflict.remote!.kind)
    if (!syncEqual(local?.entry, conflict.local)) throw new Error(syncChanged)
    const review = await DocumentSyncReview.capture(randomUUID(), conflict, this.local, remote, current.manifest?.files ?? {}, this.folders(), signal)
    if (!syncEqual((await this.local.read(conflict.path, signal, conflict.local?.kind ?? conflict.remote!.kind))?.entry, conflict.local)) throw new Error(syncChanged)
    signal.throwIfAborted()
    while (this.reviews.size >= 8) {
      const [id, oldest] = this.reviews.entries().next().value!
      this.reviews.delete(id); await oldest.dispose()
    }
    signal.throwIfAborted(); this.reviews.set(review.value.id, review)
    return structuredClone(review.value)
  }) }
  reviewFile(id: string, side: 'local' | 'remote', path: string, offset: number, length: number) { return this.operation(signal => {
    const review = this.reviews.get(id)
    if (!review) throw new Error(syncChanged)
    return review.read(side, path, offset, length, signal)
  }) }
  async releaseReview(id: string) {
    const review = this.reviews.get(id)
    this.reviews.delete(id); await review?.dispose()
  }
  originals() { return this.operation(() => this.local.originals()) }
  originalFile(key: string, version: string, offset: number, length: number) { return this.operation(signal => this.local.originalFile(key, version, offset, length, signal)) }
  restoreOriginal(key: string, version: string) { return this.operation(signal => this.local.restoreOriginal(key, version, signal)) }
  async dispose() {
    this.disposed = true; ++this.generation; clearTimeout(this.timer)
    this.controller?.abort(new Error('The editor stopped.'))
    for (const controller of this.operations.keys()) controller.abort(new Error('The editor stopped.'))
    const reviews = [...this.reviews.values()]; this.reviews.clear(); this.chosenReviews.clear()
    await Promise.allSettled([this.pending, ...this.operations.values(), ...reviews.map(review => review.dispose())])
  }
}
